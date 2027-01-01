import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import { SupabaseService } from './supabase.service';

const VISITOR_ID_KEY = 'nm_visitor_id_v1';
const SESSION_ID_KEY = 'nm_session_id_v1';
const HEARTBEAT_INTERVAL_MS = 20_000;
const GA_MEASUREMENT_ID = 'G-VE0MVNSYPV';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private readonly router = inject(Router);
  private readonly supabase = inject(SupabaseService);
  private readonly document = inject(DOCUMENT);

  private initialized = false;
  private activeVisitId: string | null = null;
  private activePath = '';
  private lastGaTrackedUrl = '';
  private accumulatedActiveMs = 0;
  private visibleSinceMs: number | null = null;
  private lastFlushedSeconds = -1;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * Inicializa el rastreo automático de todas las rutas públicas y eventos de visibilidad/cierre.
   */
  init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    this.router.events
      .pipe(filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd))
      .subscribe((ev) => {
        const cleanPath = this.normalizePath(ev.urlAfterRedirects || ev.url);
        this.onRouteChanged(cleanPath);
      });

    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'hidden') {
        this.pauseActiveTimer();
        this.flushDuration(true);
      } else {
        this.resumeActiveTimer();
        // Actualizar presencia de inmediato al regresar a la pestaña
        this.flushDuration(false, true);
      }
    });

    window.addEventListener('pagehide', () => {
      this.pauseActiveTimer();
      this.flushDuration(true);
    });
  }

  /**
   * Registra la lectura de un artículo específico (con `post_id` para métricas de Lectores únicos
   * y tiempo real promedio de lectura).
   */
  async trackPostVisit(path: string, postId: string): Promise<string | null> {
    const cleanPath = this.normalizePath(path);
    this.sendGoogleAnalyticsPageView(cleanPath);
    return this.startVisit(cleanPath, postId);
  }

  /**
   * Cierra la visita en curso enviando su duración final.
   */
  endCurrentVisit(): void {
    this.pauseActiveTimer();
    this.flushDuration(false);
    this.stopHeartbeat();
    this.activeVisitId = null;
    this.activePath = '';
    this.accumulatedActiveMs = 0;
    this.visibleSinceMs = null;
    this.lastFlushedSeconds = -1;
  }

  private onRouteChanged(path: string): void {
    // No contaminar métricas públicas con la navegación dentro del módulo /admin
    if (path.startsWith('/admin')) {
      this.endCurrentVisit();
      return;
    }

    // Las entradas de artículo se registran desde PostDetailComponent con su post_id y título real
    if (path.startsWith('/post/')) {
      this.endCurrentVisit();
      return;
    }

    // Esperar un ciclo breve para que el componente actualice document.title antes de enviar a GA4
    setTimeout(() => {
      this.sendGoogleAnalyticsPageView(path);
    }, 80);

    if (path === this.activePath && this.activeVisitId) {
      return;
    }

    void this.startVisit(path, null);
  }

  private sendGoogleAnalyticsPageView(path: string): void {
    if (typeof window === 'undefined' || typeof window.gtag !== 'function') return;
    if (path.startsWith('/admin')) return;

    const fullLocation = window.location.href;
    if (this.lastGaTrackedUrl === fullLocation) return;
    this.lastGaTrackedUrl = fullLocation;

    window.gtag('event', 'page_view', {
      send_to: GA_MEASUREMENT_ID,
      page_path: path,
      page_location: fullLocation,
      page_title: this.document.title || 'Noticiero Médico Ecuador',
    });
  }

  private async startVisit(path: string, postId: string | null): Promise<string | null> {
    this.endCurrentVisit();
    if (!this.supabase.client) return null;

    this.activePath = path;
    this.accumulatedActiveMs = 0;
    this.lastFlushedSeconds = 0;
    this.visibleSinceMs = this.document.visibilityState === 'visible' ? Date.now() : null;

    const visitorId = this.getOrCreateVisitorId();
    const sessionId = this.getOrCreateSessionId();
    const referrer = this.getExternalReferrer();
    const deviceType = this.detectDeviceType();

    try {
      let visitId: string | null = null;

      // Intentar RPC enriquecida (con session_id, referrer y device_type)
      const { data, error } = await this.supabase.client.rpc('record_page_visit', {
        p_visitor_id: visitorId,
        p_path: path,
        p_post_id: postId,
        p_read_seconds: 0,
        p_session_id: sessionId,
        p_referrer: referrer,
        p_device_type: deviceType,
      });

      if (!error && typeof data === 'string') {
        visitId = data;
      } else if (error) {
        // Fallback hacia atrás si aún está instalada la firma antigua de 4 parámetros
        const legacy = await this.supabase.client.rpc('record_page_visit', {
          p_visitor_id: visitorId,
          p_path: path,
          p_post_id: postId,
          p_read_seconds: 0,
        });
        if (!legacy.error && typeof legacy.data === 'string') {
          visitId = legacy.data;
        }
      }

      // Confirmar que seguimos en la misma ruta mientras se resolvía el RPC
      if (visitId && this.activePath === path) {
        this.activeVisitId = visitId;
        this.startHeartbeat();
      }
      return visitId;
    } catch {
      return null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.document.visibilityState === 'visible') {
        this.flushDuration(false, true);
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private pauseActiveTimer(): void {
    if (this.visibleSinceMs !== null) {
      this.accumulatedActiveMs += Math.max(0, Date.now() - this.visibleSinceMs);
      this.visibleSinceMs = null;
    }
  }

  private resumeActiveTimer(): void {
    if (this.activeVisitId && this.visibleSinceMs === null) {
      this.visibleSinceMs = Date.now();
    }
  }

  private getCurrentActiveSeconds(): number {
    let totalMs = this.accumulatedActiveMs;
    if (this.visibleSinceMs !== null) {
      totalMs += Math.max(0, Date.now() - this.visibleSinceMs);
    }
    return Math.min(3600, Math.round(totalMs / 1000));
  }

  private flushDuration(useKeepalive: boolean, forceHeartbeat = false): void {
    const visitId = this.activeVisitId;
    if (!visitId || !this.supabase.client) return;

    const seconds = this.getCurrentActiveSeconds();
    if (!forceHeartbeat && seconds < 2 && seconds === this.lastFlushedSeconds) {
      return;
    }
    this.lastFlushedSeconds = seconds;

    if (useKeepalive && environment.supabaseUrl && environment.supabaseAnonKey) {
      try {
        const accessToken =
          this.supabase.session()?.access_token || environment.supabaseAnonKey;
        const url = `${environment.supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/update_visit_read_duration`;
        void fetch(url, {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            apikey: environment.supabaseAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            p_visit_id: visitId,
            p_read_seconds: seconds,
          }),
        });
        return;
      } catch {
        // Fallback al cliente JS
      }
    }

    void this.supabase.client.rpc('update_visit_read_duration', {
      p_visit_id: visitId,
      p_read_seconds: seconds,
    });
  }

  private normalizePath(raw: string): string {
    const withoutHash = (raw || '/').split('#')[0] || '/';
    return withoutHash.slice(0, 300);
  }

  private getOrCreateVisitorId(): string {
    try {
      let id = localStorage.getItem(VISITOR_ID_KEY);
      if (!id) {
        id =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(VISITOR_ID_KEY, id);
      }
      return id;
    } catch {
      return `v-${Date.now()}`;
    }
  }

  private getOrCreateSessionId(): string {
    try {
      let id = sessionStorage.getItem(SESSION_ID_KEY);
      if (!id) {
        id =
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem(SESSION_ID_KEY, id);
      }
      return id;
    } catch {
      return `s-${Date.now()}`;
    }
  }

  private getExternalReferrer(): string | null {
    try {
      const ref = this.document.referrer?.trim();
      if (!ref) return null;
      const refUrl = new URL(ref);
      if (refUrl.origin === window.location.origin) return null;
      return refUrl.hostname + (refUrl.pathname !== '/' ? refUrl.pathname : '');
    } catch {
      return null;
    }
  }

  private detectDeviceType(): 'mobile' | 'tablet' | 'desktop' {
    try {
      const w = window.innerWidth || 1200;
      if (w < 680) return 'mobile';
      if (w < 1024) return 'tablet';
      return 'desktop';
    } catch {
      return 'desktop';
    }
  }
}
