import { Injectable, computed, signal } from '@angular/core';
import { AuthSession, SupabaseClient, User, createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { AppRole, UserProfile } from '../models/blog.models';

export type SupabaseConnectionState = 'checking' | 'connected' | 'error' | 'demo';

@Injectable({
  providedIn: 'root',
})
export class SupabaseService {
  readonly isConfigured: boolean;
  readonly client: SupabaseClient | null = null;
  readonly ready: Promise<void>;

  private readonly _session = signal<AuthSession | null>(null);
  private readonly _profile = signal<UserProfile | null>(null);
  private readonly _loadingProfile = signal(false);
  private readonly _connectionState = signal<SupabaseConnectionState>('demo');
  private readonly _lastConnectionError = signal<string | null>(null);

  readonly session = this._session.asReadonly();
  readonly profile = this._profile.asReadonly();
  readonly loadingProfile = this._loadingProfile.asReadonly();
  readonly connectionState = this._connectionState.asReadonly();
  readonly lastConnectionError = this._lastConnectionError.asReadonly();
  readonly user = computed<User | null>(() => this._session()?.user ?? null);
  readonly isAuthenticated = computed<boolean>(() => !!this._session());

  // En modo demostración local (sin Supabase configurado) otorgamos rol 'admin' para pruebas
  readonly role = computed<AppRole | null>(() => {
    if (!this.isConfigured) return 'admin';
    return this._profile()?.role ?? (this.isAuthenticated() ? 'lector' : null);
  });

  readonly isAdmin = computed(() => this.role() === 'admin');
  readonly isWriter = computed(() => this.role() === 'escritor');
  readonly isHelper = computed(() => this.role() === 'ayudante');
  readonly isReader = computed(() => this.role() === 'lector');

  // Permisos derivados alineados con las políticas RLS del esquema unificado
  readonly canAccessAdmin = computed(() => {
    const r = this.role();
    return r === 'admin' || r === 'escritor' || r === 'ayudante';
  });
  readonly canEditVisualSettings = computed(() => this.isAdmin());
  readonly canManageCategories = computed(() => this.isAdmin() || this.isWriter());
  readonly canDeleteCategories = computed(() => this.isAdmin());
  readonly canPublishPosts = computed(() => this.isAdmin() || this.isWriter());
  readonly canDeletePosts = computed(() => this.isAdmin());
  readonly canManageUsers = computed(() => this.isAdmin());

  constructor() {
    const url = environment.supabaseUrl?.trim();
    const key = environment.supabaseAnonKey?.trim();
    this.isConfigured = Boolean(url && key && url.startsWith('http'));

    if (this.isConfigured) {
      this._connectionState.set('checking');
      this.client = createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          // Evita el conocido deadlock NavigatorLockAcquireTimeoutError de GoTrueClient
          // cuando múltiples consultas Angular y onAuthStateChange se ejecutan en paralelo.
          lock: async <R>(_name: string, _acquireTimeout: number, fn: () => Promise<R>): Promise<R> =>
            await fn(),
        },
      });
      this.ready = this.initAuthListener();
      void this.checkConnection();
    } else {
      this._connectionState.set('demo');
      this.ready = Promise.resolve();
    }
  }

  private async initAuthListener(): Promise<void> {
    if (!this.client) return;
    try {
      const { data, error } = await this.client.auth.getSession();
      if (error) {
        console.warn('[Supabase Auth] Error recuperando sesión:', error.message);
      }
      this._session.set(data?.session ?? null);
      if (data?.session?.user) {
        await this.loadMyProfile(data.session.user.id);
      }
    } catch (err: any) {
      console.warn('[Supabase Auth] Excepción al iniciar sesión:', err?.message ?? err);
      this._session.set(null);
      this._profile.set(null);
    }

    this.client.auth.onAuthStateChange((_event, session) => {
      this._session.set(session ?? null);
      if (session?.user) {
        const uid = session.user.id;
        // Diferir la consulta fuera del ciclo síncrono del callback de Auth
        setTimeout(() => {
          void this.loadMyProfile(uid);
        }, 0);
      } else {
        this._profile.set(null);
      }
    });
  }

  async checkConnection(): Promise<boolean> {
    if (!this.client) {
      this._connectionState.set('demo');
      this._lastConnectionError.set(null);
      return false;
    }
    this._connectionState.set('checking');
    try {
      const { error } = await this.client
        .from('site_settings')
        .select('id', { count: 'exact', head: true })
        .limit(1);
      if (error) {
        this.reportConnectionError(error.message);
        return false;
      }
      this.reportConnected();
      return true;
    } catch (err: any) {
      this.reportConnectionError(err?.message || 'No se pudo conectar con Supabase.');
      return false;
    }
  }

  reportConnected(): void {
    if (!this.isConfigured) return;
    this._connectionState.set('connected');
    this._lastConnectionError.set(null);
  }

  reportConnectionError(message: string): void {
    if (!this.isConfigured) return;
    this._connectionState.set('error');
    this._lastConnectionError.set(message);
    console.warn('[Supabase] Error de conexión:', message);
  }

  async loadMyProfile(userId: string): Promise<UserProfile | null> {
    if (!this.client) return null;
    this._loadingProfile.set(true);
    try {
      const { data, error } = await this.client
        .from('profiles')
        .select('id, email, full_name, avatar_url, role, created_at')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        const prof = data as UserProfile;
        this._profile.set(prof);
        return prof;
      }
      if (error) {
        console.warn('[Supabase] Error leyendo perfil:', error.message);
      }
      this._profile.set(null);
      return null;
    } catch (err: any) {
      console.warn('[Supabase] Excepción leyendo perfil:', err?.message ?? err);
      this._profile.set(null);
      return null;
    } finally {
      this._loadingProfile.set(false);
    }
  }

  async signIn(email: string, password: string): Promise<{ error: string | null }> {
    if (!this.client) {
      return { error: 'Supabase no está configurado en environment.ts' };
    }
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    if (data.session?.user) {
      this._session.set(data.session);
      await this.loadMyProfile(data.session.user.id);
    }
    return { error: null };
  }

  async signUp(
    email: string,
    password: string,
    fullName: string,
  ): Promise<{ error: string | null; needsEmailConfirm?: boolean }> {
    if (!this.client) {
      return { error: 'Supabase no está configurado en environment.ts' };
    }
    const { data, error } = await this.client.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName.trim() || email.split('@')[0],
        },
      },
    });
    if (error) return { error: error.message };
    if (data.session?.user) {
      this._session.set(data.session);
      await this.loadMyProfile(data.session.user.id);
      return { error: null, needsEmailConfirm: false };
    }
    return { error: null, needsEmailConfirm: true };
  }

  async signInWithGoogle(): Promise<{ error: string | null }> {
    if (!this.client) {
      return { error: 'Supabase no está configurado en environment.ts' };
    }
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/perfil` : undefined;
    const { error } = await this.client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) return { error: error.message };
    return { error: null };
  }

  async updateMyProfile(input: {
    full_name: string;
    avatar_url?: string;
  }): Promise<{ error: string | null }> {
    const uid = this.user()?.id;
    if (!this.client || !uid) {
      return { error: 'Debes iniciar sesión para actualizar tu perfil.' };
    }
    const { data, error } = await this.client
      .from('profiles')
      .update({
        full_name: input.full_name.trim(),
        avatar_url: input.avatar_url?.trim() || null,
      })
      .eq('id', uid)
      .select('id, email, full_name, avatar_url, role, created_at')
      .maybeSingle();

    if (error) return { error: error.message };
    if (data) {
      this._profile.set(data as UserProfile);
    }
    return { error: null };
  }

  async signOut(): Promise<void> {
    if (!this.client) return;
    await this.client.auth.signOut();
    this._session.set(null);
    this._profile.set(null);
  }
}
