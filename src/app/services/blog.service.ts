import { Injectable, inject, signal } from '@angular/core';
import {
  AdminDashboardMetrics,
  AppRole,
  ArchivePeriod,
  BlogFilter,
  BlogPost,
  Category,
  ContactMessageInput,
  DEFAULT_SITE_SETTINGS,
  DashboardPeriodExportData,
  EMPTY_CATEGORY,
  ExportPostRow,
  HomeSectionLayout,
  PostComment,
  SaveCategoryInput,
  SavePostInput,
  SiteVisualSettings,
  TopRankingsExportData,
  UserProfile,
} from '../models/blog.models';
import { stripHtml } from '../pipes/strip-html.pipe';
import {
  SEED_AUTHORS,
  SEED_CATEGORIES,
  SEED_COMMENTS,
  SEED_POSTS,
} from '../data/seed-posts.data';
import { optimizeImageFileForUpload } from '../utils/image-resolution.util';
import { SupabaseService } from './supabase.service';

const LIKED_STORAGE_KEY = 'nm_liked_posts_v1';
const SAVED_STORAGE_KEY = 'nm_saved_posts_v1';
const LOCAL_POSTS_KEY = 'nm_local_posts_v2';
const LOCAL_CATEGORIES_KEY = 'nm_local_categories_v1';
const LOCAL_COMMENTS_KEY = 'nm_local_comments_v1';
const LOCAL_SETTINGS_KEY = 'nm_site_settings_v2';
const HERO_POST_ID_KEY = 'nm_hero_post_id_v1';
const HERO_SECONDARY_POST_ID_KEY = 'nm_hero_secondary_post_id_v1';
const EVIDENCE_POST_IDS_KEY = 'nm_evidence_post_ids_v1';
const VISITOR_ID_KEY = 'nm_visitor_uid_v1';
const SUBSCRIBER_RATE_KEY = 'nm_sub_rate_v1';

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'guerrillamail.info',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'getnada.com',
  'dispostable.com',
  'fakeinbox.com',
  'maildrop.cc',
  'throwawaymail.com',
  'mintemail.com',
  'mohmal.com',
  'emailondeck.com',
  'burnermail.io',
  'example.com',
  'test.com',
]);

export interface NewsletterSubscribeInput {
  name: string;
  email: string;
  consentAccepted: boolean;
  honeypot?: string;
  elapsedMs?: number;
  challengeAnswer?: string;
  expectedAnswer?: number;
}

// Proyección ligera para listados, portada, tarjetas y tabla de /admin (excluye content_html, content_markdown, wix_rich_content y fts)
const POST_SUMMARY_SELECT = `
  id, wix_id, title, slug, subtitle, excerpt, cover_image_url, cover_image_caption,
  created_by, tags, reading_time_minutes, views_count, likes_count,
  is_featured, is_published, seo_title, seo_description, published_at, updated_at,
  author:authors(id, full_name, slug, avatar_url, role_title),
  category:categories(id, name, slug, description, section_subtitle, display_order, is_primary_nav, is_special, show_on_home, home_layout, home_posts_limit, featured_post_ids),
  comments(count)
`;

// Proyección completa para una sola entrada (incluye content_html, tipografía y SEO; excluye wix_rich_content, content_markdown y fts)
const POST_DETAIL_SELECT = `
  id, wix_id, title, slug, subtitle, excerpt, content_html, cover_image_url, cover_image_caption,
  created_by, tags, reading_time_minutes, views_count, likes_count,
  is_featured, is_published,
  title_font_family, body_font_family, title_font_size, subtitle_font_size, body_font_size,
  seo_title, seo_description, seo_keywords, seo_canonical_url, seo_og_image_url, seo_no_index,
  published_at, updated_at,
  author:authors(id, full_name, slug, avatar_url, role_title, bio),
  category:categories(*),
  comments(count)
`;

export interface PagedPostsResult {
  items: BlogPost[];
  total: number;
}

interface SupabasePostRow {
  id: string;
  wix_id?: string | null;
  title: string;
  slug: string;
  subtitle?: string | null;
  excerpt: string;
  content_html: string;
  content_markdown?: string | null;
  cover_image_url?: string | null;
  cover_image_caption?: string | null;
  created_by?: string | null;
  tags?: string[] | null;
  reading_time_minutes?: number | null;
  views_count?: number | null;
  likes_count?: number | null;
  is_featured?: boolean | null;
  is_published: boolean;
  title_font_family?: string | null;
  body_font_family?: string | null;
  title_font_size?: number | null;
  subtitle_font_size?: number | null;
  body_font_size?: number | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  seo_canonical_url?: string | null;
  seo_og_image_url?: string | null;
  seo_no_index?: boolean | null;
  published_at: string;
  updated_at?: string | null;
  author?: {
    id: string;
    full_name: string;
    slug: string;
    role_title?: string;
    bio?: string;
    avatar_url?: string;
  } | null;
  category?: Partial<Category> | null;
  comments?: { count: number }[];
}

@Injectable({
  providedIn: 'root',
})
export class BlogService {
  private readonly supabase = inject(SupabaseService);

  private readonly _likedIds = signal<Set<string>>(this.readIdSet(LIKED_STORAGE_KEY));
  private readonly _savedIds = signal<Set<string>>(this.readIdSet(SAVED_STORAGE_KEY));
  private readonly _siteSettings = signal<SiteVisualSettings>(this.loadLocalSettings());
  private readonly _heroPostId = signal<string | null>(this.readStoredKey(HERO_POST_ID_KEY));
  private readonly _heroSecondaryPostId = signal<string | null>(
    this.readStoredKey(HERO_SECONDARY_POST_ID_KEY),
  );
  private readonly _evidencePostIds = signal<string[]>(
    this.readStoredIdList(EVIDENCE_POST_IDS_KEY, 2),
  );
  private readonly _hasRemoteHomeSlots = signal(false);
  private readonly _homeSlotsDirty = signal(false);
  private readonly _catalogRevision = signal(0);

  readonly siteSettings = this._siteSettings.asReadonly();
  readonly heroPostId = this._heroPostId.asReadonly();
  readonly heroSecondaryPostId = this._heroSecondaryPostId.asReadonly();
  readonly evidencePostIds = this._evidencePostIds.asReadonly();
  readonly hasRemoteHomeSlots = this._hasRemoteHomeSlots.asReadonly();
  readonly homeSlotsDirty = this._homeSlotsDirty.asReadonly();
  readonly catalogRevision = this._catalogRevision.asReadonly();

  private homeSlotsMutationVersion = 0;
  private homeSlotsPendingWrites = 0;
  private homeSlotsWriteChain: Promise<{ ok: boolean; error?: string }> = Promise.resolve({
    ok: true,
  });

  private localCategories: Category[] = this.loadLocalCategories();
  private localPosts: BlogPost[] = this.loadLocalPosts();
  private localComments: PostComment[] = this.loadLocalComments();
  private cachedCategories: Category[] | null = null;
  private cachedPopularTags: { name: string; count: number }[] | null = null;
  private readonly cachedArchivePeriods = new Map<string, ArchivePeriod[]>();

  constructor() {
    this.applyThemeTokens(this._siteSettings());
    void this.loadSiteSettings();
  }

  get isUsingSupabase(): boolean {
    return this.supabase.isConfigured;
  }

  /* ========================================================================
   * CONFIGURACIÓN VISUAL DEL SITIO
   * ======================================================================== */

  async loadSiteSettings(): Promise<SiteVisualSettings> {
    if (this.supabase.client) {
      const versionBefore = this.homeSlotsMutationVersion;
      try {
        const { data, error } = await this.supabase.client
          .from('site_settings')
          .select('*')
          .eq('id', 'default')
          .maybeSingle();
        if (!error && data) {
          this.supabase.reportConnected();
          const raw = data as Record<string, unknown>;
          const hasRemoteSlots = this.hasRemoteHomeSlotsInRaw(raw);
          this._hasRemoteHomeSlots.set(hasRemoteSlots);
          if (
            hasRemoteSlots &&
            this.homeSlotsPendingWrites === 0 &&
            this.homeSlotsMutationVersion === versionBefore &&
            !this._homeSlotsDirty()
          ) {
            this.syncHomeSlotsFromRawSettings(raw);
          }
          const merged = this.normalizeSiteSettings(data as Partial<SiteVisualSettings>);
          this._siteSettings.set(merged);
          this.applyThemeTokens(merged);
          return merged;
        }
        if (error) {
          this.supabase.reportConnectionError(error.message);
        }
      } catch (err: any) {
        this.supabase.reportConnectionError(err?.message || 'Error consultando site_settings');
      }
    }
    const local = this.loadLocalSettings();
    this._siteSettings.set(local);
    this.applyThemeTokens(local);
    return local;
  }

  async saveSiteSettings(
    settings: SiteVisualSettings,
  ): Promise<{ ok: boolean; error?: string }> {
    const clean: SiteVisualSettings = { ...DEFAULT_SITE_SETTINGS, ...settings, id: 'default' };

    if (this.supabase.client) {
      const payload = {
        ...clean,
        monthly_intro_body: this.buildMonthlyIntroPayload(clean.monthly_intro_body),
        updated_at: new Date().toISOString(),
      };
      const { error } = await this.supabase.client
        .from('site_settings')
        .upsert(payload);
      if (error) {
        return { ok: false, error: error.message };
      }
      this._hasRemoteHomeSlots.set(true);
      this._homeSlotsDirty.set(false);
    }

    this._siteSettings.set(clean);
    this.saveLocalSettings(clean);
    this.applyThemeTokens(clean);
    return { ok: true };
  }

  private hasRemoteHomeSlotsInRaw(raw: Record<string, unknown>): boolean {
    const rawBody = raw?.['monthly_intro_body'];
    if (!rawBody || Array.isArray(rawBody) || typeof rawBody !== 'object') return false;
    const slots = (rawBody as { home_slots?: unknown }).home_slots;
    return Boolean(slots && typeof slots === 'object');
  }

  private buildMonthlyIntroPayload(columns: string[]): {
    columns: string[];
    home_slots: {
      hero_post_id: string | null;
      hero_secondary_post_id: string | null;
      evidence_post_ids: string[];
    };
  } {
    const heroId = this._heroPostId();
    const rawSecId = this._heroSecondaryPostId();
    const secId = rawSecId && rawSecId !== heroId ? rawSecId : null;
    const evIds = Array.from(
      new Set(
        this._evidencePostIds().filter((id) => Boolean(id) && id !== heroId && id !== secId),
      ),
    ).slice(0, 2);

    return {
      columns: Array.isArray(columns) ? columns : [...DEFAULT_SITE_SETTINGS.monthly_intro_body],
      home_slots: {
        hero_post_id: heroId,
        hero_secondary_post_id: secId,
        evidence_post_ids: evIds,
      },
    };
  }

  private syncHomeSlotsFromRawSettings(raw: Record<string, unknown>): void {
    const rawBody = raw?.['monthly_intro_body'];
    if (!rawBody || Array.isArray(rawBody) || typeof rawBody !== 'object') return;
    const slots = (rawBody as { home_slots?: unknown }).home_slots;
    if (!slots || typeof slots !== 'object') return;

    const s = slots as {
      hero_post_id?: unknown;
      hero_secondary_post_id?: unknown;
      evidence_post_ids?: unknown;
    };

    if ('hero_post_id' in s) {
      const heroId =
        typeof s.hero_post_id === 'string' && s.hero_post_id.trim()
          ? s.hero_post_id.trim()
          : null;
      this._heroPostId.set(heroId);
      this.writeStoredKey(HERO_POST_ID_KEY, heroId);
    }
    if ('hero_secondary_post_id' in s) {
      const secId =
        typeof s.hero_secondary_post_id === 'string' && s.hero_secondary_post_id.trim()
          ? s.hero_secondary_post_id.trim()
          : null;
      this._heroSecondaryPostId.set(secId);
      this.writeStoredKey(HERO_SECONDARY_POST_ID_KEY, secId);
    }
    if (Array.isArray(s.evidence_post_ids)) {
      const evIds = Array.from(
        new Set(
          s.evidence_post_ids
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim()),
        ),
      ).slice(0, 2);
      this._evidencePostIds.set(evIds);
      this.writeStoredIdList(EVIDENCE_POST_IDS_KEY, evIds);
    }
  }

  async waitForPendingHomeSlotsWrites(): Promise<void> {
    try {
      await this.homeSlotsWriteChain;
    } catch {
      // ignore
    }
  }

  async syncHomeSlotsToSupabase(): Promise<{ ok: boolean; error?: string }> {
    const res = await this.persistHomeSlotsToSupabase();
    if (res.ok) {
      this._catalogRevision.update((v) => v + 1);
    }
    return res;
  }

  private persistHomeSlotsToSupabase(): Promise<{ ok: boolean; error?: string }> {
    if (!this.supabase.client) {
      this._homeSlotsDirty.set(false);
      return Promise.resolve({ ok: true });
    }

    // Serializar escrituras para que clics rápidos en Hero, Secundaria y Evidencia 1/2
    // nunca se sobrescriban fuera de orden en Supabase.
    this.homeSlotsPendingWrites += 1;
    const queued = this.homeSlotsWriteChain
      .catch(() => ({ ok: false }))
      .then(() => this.executePersistHomeSlotsToSupabase())
      .finally(() => {
        this.homeSlotsPendingWrites = Math.max(0, this.homeSlotsPendingWrites - 1);
      });
    this.homeSlotsWriteChain = queued;
    return queued;
  }

  private async executePersistHomeSlotsToSupabase(): Promise<{ ok: boolean; error?: string }> {
    if (!this.supabase.client) return { ok: true };
    try {
      const payload = this.buildMonthlyIntroPayload(this._siteSettings().monthly_intro_body);
      const { data, error } = await this.supabase.client
        .from('site_settings')
        .update({
          monthly_intro_body: payload,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 'default')
        .select('id, monthly_intro_body')
        .maybeSingle();

      if (error) {
        this._homeSlotsDirty.set(true);
        return { ok: false, error: error.message };
      }

      if (!data) {
        // Si la fila 'default' no existía o no se actualizó, intentar upsert explícito
        const { data: upserted, error: upsertErr } = await this.supabase.client
          .from('site_settings')
          .upsert({
            ...this._siteSettings(),
            id: 'default',
            monthly_intro_body: payload,
            updated_at: new Date().toISOString(),
          })
          .select('id, monthly_intro_body')
          .maybeSingle();

        if (upsertErr) {
          this._homeSlotsDirty.set(true);
          return { ok: false, error: upsertErr.message };
        }
        if (!upserted) {
          this._homeSlotsDirty.set(true);
          return {
            ok: false,
            error:
              'No se pudo actualizar site_settings en Supabase (verifica que tu sesión siga activa con rol admin).',
          };
        }
      }

      this._hasRemoteHomeSlots.set(true);
      this._homeSlotsDirty.set(false);
      return { ok: true };
    } catch (err: any) {
      this._homeSlotsDirty.set(true);
      return { ok: false, error: err?.message || 'No se pudo guardar la selección de portada.' };
    }
  }

  /**
   * Define la única entrada principal del Hero de la portada y sincroniza en Supabase
   * para todos los visitantes del portal.
   */
  async setHeroPostId(postId: string | null): Promise<{ ok: boolean; error?: string }> {
    const cleanId = postId?.trim() || null;
    this.homeSlotsMutationVersion += 1;
    this._homeSlotsDirty.set(true);
    this._heroPostId.set(cleanId);
    this.writeStoredKey(HERO_POST_ID_KEY, cleanId);
    if (cleanId && this._heroSecondaryPostId() === cleanId) {
      this._heroSecondaryPostId.set(null);
      this.writeStoredKey(HERO_SECONDARY_POST_ID_KEY, null);
    }
    if (cleanId && this._evidencePostIds().includes(cleanId)) {
      const nextEv = this._evidencePostIds().filter((id) => id !== cleanId);
      this._evidencePostIds.set(nextEv);
      this.writeStoredIdList(EVIDENCE_POST_IDS_KEY, nextEv);
    }
    const saved = await this.persistHomeSlotsToSupabase();
    this._catalogRevision.update((v) => v + 1);
    return saved;
  }

  /**
   * Define la única entrada secundaria del Hero (debajo de Comunidad y Redes) y sincroniza en Supabase.
   */
  async setHeroSecondaryPostId(postId: string | null): Promise<{ ok: boolean; error?: string }> {
    const cleanId = postId?.trim() || null;
    this.homeSlotsMutationVersion += 1;
    this._homeSlotsDirty.set(true);
    this._heroSecondaryPostId.set(cleanId);
    this.writeStoredKey(HERO_SECONDARY_POST_ID_KEY, cleanId);
    if (cleanId && this._heroPostId() === cleanId) {
      this._heroPostId.set(null);
      this.writeStoredKey(HERO_POST_ID_KEY, null);
    }
    if (cleanId && this._evidencePostIds().includes(cleanId)) {
      const nextEv = this._evidencePostIds().filter((id) => id !== cleanId);
      this._evidencePostIds.set(nextEv);
      this.writeStoredIdList(EVIDENCE_POST_IDS_KEY, nextEv);
    }
    const saved = await this.persistHomeSlotsToSupabase();
    this._catalogRevision.update((v) => v + 1);
    return saved;
  }

  /**
   * Alterna una entrada dentro de las 2 entradas secundarias de Evidencia (Evidencia 1 y 2)
   * y sincroniza la selección en Supabase para todos los visitantes.
   */
  async toggleEvidencePostId(
    postId: string,
  ): Promise<{ selected: boolean; ids: string[]; ok: boolean; error?: string }> {
    const cleanId = postId.trim();
    const curr = this._evidencePostIds();
    let next: string[];
    let selected: boolean;

    if (curr.includes(cleanId)) {
      next = curr.filter((id) => id !== cleanId);
      selected = false;
    } else if (curr.length < 2) {
      next = [...curr, cleanId];
      selected = true;
    } else {
      next = [curr[1], cleanId];
      selected = true;
    }

    this.homeSlotsMutationVersion += 1;
    this._homeSlotsDirty.set(true);

    if (selected) {
      if (this._heroPostId() === cleanId) {
        this._heroPostId.set(null);
        this.writeStoredKey(HERO_POST_ID_KEY, null);
      }
      if (this._heroSecondaryPostId() === cleanId) {
        this._heroSecondaryPostId.set(null);
        this.writeStoredKey(HERO_SECONDARY_POST_ID_KEY, null);
      }
    }

    this._evidencePostIds.set(next);
    this.writeStoredIdList(EVIDENCE_POST_IDS_KEY, next);
    const saved = await this.persistHomeSlotsToSupabase();
    this._catalogRevision.update((v) => v + 1);
    return { selected, ids: next, ...saved };
  }

  async removeEvidencePostId(postId: string): Promise<{ ok: boolean; error?: string }> {
    const next = this._evidencePostIds().filter((id) => id !== postId);
    this.homeSlotsMutationVersion += 1;
    this._homeSlotsDirty.set(true);
    this._evidencePostIds.set(next);
    this.writeStoredIdList(EVIDENCE_POST_IDS_KEY, next);
    const saved = await this.persistHomeSlotsToSupabase();
    this._catalogRevision.update((v) => v + 1);
    return saved;
  }

  /**
   * Obtiene hasta 2 entradas seleccionadas manualmente para la franja "Evidencia en 3 minutos".
   */
  async getEvidencePosts(): Promise<BlogPost[]> {
    const ids = this._evidencePostIds().slice(0, 2);
    if (ids.length === 0) return [];

    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .in('id', ids)
          .eq('is_published', true);
        if (!error && data) {
          this.supabase.reportConnected();
          const byId = new Map(
            (data as unknown as SupabasePostRow[]).map((row) => [row.id, this.mapSupabasePost(row)]),
          );
          return ids.map((id) => byId.get(id)).filter((p): p is BlogPost => Boolean(p));
        }
        if (error) {
          console.warn('[BlogService] Error cargando Evidencias 1 y 2:', error.message);
        }
        return [];
      } catch (err: any) {
        console.warn('[BlogService] Excepción cargando Evidencias 1 y 2:', err?.message ?? err);
        return [];
      }
    }

    return ids
      .map((id) => this.localPosts.find((p) => p.id === id && p.is_published))
      .filter((p): p is BlogPost => Boolean(p));
  }

  private readStoredIdList(key: string, maxItems: number): string[] {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .slice(0, maxItems);
    } catch {
      return [];
    }
  }

  private writeStoredIdList(key: string, ids: string[]): void {
    try {
      if (ids.length > 0) {
        localStorage.setItem(key, JSON.stringify(ids));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  }

  private readStoredKey(key: string): string | null {
    try {
      return localStorage.getItem(key) || null;
    } catch {
      return null;
    }
  }

  private writeStoredKey(key: string, value: string | null): void {
    try {
      if (value) {
        localStorage.setItem(key, value);
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  }

  /**
   * Obtiene la única entrada principal seleccionada para el Hero (si está publicada).
   */
  async getHeroPost(): Promise<BlogPost | null> {
    return this.getPublishedSummaryById(this._heroPostId());
  }

  /**
   * Obtiene la única entrada secundaria seleccionada para el Hero (si está publicada).
   */
  async getHeroSecondaryPost(): Promise<BlogPost | null> {
    return this.getPublishedSummaryById(this._heroSecondaryPostId());
  }

  private async getPublishedSummaryById(postId: string | null): Promise<BlogPost | null> {
    if (!postId) return null;

    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .eq('id', postId)
          .eq('is_published', true)
          .maybeSingle();
        if (!error && data) {
          this.supabase.reportConnected();
          return this.mapSupabasePost(data as unknown as SupabasePostRow);
        }
        if (error) {
          console.warn('[BlogService] Error cargando entrada de portada:', error.message);
        }
        return null;
      } catch (err: any) {
        console.warn('[BlogService] Excepción cargando entrada de portada:', err?.message ?? err);
        return null;
      }
    }

    return this.localPosts.find((p) => p.id === postId && p.is_published) ?? null;
  }

  async resetSiteSettings(): Promise<SiteVisualSettings> {
    await this.saveSiteSettings({ ...DEFAULT_SITE_SETTINGS });
    return this._siteSettings();
  }

  applyThemeTokens(settings: SiteVisualSettings): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.style.setProperty('--nm-blue', settings.primary_color || DEFAULT_SITE_SETTINGS.primary_color);
    root.style.setProperty(
      '--nm-blue-dark',
      settings.primary_dark_color || DEFAULT_SITE_SETTINGS.primary_dark_color,
    );
    root.style.setProperty('--nm-blue-navy', settings.navy_color || DEFAULT_SITE_SETTINGS.navy_color);
    root.style.setProperty(
      '--nm-font-display',
      settings.default_title_font || DEFAULT_SITE_SETTINGS.default_title_font,
    );
    root.style.setProperty(
      '--nm-font-sans',
      settings.default_body_font || DEFAULT_SITE_SETTINGS.default_body_font,
    );
  }

  /* ========================================================================
   * INTERACCIONES (LIKES Y GUARDADOS)
   * ======================================================================== */

  isLiked(postId: string): boolean {
    return this._likedIds().has(postId);
  }

  isSaved(postId: string): boolean {
    return this._savedIds().has(postId);
  }

  toggleSave(postId: string): boolean {
    const next = new Set(this._savedIds());
    let saved: boolean;
    if (next.has(postId)) {
      next.delete(postId);
      saved = false;
    } else {
      next.add(postId);
      saved = true;
    }
    this._savedIds.set(next);
    this.writeIdSet(SAVED_STORAGE_KEY, next);
    return saved;
  }

  /* ========================================================================
   * CATEGORÍAS / SECCIONES VISUALES
   * ======================================================================== */

  async getCategories(forceRefresh = false): Promise<Category[]> {
    if (!forceRefresh && this.cachedCategories) {
      return this.cachedCategories;
    }

    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('categories')
          .select('*')
          .order('display_order', { ascending: true });
        if (!error && data && data.length > 0) {
          this.supabase.reportConnected();
          this.cachedCategories = (data as Partial<Category>[]).map((c) =>
            this.normalizeCategory(c),
          );
          return this.cachedCategories;
        }
        if (error) {
          this.supabase.reportConnectionError(error.message);
        }
      } catch (err: any) {
        this.supabase.reportConnectionError(err?.message || 'Error consultando categories');
      }
    }
    this.cachedCategories = [...this.localCategories]
      .map((c) => this.normalizeCategory(c))
      .sort((a, b) => a.display_order - b.display_order);
    return this.cachedCategories;
  }

  private invalidateCaches(): void {
    this.cachedCategories = null;
    this.cachedPopularTags = null;
    this.cachedArchivePeriods.clear();
  }

  async saveCategory(
    input: SaveCategoryInput,
  ): Promise<{ category?: Category; error?: string }> {
    const slug = (input.slug?.trim() || this.slugify(input.name)).toLowerCase();
    const existingList = await this.getCategories();

    if (this.supabase.client) {
      const payload = {
        name: input.name.trim(),
        slug,
        description: input.description?.trim() || null,
        section_subtitle: input.section_subtitle?.trim() || null,
        display_order: input.display_order ?? existingList.length + 1,
        is_primary_nav: input.is_primary_nav,
        is_special: input.is_special,
        show_on_home: input.show_on_home,
        home_layout: input.home_layout,
        home_posts_limit: Math.max(1, Math.min(12, Number(input.home_posts_limit) || 3)),
        featured_post_ids: input.featured_post_ids ?? [],
        seo_title: input.seo_title?.trim() || null,
        seo_description: input.seo_description?.trim() || null,
      };

      const query = input.id
        ? this.supabase.client
            .from('categories')
            .update(payload)
            .eq('id', input.id)
            .select()
            .single()
        : this.supabase.client.from('categories').insert(payload).select().single();

      const { data, error } = await query;
      if (error) return { error: error.message };
      this.invalidateCaches();
      this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
      return { category: this.normalizeCategory(data as Partial<Category>) };
    }

    let saved: Category;
    if (input.id) {
      const idx = this.localCategories.findIndex((c) => c.id === input.id);
      const current = idx >= 0 ? this.localCategories[idx] : null;
      saved = {
        id: input.id,
        name: input.name.trim(),
        slug,
        description: input.description?.trim() || undefined,
        section_subtitle: input.section_subtitle?.trim() || undefined,
        display_order: input.display_order ?? current?.display_order ?? existingList.length + 1,
        is_primary_nav: input.is_primary_nav,
        is_special: input.is_special,
        show_on_home: input.show_on_home,
        home_layout: input.home_layout,
        home_posts_limit: Math.max(1, Math.min(12, Number(input.home_posts_limit) || 3)),
        featured_post_ids: input.featured_post_ids ?? current?.featured_post_ids ?? [],
        seo_title: input.seo_title?.trim() || undefined,
        seo_description: input.seo_description?.trim() || undefined,
      };
      if (idx >= 0) {
        this.localCategories[idx] = saved;
      } else {
        this.localCategories.push(saved);
      }
      // Actualizar referencias embebidas en posts locales
      this.localPosts = this.localPosts.map((p) =>
        p.category.id === saved.id ? { ...p, category: saved } : p,
      );
      this.saveLocalPosts();
    } else {
      saved = {
        id: `cat-${Date.now()}`,
        name: input.name.trim(),
        slug,
        description: input.description?.trim() || undefined,
        section_subtitle: input.section_subtitle?.trim() || undefined,
        display_order: input.display_order ?? existingList.length + 1,
        is_primary_nav: input.is_primary_nav,
        is_special: input.is_special,
        show_on_home: input.show_on_home,
        home_layout: input.home_layout,
        home_posts_limit: Math.max(1, Math.min(12, Number(input.home_posts_limit) || 3)),
        featured_post_ids: input.featured_post_ids ?? [],
        seo_title: input.seo_title?.trim() || undefined,
        seo_description: input.seo_description?.trim() || undefined,
      };
      this.localCategories = [...this.localCategories, saved];
    }

    this.saveLocalCategories();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return { category: saved };
  }

  async deleteCategory(categoryId: string): Promise<{ error?: string }> {
    if (this.supabase.client) {
      const { error } = await this.supabase.client
        .from('categories')
        .delete()
        .eq('id', categoryId);
      if (error) return { error: error.message };
      this.invalidateCaches();
      this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
      return {};
    }

    this.localCategories = this.localCategories.filter((c) => c.id !== categoryId);
    this.saveLocalCategories();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return {};
  }

  async moveCategoryOrder(categoryId: string, direction: 'up' | 'down'): Promise<void> {
    const ordered = await this.getCategories();
    const index = ordered.findIndex((c) => c.id === categoryId);
    if (index < 0) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= ordered.length) return;

    const copy = [...ordered];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);

    const updated = copy.map((cat, idx) => ({ ...cat, display_order: idx + 1 }));

    if (this.supabase.client) {
      await Promise.all(
        updated.map((c) =>
          this.supabase.client!
            .from('categories')
            .update({ display_order: c.display_order })
            .eq('id', c.id),
        ),
      );
    } else {
      this.localCategories = updated;
      this.saveLocalCategories();
    }
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
  }

  async setCategoryFeaturedPosts(
    categoryId: string,
    featuredPostIds: string[],
  ): Promise<{ error?: string }> {
    if (this.supabase.client) {
      const { error } = await this.supabase.client
        .from('categories')
        .update({ featured_post_ids: featuredPostIds })
        .eq('id', categoryId);
      if (error) return { error: error.message };
      this.invalidateCaches();
      this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
      return {};
    }

    this.localCategories = this.localCategories.map((c) =>
      c.id === categoryId ? { ...c, featured_post_ids: [...featuredPostIds] } : c,
    );
    this.saveLocalCategories();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return {};
  }

  /**
   * Activa o desactiva directamente la visibilidad de una categoría/sección en la portada.
   */
  async setCategoryHomeVisibility(
    categoryId: string,
    showOnHome: boolean,
  ): Promise<{ error?: string }> {
    if (this.supabase.client) {
      const { error } = await this.supabase.client
        .from('categories')
        .update({ show_on_home: showOnHome })
        .eq('id', categoryId);
      if (error) return { error: error.message };
      this.invalidateCaches();
      this._catalogRevision.update((v) => v + 1);
      return {};
    }

    this.localCategories = this.localCategories.map((c) =>
      c.id === categoryId ? { ...c, show_on_home: showOnHome } : c,
    );
    this.saveLocalCategories();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return {};
  }

  /**
   * Ajusta directamente el límite de entradas visibles en portada para una categoría (1 a 12).
   */
  async setCategoryHomePostsLimit(
    categoryId: string,
    limit: number,
  ): Promise<{ error?: string }> {
    const cleanLimit = Math.max(1, Math.min(12, Math.round(limit)));
    if (this.supabase.client) {
      const { error } = await this.supabase.client
        .from('categories')
        .update({ home_posts_limit: cleanLimit })
        .eq('id', categoryId);
      if (error) return { error: error.message };
      this.invalidateCaches();
      this._catalogRevision.update((v) => v + 1);
      return {};
    }

    this.localCategories = this.localCategories.map((c) =>
      c.id === categoryId ? { ...c, home_posts_limit: cleanLimit } : c,
    );
    this.saveLocalCategories();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return {};
  }

  /**
   * Activa o desactiva el modo "Sección especial" (recuadro verde de Especiales en el inicio)
   * sincronizando `is_special` y `home_layout`.
   */
  async setCategorySpecialMode(
    categoryId: string,
    isSpecial: boolean,
    currentLayout: HomeSectionLayout = 'grid-3',
  ): Promise<{ nextLayout: HomeSectionLayout; error?: string }> {
    const nextLayout: HomeSectionLayout = isSpecial
      ? 'special'
      : currentLayout === 'special'
        ? 'grid-3'
        : currentLayout;

    if (this.supabase.client) {
      const { error } = await this.supabase.client
        .from('categories')
        .update({ is_special: isSpecial, home_layout: nextLayout })
        .eq('id', categoryId);
      if (error) return { nextLayout, error: error.message };
      this.invalidateCaches();
      this._catalogRevision.update((v) => v + 1);
      return { nextLayout };
    }

    this.localCategories = this.localCategories.map((c) =>
      c.id === categoryId ? { ...c, is_special: isSpecial, home_layout: nextLayout } : c,
    );
    this.saveLocalCategories();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return { nextLayout };
  }

  /* ========================================================================
   * ENTRADAS DE BLOG (LECTURA, DESTACADOS, RELACIONADOS Y CRUD)
   * ======================================================================== */

  async getPosts(filter?: BlogFilter): Promise<BlogPost[]> {
    const page = await this.getPostsPage({
      ...filter,
      limit: filter?.limit ?? 24,
      offset: filter?.offset ?? 0,
    });
    return page.items;
  }

  async getPostsPage(filter?: BlogFilter): Promise<PagedPostsResult> {
    const limit = filter?.limit ?? 12;
    const offset = filter?.offset ?? 0;

    if (this.supabase.client) {
      try {
        let query = this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT, { count: 'exact' })
          .eq('is_published', true)
          .order('published_at', { ascending: false });

        if (filter?.status === 'published') {
          query = query.eq('is_published', true);
        } else if (filter?.status === 'draft') {
          query = query.eq('is_published', false);
        }

        if (filter?.categorySlug) {
          const cats = await this.getCategories();
          if (filter.categorySlug === 'especiales') {
            const specialIds = this.getSpecialCategoryIds(cats);
            if (specialIds.length > 0) {
              query = query.in('category_id', specialIds);
            } else {
              return { items: [], total: 0 };
            }
          } else {
            const matched = cats.find((c) => c.slug === filter.categorySlug);
            if (matched) {
              query = query.eq('category_id', matched.id);
            } else {
              return { items: [], total: 0 };
            }
          }
        }

        if (filter?.tag) {
          query = query.contains('tags', [filter.tag.toLowerCase()]);
        }

        if (filter?.query?.trim()) {
          const term = filter.query.trim();
          query = query.or(
            `fts.wfts(spanish).${term},title.ilike.%${term}%,excerpt.ilike.%${term}%`,
          );
        }

        if (filter?.year && Number.isFinite(filter.year)) {
          const y = Math.trunc(filter.year);
          if (filter.month && filter.month >= 1 && filter.month <= 12) {
            const m = Math.trunc(filter.month);
            const startIso = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0)).toISOString();
            const endIso = new Date(Date.UTC(y, m, 1, 0, 0, 0)).toISOString();
            query = query.gte('published_at', startIso).lt('published_at', endIso);
          } else {
            const startIso = new Date(Date.UTC(y, 0, 1, 0, 0, 0)).toISOString();
            const endIso = new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0)).toISOString();
            query = query.gte('published_at', startIso).lt('published_at', endIso);
          }
        }

        query = query.range(offset, offset + limit - 1);

        const { data, error, count } = await query;
        if (!error && data) {
          this.supabase.reportConnected();
          return {
            items: (data as unknown as SupabasePostRow[]).map((row) => this.mapSupabasePost(row)),
            total: count ?? data.length,
          };
        }
        if (error) {
          this.supabase.reportConnectionError(error.message);
        }
      } catch (err: any) {
        this.supabase.reportConnectionError(err?.message || 'Error consultando posts');
      }
    }

    const allFiltered = this.filterLocalPosts({
      categorySlug: filter?.categorySlug,
      tag: filter?.tag,
      query: filter?.query,
      year: filter?.year,
      month: filter?.month,
    });
    return {
      items: allFiltered.slice(offset, offset + limit),
      total: allFiltered.length,
    };
  }

  /**
   * Devuelve el índice histórico de publicaciones agrupado por año y mes (descendente),
   * útil para el navegador histórico y para determinar la "Edición actual".
   */
  async getArchivePeriods(categorySlug?: string): Promise<ArchivePeriod[]> {
    const cacheKey = categorySlug ? `cat:${categorySlug}` : '__all__';
    const cached = this.cachedArchivePeriods.get(cacheKey);
    if (cached) return cached;

    const MONTH_NAMES = [
      'Enero',
      'Febrero',
      'Marzo',
      'Abril',
      'Mayo',
      'Junio',
      'Julio',
      'Agosto',
      'Septiembre',
      'Octubre',
      'Noviembre',
      'Diciembre',
    ];

    const dates: string[] = [];

    if (this.supabase.client) {
      try {
        let categoryIds: string[] | null = null;
        if (categorySlug) {
          const cats = await this.getCategories();
          if (categorySlug === 'especiales') {
            categoryIds = this.getSpecialCategoryIds(cats);
            if (categoryIds.length === 0) {
              this.cachedArchivePeriods.set(cacheKey, []);
              return [];
            }
          } else {
            const matched = cats.find((c) => c.slug === categorySlug);
            if (matched) {
              categoryIds = [matched.id];
            } else {
              this.cachedArchivePeriods.set(cacheKey, []);
              return [];
            }
          }
        }

        const pageSize = 1000;
        for (let page = 0; page < 4; page++) {
          let q = this.supabase.client
            .from('posts')
            .select('published_at')
            .eq('is_published', true)
            .order('published_at', { ascending: false })
            .range(page * pageSize, page * pageSize + pageSize - 1);

          if (categoryIds && categoryIds.length === 1) {
            q = q.eq('category_id', categoryIds[0]);
          } else if (categoryIds && categoryIds.length > 1) {
            q = q.in('category_id', categoryIds);
          }

          const { data, error } = await q;
          if (error || !data) break;
          for (const row of data as { published_at?: string | null }[]) {
            if (row.published_at) dates.push(row.published_at);
          }
          if (data.length < pageSize) break;
        }
      } catch {
        // Fallback local abajo
      }
    }

    if (dates.length === 0) {
      const localList = this.filterLocalPosts({ categorySlug });
      for (const p of localList) {
        if (p.published_at) dates.push(p.published_at);
      }
    }

    const bucket = new Map<string, ArchivePeriod>();
    for (const iso of dates) {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) continue;
      const year = dt.getUTCFullYear();
      const month = dt.getUTCMonth() + 1;
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const existing = bucket.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const monthName = MONTH_NAMES[month - 1] ?? `Mes ${month}`;
        bucket.set(key, {
          year,
          month,
          key,
          monthName,
          label: `${monthName} ${year}`,
          count: 1,
        });
      }
    }

    const periods = [...bucket.values()].sort((a, b) =>
      a.year !== b.year ? b.year - a.year : b.month - a.month,
    );
    this.cachedArchivePeriods.set(cacheKey, periods);
    return periods;
  }

  /**
   * Listado paginado y ligero (publicadas + borradores) para /admin.
   */
  async getAdminPostsPage(filter?: BlogFilter): Promise<PagedPostsResult> {
    const limit = filter?.limit ?? 25;
    const offset = filter?.offset ?? 0;

    if (this.supabase.client) {
      try {
        let query = this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT, { count: 'exact' })
          .order('published_at', { ascending: false });

        if (filter?.status === 'published') {
          query = query.eq('is_published', true);
        } else if (filter?.status === 'draft') {
          query = query.eq('is_published', false);
        }

        if (filter?.categorySlug) {
          const cats = await this.getCategories();
          if (filter.categorySlug === 'especiales') {
            const specialIds = this.getSpecialCategoryIds(cats);
            if (specialIds.length > 0) {
              query = query.in('category_id', specialIds);
            } else {
              return { items: [], total: 0 };
            }
          } else {
            const matched = cats.find((c) => c.slug === filter.categorySlug);
            if (matched) {
              query = query.eq('category_id', matched.id);
            } else {
              return { items: [], total: 0 };
            }
          }
        }

        if (filter?.query?.trim()) {
          const term = filter.query.trim();
          query = query.or(
            `fts.wfts(spanish).${term},title.ilike.%${term}%,excerpt.ilike.%${term}%`,
          );
        }

        if (filter?.year && Number.isFinite(filter.year)) {
          const y = Math.trunc(filter.year);
          if (filter.month && filter.month >= 1 && filter.month <= 12) {
            const m = Math.trunc(filter.month);
            const startIso = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0)).toISOString();
            const endIso = new Date(Date.UTC(y, m, 1, 0, 0, 0)).toISOString();
            query = query.gte('published_at', startIso).lt('published_at', endIso);
          } else {
            const startIso = new Date(Date.UTC(y, 0, 1, 0, 0, 0)).toISOString();
            const endIso = new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0)).toISOString();
            query = query.gte('published_at', startIso).lt('published_at', endIso);
          }
        }

        query = query.range(offset, offset + limit - 1);

        const { data, error, count } = await query;
        if (!error && data) {
          this.supabase.reportConnected();
          return {
            items: (data as unknown as SupabasePostRow[]).map((row) => this.mapSupabasePost(row)),
            total: count ?? data.length,
          };
        }
        if (error) {
          this.supabase.reportConnectionError(error.message);
        }
      } catch (err: any) {
        this.supabase.reportConnectionError(err?.message || 'Error consultando posts en admin');
      }
    }

    let list = [...this.localPosts]
      .map((p) => ({
        ...p,
        comments_count: this.localComments.filter((c) => c.post_id === p.id).length,
      }))
      .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

    if (filter?.status === 'published') {
      list = list.filter((p) => p.is_published);
    } else if (filter?.status === 'draft') {
      list = list.filter((p) => !p.is_published);
    }
    if (filter?.categorySlug) {
      if (filter.categorySlug === 'especiales') {
        list = list.filter((p) => this.isSpecialCategory(p.category));
      } else {
        list = list.filter((p) => p.category.slug === filter.categorySlug);
      }
    }
    if (filter?.query?.trim()) {
      const q = filter.query.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.author.full_name.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    return {
      items: list.slice(offset, offset + limit),
      total: list.length,
    };
  }

  async getAdminPosts(): Promise<BlogPost[]> {
    const page = await this.getAdminPostsPage({ limit: 50, offset: 0 });
    return page.items;
  }

  async getPostsByCategorySlug(slug: string, limit = 4): Promise<BlogPost[]> {
    return this.getPosts({ categorySlug: slug, limit });
  }

  /**
   * Devuelve las entradas para una sección visible (Edición Actual / portada).
   * Ordena estrictamente por fecha de publicación más reciente (`published_at DESC`)
   * para que cada sección muestre siempre las noticias recientes y no destacados antiguos de Wix.
   */
  async getPostsForHomeSection(
    category: Category,
    options?: { latestOnly?: boolean },
  ): Promise<BlogPost[]> {
    const limit = Math.max(1, category.home_posts_limit || 3);
    const pinnedIds = options?.latestOnly ? [] : (category.featured_post_ids ?? []);

    if (this.supabase.client) {
      try {
        const pinnedPromise =
          pinnedIds.length > 0
            ? this.supabase.client
                .from('posts')
                .select(POST_SUMMARY_SELECT)
                .in('id', pinnedIds)
                .eq('is_published', true)
            : Promise.resolve({ data: [], error: null });

        const recentPromise = this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .eq('category_id', category.id)
          .eq('is_published', true)
          .order('published_at', { ascending: false })
          .limit(limit + pinnedIds.length);

        const [pinnedRes, recentRes] = await Promise.all([pinnedPromise, recentPromise]);
        const pinnedMap = new Map(
          ((pinnedRes.data as unknown as SupabasePostRow[]) || []).map((r) => [
            r.id,
            this.mapSupabasePost(r),
          ]),
        );

        const ordered: BlogPost[] = [];
        const used = new Set<string>();

        for (const id of pinnedIds) {
          const found = pinnedMap.get(id);
          if (found && !used.has(found.id)) {
            ordered.push(found);
            used.add(found.id);
          }
        }

        for (const row of (recentRes.data as unknown as SupabasePostRow[]) || []) {
          if (ordered.length >= limit) break;
          if (!used.has(row.id)) {
            ordered.push(this.mapSupabasePost(row));
            used.add(row.id);
          }
        }

        return ordered.slice(0, limit);
      } catch {
        // Fallback local
      }
    }

    const allInCategory = this.filterLocalPosts({ categorySlug: category.slug });
    const byId = new Map(allInCategory.map((p) => [p.id, p]));
    const ordered: BlogPost[] = [];
    const used = new Set<string>();

    for (const id of pinnedIds) {
      const found = byId.get(id);
      if (found && !used.has(found.id)) {
        ordered.push(found);
        used.add(found.id);
      }
    }
    for (const post of allInCategory) {
      if (post.is_featured && !used.has(post.id)) {
        ordered.push(post);
        used.add(post.id);
      }
    }
    for (const post of allInCategory) {
      if (!used.has(post.id)) {
        ordered.push(post);
        used.add(post.id);
      }
    }
    return ordered.slice(0, limit);
  }

  /**
   * Devuelve las N entradas más vistas del último año (365 días) para una sección dada.
   * Si la sección tiene menos de `limit` publicaciones dentro del último año, completa los
   * espacios faltantes con las más vistas del histórico de esa misma sección sin repetir entradas.
   */
  async getTopViewedPostsByCategoryInYear(category: Category, limit = 3): Promise<BlogPost[]> {
    const safeLimit = Math.max(1, limit);
    const yearCutoffDate = new Date();
    yearCutoffDate.setFullYear(yearCutoffDate.getFullYear() - 1);
    const yearStartIso = yearCutoffDate.toISOString();

    if (this.supabase.client) {
      try {
        const collected: BlogPost[] = [];
        const seen = new Set<string>();

        const pushUnique = (rows: SupabasePostRow[] | null | undefined) => {
          for (const row of rows ?? []) {
            if (!seen.has(row.id) && collected.length < safeLimit) {
              seen.add(row.id);
              collected.push(this.mapSupabasePost(row));
            }
          }
        };

        const { data: topYear, error: errYear } = await this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .eq('category_id', category.id)
          .eq('is_published', true)
          .gte('published_at', yearStartIso)
          .order('views_count', { ascending: false })
          .order('published_at', { ascending: false })
          .limit(safeLimit);

        if (!errYear && topYear) {
          this.supabase.reportConnected();
          pushUnique(topYear as unknown as SupabasePostRow[]);
        }

        // Respaldo: si hay menos de `safeLimit` entradas en el último año, completar con las más vistas de la sección
        if (collected.length < safeLimit) {
          const { data: topAll } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('category_id', category.id)
            .eq('is_published', true)
            .order('views_count', { ascending: false })
            .order('published_at', { ascending: false })
            .limit(safeLimit + 3);
          pushUnique(topAll as unknown as SupabasePostRow[]);
        }

        return collected.slice(0, safeLimit);
      } catch (err: any) {
        this.supabase.reportConnectionError(
          err?.message || `Error consultando más vistas del año para ${category.name}`,
        );
      }
    }

    const cutoffMs = yearCutoffDate.getTime();
    const allInCategory = this.filterLocalPosts({ categorySlug: category.slug });
    const inYear = allInCategory
      .filter((p) => new Date(p.published_at).getTime() >= cutoffMs)
      .sort(
        (a, b) =>
          b.views_count - a.views_count ||
          new Date(b.published_at).getTime() - new Date(a.published_at).getTime(),
      );

    const result: BlogPost[] = [...inYear.slice(0, safeLimit)];
    if (result.length < safeLimit) {
      const used = new Set(result.map((p) => p.id));
      const rest = allInCategory
        .filter((p) => !used.has(p.id))
        .sort(
          (a, b) =>
            b.views_count - a.views_count ||
            new Date(b.published_at).getTime() - new Date(a.published_at).getTime(),
        );
      result.push(...rest.slice(0, safeLimit - result.length));
    }
    return result.slice(0, safeLimit);
  }

  /**
   * Determina si una categoría corresponde a la sección Agenda.
   */
  isAgendaCategory(cat?: Partial<Pick<Category, 'slug' | 'name'>> | null): boolean {
    if (!cat) return false;
    const slugNorm = (cat.slug || '').trim().toLowerCase();
    const nameNorm = (cat.name || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return slugNorm === 'agenda' || nameNorm === 'agenda';
  }

  /**
   * Devuelve las últimas (más recientes) noticias destacadas de una categoría (ej. Agenda),
   * combinando entradas marcadas como destacadas (`is_featured = true`) y fijadas en
   * `category.featured_post_ids`, ordenadas de la más reciente a la más antigua.
   * - Si `limit` se omite, devuelve TODAS las destacadas (para mostrarlas en filas de 3 en 3).
   * - Si no hay ninguna destacada y `fallbackCount > 0`, devuelve las más recientes de la categoría.
   */
  async getLatestFeaturedPostsForCategory(
    category: Category,
    options?: { limit?: number; fallbackCount?: number },
  ): Promise<BlogPost[]> {
    const maxLimit = options?.limit ? Math.max(1, options.limit) : null;
    const fallbackCount = options?.fallbackCount ?? 3;
    const pinnedIds = category.featured_post_ids ?? [];
    const pinnedOrderMap = new Map<string, number>(pinnedIds.map((id, idx) => [id, idx]));

    const sortLatestFeatured = (a: BlogPost, b: BlogPost) => {
      const timeDiff = new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
      if (timeDiff !== 0) return timeDiff;
      return (pinnedOrderMap.get(b.id) ?? -1) - (pinnedOrderMap.get(a.id) ?? -1);
    };

    if (this.supabase.client) {
      try {
        const pinnedPromise =
          pinnedIds.length > 0
            ? this.supabase.client
                .from('posts')
                .select(POST_SUMMARY_SELECT)
                .in('id', pinnedIds)
                .eq('is_published', true)
            : Promise.resolve({ data: [], error: null });

        const flaggedFeaturedPromise = this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .eq('category_id', category.id)
          .eq('is_published', true)
          .eq('is_featured', true)
          .order('published_at', { ascending: false })
          .limit(maxLimit ? maxLimit * 3 : 60);

        const [pinnedRes, flaggedRes] = await Promise.all([pinnedPromise, flaggedFeaturedPromise]);

        const featuredMap = new Map<string, BlogPost>();
        for (const row of (pinnedRes.data as unknown as SupabasePostRow[]) || []) {
          featuredMap.set(row.id, this.mapSupabasePost(row));
        }
        for (const row of (flaggedRes.data as unknown as SupabasePostRow[]) || []) {
          if (!featuredMap.has(row.id)) {
            featuredMap.set(row.id, this.mapSupabasePost(row));
          }
        }

        const sortedFeatured = [...featuredMap.values()].sort(sortLatestFeatured);
        const ordered: BlogPost[] = maxLimit
          ? sortedFeatured.slice(0, maxLimit)
          : sortedFeatured;

        // Solo si no existe ninguna noticia destacada, usar respaldo con las más recientes
        if (ordered.length === 0 && fallbackCount > 0) {
          const { data: recentRows } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('category_id', category.id)
            .eq('is_published', true)
            .order('published_at', { ascending: false })
            .limit(fallbackCount);

          for (const row of (recentRows as unknown as SupabasePostRow[]) || []) {
            ordered.push(this.mapSupabasePost(row));
          }
        }

        this.supabase.reportConnected();
        return maxLimit ? ordered.slice(0, maxLimit) : ordered;
      } catch (err: any) {
        this.supabase.reportConnectionError(
          err?.message || `Error consultando destacadas recientes para ${category.name}`,
        );
      }
    }

    // Fallback local
    const allInCategory = this.filterLocalPosts({ categorySlug: category.slug });
    const pinnedSet = new Set(pinnedIds);
    const featured = allInCategory
      .filter((p) => p.is_featured || pinnedSet.has(p.id))
      .sort(sortLatestFeatured);

    if (featured.length > 0) {
      return maxLimit ? featured.slice(0, maxLimit) : featured;
    }

    return fallbackCount > 0 ? allInCategory.slice(0, fallbackCount) : [];
  }

  /**
   * Determina si una categoría forma parte del grupo de Especiales
   * (marcada como especial en /admin, layout 'special', o la categoría 'especiales').
   */
  isSpecialCategory(
    cat?: Partial<Pick<Category, 'slug' | 'name' | 'is_special' | 'home_layout'>> | null,
  ): boolean {
    if (!cat) return false;
    const slugNorm = (cat.slug || '').trim().toLowerCase();
    const nameNorm = (cat.name || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return Boolean(
      cat.is_special ||
        cat.home_layout === 'special' ||
        slugNorm === 'especiales' ||
        nameNorm === 'especiales',
    );
  }

  private getSpecialCategoryIds(categories: Category[]): string[] {
    return categories.filter((c) => this.isSpecialCategory(c)).map((c) => c.id);
  }

  /**
   * Devuelve las N noticias más vistas entre TODAS las categorías marcadas como Especiales
   * (incluyendo Obesidad, Diabetes, Endocrinología, Especiales y cualquier otra marcada en /admin).
   * - Si se especifica `year` (y opcionalmente `month`), filtra dentro de ese período.
   * - Si `withinYear` es true, prioriza los últimos 365 días y completa con histórico si faltan.
   * - Sin filtro temporal, devuelve las más vistas globales de todas las categorías especiales.
   */
  async getTopViewedPostsForSpecialCategories(
    limit = 3,
    options?: { withinYear?: boolean; year?: number; month?: number },
  ): Promise<BlogPost[]> {
    const safeLimit = Math.max(1, limit);
    const cats = await this.getCategories();
    const specialIds = this.getSpecialCategoryIds(cats);
    if (specialIds.length === 0) return [];

    let rangeStartIso: string | null = null;
    let rangeEndIso: string | null = null;

    if (options?.year && Number.isFinite(options.year)) {
      const y = Math.trunc(options.year);
      if (options.month && options.month >= 1 && options.month <= 12) {
        const m = Math.trunc(options.month);
        rangeStartIso = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0)).toISOString();
        rangeEndIso = new Date(Date.UTC(y, m, 1, 0, 0, 0)).toISOString();
      } else {
        rangeStartIso = new Date(Date.UTC(y, 0, 1, 0, 0, 0)).toISOString();
        rangeEndIso = new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0)).toISOString();
      }
    } else if (options?.withinYear) {
      const yearCutoff = new Date();
      yearCutoff.setFullYear(yearCutoff.getFullYear() - 1);
      rangeStartIso = yearCutoff.toISOString();
    }

    if (this.supabase.client) {
      try {
        const collected: BlogPost[] = [];
        const seen = new Set<string>();

        const pushUnique = (rows: SupabasePostRow[] | null | undefined) => {
          for (const row of rows ?? []) {
            if (!seen.has(row.id) && collected.length < safeLimit) {
              seen.add(row.id);
              collected.push(this.mapSupabasePost(row));
            }
          }
        };

        let primaryQuery = this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .in('category_id', specialIds)
          .eq('is_published', true)
          .order('views_count', { ascending: false })
          .order('published_at', { ascending: false })
          .limit(safeLimit);

        if (rangeStartIso) primaryQuery = primaryQuery.gte('published_at', rangeStartIso);
        if (rangeEndIso) primaryQuery = primaryQuery.lt('published_at', rangeEndIso);

        const { data: primaryRows, error: primaryErr } = await primaryQuery;
        if (!primaryErr && primaryRows) {
          this.supabase.reportConnected();
          pushUnique(primaryRows as unknown as SupabasePostRow[]);
        }

        // Si se pidió último año y hubo menos de `safeLimit`, completar con las más vistas históricas de Especiales
        if (options?.withinYear && !options?.year && collected.length < safeLimit) {
          const { data: fallbackRows } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .in('category_id', specialIds)
            .eq('is_published', true)
            .order('views_count', { ascending: false })
            .order('published_at', { ascending: false })
            .limit(safeLimit + 3);
          pushUnique(fallbackRows as unknown as SupabasePostRow[]);
        }

        return collected.slice(0, safeLimit);
      } catch (err: any) {
        this.supabase.reportConnectionError(
          err?.message || 'Error consultando las noticias más vistas de Especiales',
        );
      }
    }

    // Fallback local
    const allSpecial = this.filterLocalPosts({
      categorySlug: 'especiales',
      year: options?.year,
      month: options?.month,
    });

    const sortByViews = (a: BlogPost, b: BlogPost) =>
      b.views_count - a.views_count ||
      new Date(b.published_at).getTime() - new Date(a.published_at).getTime();

    if (rangeStartIso && options?.withinYear && !options?.year) {
      const cutoffMs = new Date(rangeStartIso).getTime();
      const inYear = allSpecial
        .filter((p) => new Date(p.published_at).getTime() >= cutoffMs)
        .sort(sortByViews);
      const out = [...inYear.slice(0, safeLimit)];
      if (out.length < safeLimit) {
        const used = new Set(out.map((p) => p.id));
        const rest = allSpecial.filter((p) => !used.has(p.id)).sort(sortByViews);
        out.push(...rest.slice(0, safeLimit - out.length));
      }
      return out.slice(0, safeLimit);
    }

    return [...allSpecial].sort(sortByViews).slice(0, safeLimit);
  }

  /**
   * Busca una entrada publicada por fragmentos distintivos de su título (insensible a mayúsculas/HTML).
   */
  async findPublishedPostByTitleQuery(fragments: string[]): Promise<BlogPost | null> {
    const cleanFragments = fragments.map((f) => f.trim()).filter(Boolean);
    if (cleanFragments.length === 0) return null;

    if (this.supabase.client) {
      for (const fragment of cleanFragments) {
        try {
          const pattern = `%${fragment.replace(/\s+/g, '%')}%`;
          const { data, error } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('is_published', true)
            .ilike('title', pattern)
            .order('published_at', { ascending: false })
            .limit(1);

          if (!error && data && data.length > 0) {
            this.supabase.reportConnected();
            return this.mapSupabasePost((data as unknown as SupabasePostRow[])[0]);
          }
        } catch {
          // Intentar con el siguiente fragmento
        }
      }
    }

    const norm = (s: string) =>
      stripHtml(s)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    for (const fragment of cleanFragments) {
      const target = norm(fragment);
      const match = this.localPosts.find(
        (p) => p.is_published && norm(p.title).includes(target),
      );
      if (match) return match;
    }

    return null;
  }

  async getPostBySlug(slug: string): Promise<BlogPost | null> {
    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('posts')
          .select(POST_DETAIL_SELECT)
          .eq('slug', slug)
          .eq('is_published', true)
          .maybeSingle();

        if (!error && data) {
          return this.mapSupabasePost(data as unknown as SupabasePostRow);
        }
      } catch {
        // Fallback local
      }
    }

    const found = this.localPosts.find((p) => p.slug === slug);
    if (!found) return null;
    const count = this.localComments.filter((c) => c.post_id === found.id).length;
    return { ...found, comments_count: count };
  }

  /**
   * Obtiene una sola entrada completa (incluye content_html y borradores) para editar en /admin.
   */
  async getPostById(id: string): Promise<BlogPost | null> {
    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('posts')
          .select(POST_DETAIL_SELECT)
          .eq('id', id)
          .maybeSingle();

        if (!error && data) {
          return this.mapSupabasePost(data as unknown as SupabasePostRow);
        }
      } catch {
        // Fallback local
      }
    }

    const found = this.localPosts.find((p) => p.id === id);
    if (!found) return null;
    const count = this.localComments.filter((c) => c.post_id === found.id).length;
    return { ...found, comments_count: count };
  }

  async getRecentPosts(excludeSlug?: string, limit = 3): Promise<BlogPost[]> {
    const all = await this.getPosts({ limit: limit + 2 });
    return all.filter((p) => p.slug !== excludeSlug).slice(0, limit);
  }

  /**
   * Obtiene las entradas más leídas de los últimos 30 días (ordenadas por `views_count DESC`).
   * Si hay menos de `limit` publicaciones dentro de los últimos 30 días, completa los espacios
   * restantes con las más leídas recientes (90 días / histórico) sin repetir entradas.
   */
  async getMostReadPostsLast30Days(limit = 3): Promise<BlogPost[]> {
    const now = Date.now();
    const since30 = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

    if (this.supabase.client) {
      try {
        const collected: BlogPost[] = [];
        const seen = new Set<string>();

        const pushUnique = (rows: SupabasePostRow[] | null | undefined) => {
          for (const row of rows ?? []) {
            if (!seen.has(row.id) && collected.length < limit) {
              seen.add(row.id);
              collected.push(this.mapSupabasePost(row));
            }
          }
        };

        // 1. Top más leídas publicadas en los últimos 30 días
        const { data: top30, error: err30 } = await this.supabase.client
          .from('posts')
          .select(POST_SUMMARY_SELECT)
          .eq('is_published', true)
          .gte('published_at', since30)
          .order('views_count', { ascending: false })
          .order('published_at', { ascending: false })
          .limit(limit);

        if (!err30 && top30) {
          this.supabase.reportConnected();
          pushUnique(top30 as unknown as SupabasePostRow[]);
        }

        // 2. Si hay menos de 3 en los últimos 30 días, completar con las más leídas de los últimos 90 días
        if (collected.length < limit) {
          const since90 = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString();
          const { data: top90 } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('is_published', true)
            .gte('published_at', since90)
            .order('views_count', { ascending: false })
            .order('published_at', { ascending: false })
            .limit(limit + 3);
          pushUnique(top90 as unknown as SupabasePostRow[]);
        }

        // 3. Respaldo final: más leídas del archivo si aún faltan para completar las 3
        if (collected.length < limit) {
          const { data: topAll } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('is_published', true)
            .order('views_count', { ascending: false })
            .order('published_at', { ascending: false })
            .limit(limit + 3);
          pushUnique(topAll as unknown as SupabasePostRow[]);
        }

        if (collected.length > 0) {
          return collected.slice(0, limit);
        }
      } catch (err: any) {
        this.supabase.reportConnectionError(err?.message || 'Error consultando más leídas (30 días)');
      }
    }

    // Fallback local
    const cutoff30 = now - 30 * 24 * 60 * 60 * 1000;
    const published = this.localPosts.filter((p) => p.is_published);
    const in30 = published
      .filter((p) => new Date(p.published_at).getTime() >= cutoff30)
      .sort((a, b) => b.views_count - a.views_count || new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

    const result: BlogPost[] = [...in30.slice(0, limit)];
    if (result.length < limit) {
      const used = new Set(result.map((p) => p.id));
      const rest = published
        .filter((p) => !used.has(p.id))
        .sort((a, b) => b.views_count - a.views_count);
      result.push(...rest.slice(0, limit - result.length));
    }
    return result.slice(0, limit);
  }

  /**
   * Calcula entradas relacionadas usando índice GIN de PostgreSQL sobre `tags`
   * sin descargar toda la tabla de posts.
   */
  async getRelatedPostsByTags(post: BlogPost, limit = 3): Promise<BlogPost[]> {
    const cleanTags = post.tags.map((t) => t.trim().toLowerCase()).filter(Boolean);

    if (this.supabase.client) {
      try {
        const collected: BlogPost[] = [];
        const used = new Set<string>([post.id]);

        if (cleanTags.length > 0) {
          const { data } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('is_published', true)
            .neq('id', post.id)
            .overlaps('tags', cleanTags)
            .order('published_at', { ascending: false })
            .limit(limit * 3);

          const tagSet = new Set(cleanTags);
          const ranked = ((data as unknown as SupabasePostRow[]) || [])
            .map((row) => this.mapSupabasePost(row))
            .sort((a, b) => {
              const scoreA = a.tags.filter((t) => tagSet.has(t.toLowerCase())).length;
              const scoreB = b.tags.filter((t) => tagSet.has(t.toLowerCase())).length;
              return scoreB - scoreA;
            });

          for (const item of ranked) {
            if (collected.length >= limit) break;
            if (!used.has(item.id)) {
              collected.push(item);
              used.add(item.id);
            }
          }
        }

        if (collected.length < limit && post.category?.id) {
          const { data } = await this.supabase.client
            .from('posts')
            .select(POST_SUMMARY_SELECT)
            .eq('is_published', true)
            .eq('category_id', post.category.id)
            .neq('id', post.id)
            .order('published_at', { ascending: false })
            .limit(limit + 2);

          for (const row of (data as unknown as SupabasePostRow[]) || []) {
            if (collected.length >= limit) break;
            if (!used.has(row.id)) {
              collected.push(this.mapSupabasePost(row));
              used.add(row.id);
            }
          }
        }

        return collected;
      } catch {
        // Fallback local
      }
    }

    const all = this.filterLocalPosts();
    const targetTags = new Set(cleanTags);
    return all
      .filter((c) => c.id !== post.id && c.slug !== post.slug)
      .map((candidate) => {
        const sharedTags = candidate.tags.filter((t) => targetTags.has(t.toLowerCase())).length;
        const sameCat =
          post.category.slug && candidate.category.slug === post.category.slug ? 1 : 0;
        return { candidate, score: sharedTags * 10 + sameCat * 3 };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.candidate);
  }

  async getPopularTags(limit = 16): Promise<{ name: string; count: number }[]> {
    if (this.cachedPopularTags) {
      return this.cachedPopularTags.slice(0, limit);
    }

    const map = new Map<string, number>();

    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('posts')
          .select('tags')
          .eq('is_published', true)
          .order('published_at', { ascending: false })
          .limit(180);

        if (!error && data) {
          for (const row of data as { tags?: string[] | null }[]) {
            for (const tag of row.tags || []) {
              const key = tag.trim().toLowerCase();
              if (key) map.set(key, (map.get(key) ?? 0) + 1);
            }
          }
          this.cachedPopularTags = [...map.entries()]
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => b.count - a.count);
          return this.cachedPopularTags.slice(0, limit);
        }
      } catch {
        // Fallback local
      }
    }

    for (const post of this.localPosts) {
      for (const tag of post.tags) {
        const key = tag.trim().toLowerCase();
        if (key) map.set(key, (map.get(key) ?? 0) + 1);
      }
    }
    this.cachedPopularTags = [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    return this.cachedPopularTags.slice(0, limit);
  }

  async incrementViews(post: BlogPost): Promise<number> {
    if (this.supabase.client) {
      try {
        await this.supabase.client.rpc('increment_post_views', {
          target_post_id: post.id,
        });
        return post.views_count + 1;
      } catch {
        // Fallback local
      }
    }
    const target = this.localPosts.find((p) => p.id === post.id);
    if (target) {
      target.views_count += 1;
      this.saveLocalPosts();
      return target.views_count;
    }
    return post.views_count + 1;
  }

  async toggleLike(post: BlogPost): Promise<{ liked: boolean; likesCount: number }> {
    const currentlyLiked = this.isLiked(post.id);
    const delta = currentlyLiked ? -1 : 1;

    const next = new Set(this._likedIds());
    if (currentlyLiked) {
      next.delete(post.id);
    } else {
      next.add(post.id);
    }
    this._likedIds.set(next);
    this.writeIdSet(LIKED_STORAGE_KEY, next);

    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client.rpc('increment_post_likes', {
          target_post_id: post.id,
          delta,
        });
        if (!error && typeof data === 'number') {
          return { liked: !currentlyLiked, likesCount: data };
        }
      } catch {
        // Fallback local
      }
    }

    const target = this.localPosts.find((p) => p.id === post.id);
    const updatedCount = Math.max(0, (target?.likes_count ?? post.likes_count) + delta);
    if (target) {
      target.likes_count = updatedCount;
      this.saveLocalPosts();
    }
    return { liked: !currentlyLiked, likesCount: updatedCount };
  }

  async getComments(postId: string): Promise<PostComment[]> {
    if (this.supabase.client) {
      try {
        const { data, error } = await this.supabase.client
          .from('comments')
          .select('*')
          .eq('post_id', postId)
          .eq('is_approved', true)
          .order('created_at', { ascending: false });
        if (!error && data) {
          return data as PostComment[];
        }
      } catch {
        // Fallback local
      }
    }
    return this.localComments
      .filter((c) => c.post_id === postId && c.is_approved)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  async addComment(
    postId: string,
    authorName: string,
    authorEmail: string,
    content: string,
  ): Promise<PostComment> {
    const cleanName = authorName.trim();
    const cleanEmail = authorEmail.trim();
    const cleanContent = content.trim();

    if (this.supabase.client) {
      const { data, error } = await this.supabase.client
        .from('comments')
        .insert({
          post_id: postId,
          author_name: cleanName,
          author_email: cleanEmail || null,
          content: cleanContent,
          is_approved: true,
        })
        .select()
        .single();

      if (!error && data) {
        return data as PostComment;
      }
    }

    const created: PostComment = {
      id: `cmt-${Date.now()}`,
      post_id: postId,
      author_name: cleanName,
      author_email: cleanEmail || undefined,
      content: cleanContent,
      is_approved: true,
      created_at: new Date().toISOString(),
    };
    this.localComments = [created, ...this.localComments];
    this.saveLocalComments();
    return created;
  }

  async subscribeNewsletter(
    input: string | NewsletterSubscribeInput,
  ): Promise<{ ok: boolean; message: string }> {
    const payload: NewsletterSubscribeInput =
      typeof input === 'string'
        ? { name: 'Suscriptor', email: input, consentAccepted: true, elapsedMs: 5000 }
        : input;

    // 1. Trampa honeypot (bots que rellenan campos ocultos)
    if (payload.honeypot && payload.honeypot.trim().length > 0) {
      return { ok: false, message: 'No se pudo verificar la solicitud. Intenta nuevamente.' };
    }

    // 2. Resguardo de tiempo mínimo de interacción humana
    if (typeof payload.elapsedMs === 'number' && payload.elapsedMs < 1500) {
      return {
        ok: false,
        message: 'Por favor tómate un momento para completar el formulario antes de enviarlo.',
      };
    }

    // 3. Validación de nombre o institución
    const cleanName = payload.name.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2 || cleanName.length > 120) {
      return {
        ok: false,
        message: 'Ingresa tu nombre o institución (entre 2 y 120 caracteres).',
      };
    }
    if (/(https?:\/\/|www\.|<|>|\[url)/i.test(cleanName)) {
      return {
        ok: false,
        message: 'El campo nombre o institución no puede contener enlaces ni etiquetas HTML.',
      };
    }
    if (!/[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]{2,}/.test(cleanName)) {
      return {
        ok: false,
        message: 'Ingresa un nombre o institución real.',
      };
    }

    // 4. Validación estricta de correo electrónico y bloqueo de dominios temporales
    const normalizedEmail = payload.email.trim().toLowerCase();
    const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/;
    if (!normalizedEmail || normalizedEmail.length > 180 || !emailRegex.test(normalizedEmail)) {
      return { ok: false, message: 'Por favor ingresa un correo electrónico válido.' };
    }
    const domain = normalizedEmail.split('@')[1] ?? '';
    if (DISPOSABLE_EMAIL_DOMAINS.has(domain) || domain.includes('..')) {
      return {
        ok: false,
        message:
          'No se permiten correos temporales o desechables. Utiliza tu correo personal o institucional.',
      };
    }

    // 5. Verificación humana (desafío aritmético sencillo)
    if (typeof payload.expectedAnswer === 'number') {
      const parsedAnswer = Number(String(payload.challengeAnswer ?? '').trim());
      if (!Number.isFinite(parsedAnswer) || parsedAnswer !== payload.expectedAnswer) {
        return {
          ok: false,
          message: 'La verificación humana es incorrecta. Resuelve la suma para continuar.',
        };
      }
    }

    // 6. Consentimiento explícito
    if (!payload.consentAccepted) {
      return {
        ok: false,
        message: 'Marca la casilla de autorización para recibir el boletín de Noticiero Médico.',
      };
    }

    // 7. Límite local de intentos (máximo 3 registros cada 5 minutos)
    if (!this.checkSubscriberRateLimit()) {
      return {
        ok: false,
        message: 'Has realizado varios intentos recientes. Espera unos minutos antes de reintentar.',
      };
    }

    if (this.supabase.client) {
      // Camino principal: RPC con validación y antispam en servidor PostgreSQL
      try {
        const { data, error } = await this.supabase.client.rpc('register_newsletter_subscriber', {
          p_name: cleanName,
          p_email: normalizedEmail,
          p_consent: true,
          p_source: 'header_half_strip',
        });

        if (!error && data && typeof data === 'object') {
          const result = data as { ok?: boolean; message?: string };
          if (result.ok) {
            this.recordSubscriberAttempt();
          }
          return {
            ok: Boolean(result.ok),
            message:
              result.message ||
              (result.ok
                ? '¡Gracias por suscribirte a Noticiero Médico!'
                : 'No se pudo completar la suscripción.'),
          };
        }
      } catch {
        // Si la RPC aún no ha sido creada en SQL Editor, continuamos al respaldo directo
      }

      // Respaldo compatible si todavía no se ejecutó la migración SQL de columnas nuevas
      const { error: insertWithNameErr } = await this.supabase.client
        .from('newsletter_subscribers')
        .insert({
          subscriber_name: cleanName,
          email: normalizedEmail,
          consent_accepted: true,
          source: 'header_half_strip',
        });

      if (!insertWithNameErr) {
        this.recordSubscriberAttempt();
        return {
          ok: true,
          message: '¡Suscripción confirmada! Gracias por unirte a Noticiero Médico.',
        };
      }

      if (insertWithNameErr.code === '23505') {
        return {
          ok: true,
          message: 'Este correo ya se encuentra suscrito a Noticiero Médico.',
        };
      }

      // Si las columnas nuevas aún no existen en la tabla (código 42703 / PGRST204), guardar al menos el email
      if (insertWithNameErr.code === '42703' || insertWithNameErr.code === 'PGRST204') {
        const { error: fallbackErr } = await this.supabase.client
          .from('newsletter_subscribers')
          .insert({ email: normalizedEmail });
        if (!fallbackErr) {
          this.recordSubscriberAttempt();
          return {
            ok: true,
            message: '¡Suscripción confirmada! Gracias por unirte a Noticiero Médico.',
          };
        }
        if (fallbackErr.code === '23505') {
          return {
            ok: true,
            message: 'Este correo ya se encuentra suscrito a Noticiero Médico.',
          };
        }
      }

      return {
        ok: false,
        message: 'No se pudo completar la suscripción. Verifica tus datos e intenta nuevamente.',
      };
    }

    this.recordSubscriberAttempt();
    return {
      ok: true,
      message: '¡Suscripción registrada! Recibirás nuestras actualizaciones médicas.',
    };
  }

  private checkSubscriberRateLimit(): boolean {
    try {
      const raw = localStorage.getItem(SUBSCRIBER_RATE_KEY);
      const timestamps: number[] = raw ? JSON.parse(raw) : [];
      const windowStart = Date.now() - 5 * 60 * 1000;
      const recent = timestamps.filter((t) => typeof t === 'number' && t > windowStart);
      return recent.length < 3;
    } catch {
      return true;
    }
  }

  private recordSubscriberAttempt(): void {
    try {
      const raw = localStorage.getItem(SUBSCRIBER_RATE_KEY);
      const timestamps: number[] = raw ? JSON.parse(raw) : [];
      const windowStart = Date.now() - 5 * 60 * 1000;
      const recent = timestamps.filter((t) => typeof t === 'number' && t > windowStart);
      recent.push(Date.now());
      localStorage.setItem(SUBSCRIBER_RATE_KEY, JSON.stringify(recent));
    } catch {
      // Ignorar si localStorage está bloqueado
    }
  }

  async sendContactMessage(
    payload: ContactMessageInput,
  ): Promise<{ ok: boolean; message: string }> {
    if (this.supabase.client) {
      const { error } = await this.supabase.client.from('contact_messages').insert({
        name: payload.name.trim(),
        email: payload.email.trim(),
        subject: payload.subject.trim() || null,
        message: payload.message.trim(),
      });
      if (error) {
        return { ok: false, message: 'Ocurrió un error al enviar tu mensaje. Intenta más tarde.' };
      }
    }
    return {
      ok: true,
      message: 'Gracias por escribirnos. El equipo editorial de Noticiero Médico responderá pronto.',
    };
  }

  async createPost(input: SavePostInput): Promise<{ post?: BlogPost; error?: string }> {
    return this.savePost(input);
  }

  async updatePost(
    postId: string,
    input: SavePostInput,
  ): Promise<{ post?: BlogPost; error?: string }> {
    return this.savePost({ ...input, id: postId });
  }

  async savePost(input: SavePostInput): Promise<{ post?: BlogPost; error?: string }> {
    const slug = (input.slug?.trim() || this.slugify(input.title)).toLowerCase();
    const categories = await this.getCategories();
    const requestedSlug = (input.category_slug ?? '').trim();
    const category = requestedSlug
      ? (categories.find((c) => c.slug === requestedSlug) ?? EMPTY_CATEGORY)
      : EMPTY_CATEGORY;
    const cleanTags = input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean);

    const forceDraft = this.supabase.isHelper();
    const effectivePublished = forceDraft ? false : (input.is_published ?? true);

    if (this.supabase.client) {
      const { data: authorRow } = await this.supabase.client
        .from('authors')
        .select('id')
        .ilike('full_name', input.author_name.trim())
        .maybeSingle();

      const payload = {
        title: input.title.trim(),
        slug,
        subtitle: input.subtitle?.trim() || null,
        excerpt: input.excerpt.trim(),
        content_html: input.content_html.trim(),
        content_markdown: stripHtml(input.content_html),
        cover_image_url: input.cover_image_url.trim() || '/images/posts/og-hero.jpg',
        cover_image_caption: input.cover_image_caption?.trim() || null,
        category_id: category.id || null,
        author_id: authorRow?.id ?? null,
        tags: cleanTags,
        reading_time_minutes: Math.max(1, Number(input.reading_time_minutes) || 3),
        is_featured: Boolean(input.is_featured),
        is_published: effectivePublished,
        title_font_family: input.title_font_family || null,
        body_font_family: input.body_font_family || null,
        title_font_size: input.title_font_size ? Number(input.title_font_size) : null,
        subtitle_font_size: input.subtitle_font_size ? Number(input.subtitle_font_size) : null,
        body_font_size: input.body_font_size ? Number(input.body_font_size) : null,
        seo_title: input.seo_title?.trim() || null,
        seo_description: input.seo_description?.trim() || null,
        seo_keywords: input.seo_keywords?.trim() || null,
        seo_canonical_url: input.seo_canonical_url?.trim() || null,
        seo_og_image_url: input.seo_og_image_url?.trim() || null,
        seo_no_index: Boolean(input.seo_no_index),
      };

      const query = input.id
        ? this.supabase.client
            .from('posts')
            .update({ ...payload, updated_at: new Date().toISOString() })
            .eq('id', input.id)
            .select(POST_DETAIL_SELECT)
            .single()
        : this.supabase.client
            .from('posts')
            .insert({
              ...payload,
              created_by: this.supabase.user()?.id ?? null,
              published_at: new Date().toISOString(),
            })
            .select(POST_DETAIL_SELECT)
            .single();

      const { data, error } = await query;
      if (error) return { error: error.message };
      this.invalidateCaches();
      this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
      return { post: this.mapSupabasePost(data as unknown as SupabasePostRow) };
    }

    const nowIso = new Date().toISOString();
    if (input.id) {
      const idx = this.localPosts.findIndex((p) => p.id === input.id);
      if (idx < 0) return { error: 'No se encontró la entrada a editar.' };
      const prev = this.localPosts[idx];
      const updated: BlogPost = {
        ...prev,
        title: input.title.trim(),
        slug,
        subtitle: input.subtitle?.trim() || undefined,
        excerpt: input.excerpt.trim(),
        content_html: input.content_html.trim(),
        cover_image_url: input.cover_image_url.trim() || '/images/posts/og-hero.jpg',
        cover_image_caption: input.cover_image_caption?.trim() || undefined,
        author: {
          ...prev.author,
          full_name: input.author_name.trim() || 'Noticiero Médico',
          slug: this.slugify(input.author_name || 'noticiero-medico'),
        },
        category,
        tags: cleanTags,
        reading_time_minutes: Math.max(1, Number(input.reading_time_minutes) || 3),
        is_featured: Boolean(input.is_featured),
        is_published: effectivePublished,
        title_font_family: input.title_font_family || undefined,
        body_font_family: input.body_font_family || undefined,
        title_font_size: input.title_font_size ? Number(input.title_font_size) : undefined,
        subtitle_font_size: input.subtitle_font_size ? Number(input.subtitle_font_size) : undefined,
        body_font_size: input.body_font_size ? Number(input.body_font_size) : undefined,
        seo_title: input.seo_title?.trim() || undefined,
        seo_description: input.seo_description?.trim() || undefined,
        seo_keywords: input.seo_keywords?.trim() || undefined,
        seo_canonical_url: input.seo_canonical_url?.trim() || undefined,
        seo_og_image_url: input.seo_og_image_url?.trim() || undefined,
        seo_no_index: Boolean(input.seo_no_index),
        updated_at: nowIso,
      };
      this.localPosts[idx] = updated;
      this.saveLocalPosts();
      this.invalidateCaches();
      this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
      return { post: updated };
    }

    const newPost: BlogPost = {
      id: `post-${Date.now()}`,
      title: input.title.trim(),
      slug,
      subtitle: input.subtitle?.trim() || undefined,
      excerpt: input.excerpt.trim(),
      content_html: input.content_html.trim(),
      cover_image_url: input.cover_image_url.trim() || '/images/posts/og-hero.jpg',
      cover_image_caption: input.cover_image_caption?.trim() || undefined,
      author: {
        id: `auth-${Date.now()}`,
        full_name: input.author_name.trim() || 'Noticiero Médico',
        slug: this.slugify(input.author_name || 'noticiero-medico'),
        avatar_url: '/images/author-noticiero-medico.jpg',
      },
      category,
      tags: cleanTags,
      reading_time_minutes: Math.max(1, Number(input.reading_time_minutes) || 3),
      views_count: 1,
      likes_count: 0,
      comments_count: 0,
      is_featured: Boolean(input.is_featured),
      is_published: effectivePublished,
      title_font_family: input.title_font_family || undefined,
      body_font_family: input.body_font_family || undefined,
      title_font_size: input.title_font_size ? Number(input.title_font_size) : undefined,
      subtitle_font_size: input.subtitle_font_size ? Number(input.subtitle_font_size) : undefined,
      body_font_size: input.body_font_size ? Number(input.body_font_size) : undefined,
      seo_title: input.seo_title?.trim() || undefined,
      seo_description: input.seo_description?.trim() || undefined,
      seo_keywords: input.seo_keywords?.trim() || undefined,
      seo_canonical_url: input.seo_canonical_url?.trim() || undefined,
      seo_og_image_url: input.seo_og_image_url?.trim() || undefined,
      seo_no_index: Boolean(input.seo_no_index),
      published_at: nowIso,
    };

    this.localPosts = [newPost, ...this.localPosts];
    this.saveLocalPosts();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return { post: newPost };
  }

  async deletePost(postId: string): Promise<{ error?: string }> {
    if (this.supabase.client) {
      const { error } = await this.supabase.client.from('posts').delete().eq('id', postId);
      if (error) return { error: error.message };
      this.invalidateCaches();
      this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
      return {};
    }
    this.localPosts = this.localPosts.filter((p) => p.id !== postId);
    this.saveLocalPosts();
    this.invalidateCaches();
    this._catalogRevision.update((v) => v + 1);
    return {};
  }

  /**
   * Ajusta automáticamente la resolución de la imagen y la sube al bucket público 'blog-media'
   * de Supabase Storage; en modo local la convierte a Data URL para vista previa y persistencia.
   */
  async uploadImage(file: File): Promise<{ url?: string; error?: string }> {
    const optimizedFile = await optimizeImageFileForUpload(file);

    if (this.supabase.client) {
      try {
        const ext = optimizedFile.name.split('.').pop() || 'webp';
        const path = `uploads/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await this.supabase.client.storage
          .from('blog-media')
          .upload(path, optimizedFile, {
            upsert: false,
            contentType: optimizedFile.type || undefined,
          });
        if (!error) {
          const { data } = this.supabase.client.storage.from('blog-media').getPublicUrl(path);
          return { url: data.publicUrl };
        }
      } catch {
        // Fallback a DataURL si el bucket aún no tiene permisos o no existe
      }
    }

    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ url: String(reader.result || '') });
      reader.onerror = () => resolve({ error: 'No se pudo leer el archivo de imagen.' });
      reader.readAsDataURL(optimizedFile);
    });
  }

  /* ========================================================================
   * GESTIÓN DE ROLES / PERFILES (SOLO ADMIN)
   * ======================================================================== */

  async getProfiles(): Promise<UserProfile[]> {
    if (this.supabase.client) {
      const { data, error } = await this.supabase.client
        .from('profiles')
        .select('id, email, full_name, avatar_url, role, created_at')
        .order('created_at', { ascending: false });
      if (!error && data) {
        return data as UserProfile[];
      }
    }
    return [
      {
        id: 'demo-admin',
        email: 'admin@noticieromedico.com',
        full_name: 'Administrador (Demo)',
        role: 'admin',
      },
    ];
  }

  async updateUserRole(profileId: string, role: AppRole): Promise<{ error?: string }> {
    if (!this.supabase.client) {
      return { error: 'Conecta Supabase para modificar roles de usuarios reales.' };
    }
    const { error } = await this.supabase.client
      .from('profiles')
      .update({ role })
      .eq('id', profileId);
    return error ? { error: error.message } : {};
  }

  /* ========================================================================
   * ANALÍTICA Y DASHBOARD EDITORIAL
   * ======================================================================== */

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

  async recordPageVisit(path: string, postId?: string): Promise<string | null> {
    if (!this.supabase.client) return null;
    try {
      const visitorId = this.getOrCreateVisitorId();
      const { data, error } = await this.supabase.client.rpc('record_page_visit', {
        p_visitor_id: visitorId,
        p_path: path,
        p_post_id: postId ?? null,
        p_read_seconds: 0,
      });
      if (!error && typeof data === 'string') return data;
    } catch {
      // Silencioso si aún no se ejecutó la sección 10 de schema.sql
    }
    return null;
  }

  async updateVisitReadDuration(visitId: string, readSeconds: number): Promise<void> {
    if (!this.supabase.client || !visitId || readSeconds < 2) return;
    try {
      await this.supabase.client.rpc('update_visit_read_duration', {
        p_visit_id: visitId,
        p_read_seconds: Math.round(readSeconds),
      });
    } catch {
      // Silencioso
    }
  }

  /**
   * Suscribe el dashboard de administrador a cambios en tiempo real vía Supabase Realtime
   * (visitas, posts, comentarios y suscriptores) con debounce de 1.5 s para evitar ráfagas.
   */
  subscribeToDashboardRealtime(
    onChange: () => void,
    onStatusChange?: (connected: boolean) => void,
  ): () => void {
    const client = this.supabase.client;
    if (!client) {
      onStatusChange?.(false);
      return () => {};
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        onChange();
      }, 1500);
    };

    const channel = client
      .channel(`admin-dashboard-live-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'page_visits' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'posts' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'comments' },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'newsletter_subscribers' },
        scheduleRefresh,
      )
      .subscribe((status) => {
        onStatusChange?.(status === 'SUBSCRIBED');
      });

    return () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      onStatusChange?.(false);
      void client.removeChannel(channel);
    };
  }

  async getAdminDashboardMetrics(): Promise<AdminDashboardMetrics> {
    if (this.supabase.client) {
      // 1. Camino rápido: RPC agregado en PostgreSQL (~15ms)
      try {
        const { data, error } = await this.supabase.client.rpc('get_admin_dashboard_metrics');
        if (!error && data) {
          const raw = data as Partial<AdminDashboardMetrics>;
          const totalViews = Number(raw.total_views) || 0;
          const trackedVisitors = Number(raw.unique_visitors) || 0;
          const trackedReaders = Number(raw.unique_readers) || 0;
          const totalTrackedVisits = Number(raw.total_tracked_visits) || 0;
          const isEstimated = trackedVisitors === 0 && totalTrackedVisits === 0 && totalViews > 0;
          return {
            total_posts: Number(raw.total_posts) || 0,
            published_posts: Number(raw.published_posts) || 0,
            draft_posts: Number(raw.draft_posts) || 0,
            posts_last_30_days: Number(raw.posts_last_30_days) || 0,
            total_views: totalViews,
            total_likes: Number(raw.total_likes) || 0,
            avg_reading_minutes: Number(raw.avg_reading_minutes) || 0,
            avg_real_read_seconds: Number(raw.avg_real_read_seconds) || 0,
            total_comments: Number(raw.total_comments) || 0,
            total_categories: Number(raw.total_categories) || 0,
            total_contacts: Number(raw.total_contacts) || 0,
            unique_visitors: isEstimated ? Math.round(totalViews * 0.72) : trackedVisitors,
            unique_readers: isEstimated ? Math.round(totalViews * 0.58) : trackedReaders,
            active_visitors_now: Number(raw.active_visitors_now) || 0,
            active_readers_now: Number(raw.active_readers_now) || 0,
            visits_today: Number(raw.visits_today) || 0,
            unique_visitors_today: Number(raw.unique_visitors_today) || 0,
            unique_visitors_30d: Number(raw.unique_visitors_30d) || 0,
            total_tracked_visits: totalTrackedVisits,
            is_estimated_traffic: isEstimated,
            top_posts: Array.isArray(raw.top_posts) ? raw.top_posts : [],
            recent_drafts: Array.isArray(raw.recent_drafts) ? raw.recent_drafts : [],
            category_breakdown: Array.isArray(raw.category_breakdown) ? raw.category_breakdown : [],
          };
        }
      } catch {
        // Fallback si aún no se ejecutó la sección 10 en SQL Editor
      }

      // 2. Fallback ligero con columnas numéricas mínimas sobre las tablas existentes
      try {
        const [
          cats,
          statsRes,
          topRes,
          draftsRes,
          commentsRes,
          contactsRes,
          subsRes,
        ] = await Promise.all([
          this.getCategories(),
          this.supabase.client
            .from('posts')
            .select('views_count, likes_count, reading_time_minutes, is_published, published_at, category_id')
            .limit(3000),
          this.supabase.client
            .from('posts')
            .select('id, title, slug, views_count, likes_count, reading_time_minutes, category:categories(name)')
            .eq('is_published', true)
            .order('views_count', { ascending: false })
            .limit(5),
          this.supabase.client
            .from('posts')
            .select('id, title, slug, updated_at, published_at, category:categories(name)')
            .eq('is_published', false)
            .order('updated_at', { ascending: false })
            .limit(6),
          this.supabase.client.from('comments').select('id', { count: 'exact', head: true }),
          this.supabase.client.from('contacts').select('id', { count: 'exact', head: true }),
          this.supabase.client
            .from('newsletter_subscribers')
            .select('id', { count: 'exact', head: true }),
        ]);

        const rows = (statsRes.data ?? []) as {
          views_count?: number;
          likes_count?: number;
          reading_time_minutes?: number;
          is_published?: boolean;
          published_at?: string;
          category_id?: string | null;
        }[];

        const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        let published = 0;
        let drafts = 0;
        let posts30d = 0;
        let totalViews = 0;
        let totalLikes = 0;
        let readingSum = 0;
        const catCounts = new Map<string, number>();

        for (const r of rows) {
          if (r.is_published) {
            published++;
            if (r.published_at && new Date(r.published_at).getTime() >= cutoff) posts30d++;
          } else {
            drafts++;
          }
          totalViews += Number(r.views_count) || 0;
          totalLikes += Number(r.likes_count) || 0;
          readingSum += Number(r.reading_time_minutes) || 3;
          if (r.category_id) {
            catCounts.set(r.category_id, (catCounts.get(r.category_id) ?? 0) + 1);
          }
        }

        const catMap = new Map(cats.map((c) => [c.id, c]));
        const breakdown = [...catCounts.entries()]
          .map(([catId, count]) => {
            const c = catMap.get(catId);
            return c ? { name: c.name, slug: c.slug, post_count: count } : null;
          })
          .filter((x): x is { name: string; slug: string; post_count: number } => Boolean(x))
          .sort((a, b) => b.post_count - a.post_count)
          .slice(0, 6);

        return {
          total_posts: rows.length,
          published_posts: published,
          draft_posts: drafts,
          posts_last_30_days: posts30d,
          total_views: totalViews,
          total_likes: totalLikes,
          avg_reading_minutes: rows.length > 0 ? Number((readingSum / rows.length).toFixed(1)) : 0,
          avg_real_read_seconds: 0,
          total_comments: commentsRes.count ?? 0,
          total_categories: cats.length,
          total_contacts: (contactsRes.count ?? 0) + (subsRes.count ?? 0),
          unique_visitors: Math.round(totalViews * 0.72),
          unique_readers: Math.round(totalViews * 0.58),
          active_visitors_now: 0,
          active_readers_now: 0,
          visits_today: 0,
          unique_visitors_today: 0,
          unique_visitors_30d: 0,
          total_tracked_visits: 0,
          is_estimated_traffic: true,
          top_posts: ((topRes.data ?? []) as any[]).map((p) => ({
            id: p.id,
            title: p.title,
            slug: p.slug,
            views_count: Number(p.views_count) || 0,
            likes_count: Number(p.likes_count) || 0,
            reading_time_minutes: Number(p.reading_time_minutes) || 3,
            category_name: p.category?.name || 'General',
          })),
          recent_drafts: ((draftsRes.data ?? []) as any[]).map((d) => ({
            id: d.id,
            title: d.title,
            slug: d.slug,
            updated_at: d.updated_at,
            published_at: d.published_at,
            category_name: d.category?.name || 'General',
          })),
          category_breakdown: breakdown,
        };
      } catch {
        // Fallback local
      }
    }

    // 3. Modo demostración local
    const all = this.localPosts;
    const published = all.filter((p) => p.is_published);
    const drafts = all.filter((p) => !p.is_published);
    const totalViews = all.reduce((acc, p) => acc + (p.views_count || 0), 0);
    const totalLikes = all.reduce((acc, p) => acc + (p.likes_count || 0), 0);
    const avgRead =
      all.length > 0
        ? Number((all.reduce((acc, p) => acc + (p.reading_time_minutes || 3), 0) / all.length).toFixed(1))
        : 0;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;

    const catCounts = new Map<string, { name: string; slug: string; post_count: number }>();
    for (const p of all) {
      const existing = catCounts.get(p.category.slug);
      if (existing) existing.post_count += 1;
      else catCounts.set(p.category.slug, { name: p.category.name, slug: p.category.slug, post_count: 1 });
    }

    return {
      total_posts: all.length,
      published_posts: published.length,
      draft_posts: drafts.length,
      posts_last_30_days: published.filter((p) => new Date(p.published_at).getTime() >= cutoff).length,
      total_views: totalViews,
      total_likes: totalLikes,
      avg_reading_minutes: avgRead,
      avg_real_read_seconds: 0,
      total_comments: this.localComments.length,
      total_categories: this.localCategories.length,
      total_contacts: 0,
      unique_visitors: Math.round(totalViews * 0.72),
      unique_readers: Math.round(totalViews * 0.58),
      active_visitors_now: 0,
      active_readers_now: 0,
      visits_today: 0,
      unique_visitors_today: 0,
      unique_visitors_30d: 0,
      total_tracked_visits: 0,
      is_estimated_traffic: true,
      top_posts: [...published]
        .sort((a, b) => b.views_count - a.views_count)
        .slice(0, 5)
        .map((p) => ({
          id: p.id,
          title: p.title,
          slug: p.slug,
          views_count: p.views_count,
          likes_count: p.likes_count,
          reading_time_minutes: p.reading_time_minutes,
          category_name: p.category.name,
        })),
      recent_drafts: drafts.slice(0, 6).map((d) => ({
        id: d.id,
        title: d.title,
        slug: d.slug,
        updated_at: d.updated_at,
        published_at: d.published_at,
        category_name: d.category.name,
      })),
      category_breakdown: [...catCounts.values()]
        .sort((a, b) => b.post_count - a.post_count)
        .slice(0, 6),
    };
  }

  /**
   * Obtiene los datos detallados y agregados del dashboard para un rango de fechas
   * [startIso, endIso] (día, semana, mes o año hasta 1 año hacia atrás) listo para CSV/Excel.
   */
  async getDashboardPeriodExportData(
    startIso: string,
    endIso: string,
  ): Promise<DashboardPeriodExportData> {
    const rows: ExportPostRow[] = [];
    let uniqueVisitors = 0;
    let uniqueReaders = 0;
    let avgRealReadSeconds = 0;
    let isEstimatedTraffic = true;

    if (this.supabase.client) {
      try {
        const exportSelect = `
          id, title, slug, is_published, published_at, views_count, likes_count, reading_time_minutes,
          author:authors(full_name),
          category:categories(name, slug),
          comments(count)
        `;

        const pageSize = 1000;
        for (let page = 0; page < 5; page++) {
          const { data, error } = await this.supabase.client
            .from('posts')
            .select(exportSelect)
            .gte('published_at', startIso)
            .lt('published_at', endIso)
            .order('published_at', { ascending: false })
            .range(page * pageSize, page * pageSize + pageSize - 1);

          if (error || !data) break;
          for (const raw of data as any[]) {
            rows.push(this.mapRawExportPost(raw));
          }
          if (data.length < pageSize) break;
        }

        // Leer visitas reales del período mediante RPC exacta (sin límite de 1000 filas)
        let loadedViaRpc = false;
        try {
          const { data: periodStats, error: rpcErr } = await this.supabase.client.rpc(
            'get_period_analytics',
            {
              p_start: startIso,
              p_end: endIso,
            },
          );
          if (!rpcErr && periodStats) {
            const raw = periodStats as {
              total_visits?: number;
              unique_visitors?: number;
              unique_readers?: number;
              avg_real_read_seconds?: number;
            };
            const tv = Number(raw.total_visits) || 0;
            const uv = Number(raw.unique_visitors) || 0;
            if (tv > 0 || uv > 0) {
              uniqueVisitors = uv;
              uniqueReaders = Number(raw.unique_readers) || 0;
              avgRealReadSeconds = Number(raw.avg_real_read_seconds) || 0;
              isEstimatedTraffic = false;
              loadedViaRpc = true;
            }
          }
        } catch {
          // Fallback a lectura directa de page_visits
        }

        if (!loadedViaRpc) {
          try {
            const { data: visitsData, error: visitsErr } = await this.supabase.client
              .from('page_visits')
              .select('visitor_id, post_id, read_duration_seconds')
              .gte('created_at', startIso)
              .lt('created_at', endIso)
              .limit(10000);

            if (!visitsErr && visitsData && visitsData.length > 0) {
              const visitorSet = new Set<string>();
              const readerSet = new Set<string>();
              let readSum = 0;
              let readCount = 0;
              for (const v of visitsData as {
                visitor_id?: string | null;
                post_id?: string | null;
                read_duration_seconds?: number | null;
              }[]) {
                if (v.visitor_id) {
                  visitorSet.add(v.visitor_id);
                  if (v.post_id) readerSet.add(v.visitor_id);
                }
                if (
                  v.post_id &&
                  typeof v.read_duration_seconds === 'number' &&
                  v.read_duration_seconds >= 5
                ) {
                  readSum += v.read_duration_seconds;
                  readCount++;
                }
              }
              if (visitorSet.size > 0) {
                uniqueVisitors = visitorSet.size;
                uniqueReaders = readerSet.size;
                avgRealReadSeconds = readCount > 0 ? Math.round(readSum / readCount) : 0;
                isEstimatedTraffic = false;
              }
            }
          } catch {
            // Si page_visits aún no existe, se mantienen las estimaciones
          }
        }
      } catch {
        // Fallback local abajo
      }
    }

    if (!this.supabase.client) {
      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      for (const p of this.localPosts) {
        const ts = new Date(p.published_at).getTime();
        if (ts >= startMs && ts < endMs) {
          rows.push({
            id: p.id,
            title: stripHtml(p.title),
            slug: p.slug,
            category_name: p.category.name,
            category_slug: p.category.slug,
            author_name: p.author.full_name,
            is_published: p.is_published,
            published_at: p.published_at,
            views_count: Number(p.views_count) || 0,
            likes_count: Number(p.likes_count) || 0,
            comments_count: this.localComments.filter((c) => c.post_id === p.id).length,
            reading_time_minutes: Number(p.reading_time_minutes) || 3,
          });
        }
      }
      rows.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
    }

    const published = rows.filter((r) => r.is_published);
    const drafts = rows.filter((r) => !r.is_published);
    const totalViews = rows.reduce((s, r) => s + r.views_count, 0);
    const totalLikes = rows.reduce((s, r) => s + r.likes_count, 0);
    const totalComments = rows.reduce((s, r) => s + r.comments_count, 0);
    const avgRead =
      rows.length > 0
        ? Number((rows.reduce((s, r) => s + r.reading_time_minutes, 0) / rows.length).toFixed(2))
        : 0;

    if (isEstimatedTraffic) {
      uniqueVisitors = Math.round(totalViews * 0.72);
      uniqueReaders = Math.round(totalViews * 0.58);
    }

    const sectionMap = new Map<
      string,
      {
        section_name: string;
        posts_count: number;
        total_views: number;
        total_likes: number;
        total_comments: number;
        read_sum: number;
      }
    >();

    for (const r of rows) {
      const key = r.category_name || 'General';
      const cur = sectionMap.get(key);
      if (cur) {
        cur.posts_count += 1;
        cur.total_views += r.views_count;
        cur.total_likes += r.likes_count;
        cur.total_comments += r.comments_count;
        cur.read_sum += r.reading_time_minutes;
      } else {
        sectionMap.set(key, {
          section_name: key,
          posts_count: 1,
          total_views: r.views_count,
          total_likes: r.likes_count,
          total_comments: r.comments_count,
          read_sum: r.reading_time_minutes,
        });
      }
    }

    const sectionSummary = [...sectionMap.values()]
      .map((s) => ({
        section_name: s.section_name,
        posts_count: s.posts_count,
        total_views: s.total_views,
        avg_views: s.posts_count > 0 ? Math.round(s.total_views / s.posts_count) : 0,
        total_likes: s.total_likes,
        total_comments: s.total_comments,
        avg_reading_minutes: s.posts_count > 0 ? Number((s.read_sum / s.posts_count).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.total_views - a.total_views);

    return {
      startIso,
      endIso,
      posts: rows,
      total_posts: rows.length,
      published_posts: published.length,
      draft_posts: drafts.length,
      total_views: totalViews,
      total_likes: totalLikes,
      total_comments: totalComments,
      avg_reading_minutes: avgRead,
      unique_visitors: uniqueVisitors,
      unique_readers: uniqueReaders,
      avg_real_read_seconds: avgRealReadSeconds,
      is_estimated_traffic: isEstimatedTraffic,
      section_summary: sectionSummary,
    };
  }

  /**
   * Obtiene el Top 10 de noticias más vistas del último año y el Top 3 de noticias
   * más vistas de cada sección del portal para exportación en CSV / Excel.
   */
  async getTopRankingsExportData(): Promise<TopRankingsExportData> {
    const now = new Date();
    const yearStart = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    const yearStartIso = yearStart.toISOString();
    const yearEndIso = now.toISOString();

    const categories = await this.getCategories();
    const allPublished: ExportPostRow[] = [];

    if (this.supabase.client) {
      try {
        const exportSelect = `
          id, title, slug, is_published, published_at, views_count, likes_count, reading_time_minutes,
          author:authors(full_name),
          category:categories(name, slug),
          comments(count)
        `;
        const pageSize = 1000;
        for (let page = 0; page < 5; page++) {
          const { data, error } = await this.supabase.client
            .from('posts')
            .select(exportSelect)
            .eq('is_published', true)
            .order('views_count', { ascending: false })
            .range(page * pageSize, page * pageSize + pageSize - 1);

          if (error || !data) break;
          for (const raw of data as any[]) {
            allPublished.push(this.mapRawExportPost(raw));
          }
          if (data.length < pageSize) break;
        }
      } catch {
        // Fallback local abajo
      }
    }

    if (allPublished.length === 0 && !this.supabase.client) {
      for (const p of this.localPosts.filter((x) => x.is_published)) {
        allPublished.push({
          id: p.id,
          title: stripHtml(p.title),
          slug: p.slug,
          category_name: p.category.name,
          category_slug: p.category.slug,
          author_name: p.author.full_name,
          is_published: p.is_published,
          published_at: p.published_at,
          views_count: Number(p.views_count) || 0,
          likes_count: Number(p.likes_count) || 0,
          comments_count: this.localComments.filter((c) => c.post_id === p.id).length,
          reading_time_minutes: Number(p.reading_time_minutes) || 3,
        });
      }
    }

    const yearStartMs = yearStart.getTime();
    const withinYear = allPublished
      .filter((p) => new Date(p.published_at).getTime() >= yearStartMs)
      .sort((a, b) => b.views_count - a.views_count);

    const top10Year = (withinYear.length > 0 ? withinYear : [...allPublished].sort((a, b) => b.views_count - a.views_count)).slice(0, 10);

    // Agrupar por sección y tomar las 3 más vistas de cada sección
    const bySlug = new Map<string, { section_name: string; section_slug: string; posts: ExportPostRow[] }>();
    for (const p of allPublished) {
      const slug = p.category_slug || 'sin-seccion';
      const entry = bySlug.get(slug);
      if (entry) {
        entry.posts.push(p);
      } else {
        bySlug.set(slug, {
          section_name: p.category_name || 'Sin sección',
          section_slug: slug,
          posts: [p],
        });
      }
    }

    const catOrder = new Map(categories.map((c, idx) => [c.slug, idx]));
    const top3BySection = [...bySlug.values()]
      .sort((a, b) => (catOrder.get(a.section_slug) ?? 999) - (catOrder.get(b.section_slug) ?? 999))
      .map((group) => ({
        section_name: group.section_name,
        section_slug: group.section_slug,
        posts: [...group.posts]
          .sort((a, b) => b.views_count - a.views_count)
          .slice(0, 3),
      }));

    return {
      yearStartIso,
      yearEndIso,
      top10Year,
      top3BySection,
    };
  }

  private mapRawExportPost(raw: any): ExportPostRow {
    return {
      id: raw.id,
      title: stripHtml(raw.title || ''),
      slug: raw.slug || '',
      category_name: raw.category?.name || 'Sin sección',
      category_slug: raw.category?.slug || 'sin-seccion',
      author_name: raw.author?.full_name || 'Noticiero Médico',
      is_published: Boolean(raw.is_published),
      published_at: raw.published_at || '',
      views_count: Number(raw.views_count) || 0,
      likes_count: Number(raw.likes_count) || 0,
      comments_count: Number(raw.comments?.[0]?.count) || 0,
      reading_time_minutes: Number(raw.reading_time_minutes) || 3,
    };
  }

  slugify(text: string): string {
    return text
      .replace(/<[^>]+>/g, ' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }

  private normalizeCategory(raw: Partial<Category>): Category {
    return {
      id: raw.id || `cat-${Date.now()}`,
      name: raw.name || 'Sin categoría',
      slug: raw.slug || 'sin-categoria',
      description: raw.description,
      section_subtitle: raw.section_subtitle,
      display_order: raw.display_order ?? 99,
      is_primary_nav: raw.is_primary_nav ?? true,
      is_special: raw.is_special ?? false,
      show_on_home: raw.show_on_home ?? true,
      home_layout: raw.home_layout ?? 'grid-3',
      home_posts_limit: raw.home_posts_limit ?? 3,
      featured_post_ids: Array.isArray(raw.featured_post_ids) ? raw.featured_post_ids : [],
      wix_id: raw.wix_id,
      seo_title: raw.seo_title,
      seo_description: raw.seo_description,
    };
  }

  private filterLocalPosts(filter?: BlogFilter): BlogPost[] {
    let list = [...this.localPosts]
      .filter((p) => p.is_published)
      .map((p) => ({
        ...p,
        comments_count: this.localComments.filter((c) => c.post_id === p.id).length,
      }))
      .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

    if (filter?.status === 'published') {
      list = list.filter((p) => p.is_published);
    } else if (filter?.status === 'draft') {
      list = list.filter((p) => !p.is_published);
    }
    if (filter?.categorySlug) {
      if (filter.categorySlug === 'especiales') {
        list = list.filter((p) => this.isSpecialCategory(p.category));
      } else {
        list = list.filter((p) => p.category.slug === filter.categorySlug);
      }
    }

    if (filter?.tag) {
      const targetTag = filter.tag.toLowerCase();
      list = list.filter((p) =>
        p.tags.some((t) => t.toLowerCase() === targetTag || this.slugify(t) === targetTag),
      );
    }

    if (filter?.query?.trim()) {
      const q = filter.query.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.author.full_name.toLowerCase().includes(q) ||
          p.category.name.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }

    if (filter?.year && Number.isFinite(filter.year)) {
      const y = Math.trunc(filter.year);
      list = list.filter((p) => {
        const dt = new Date(p.published_at);
        if (Number.isNaN(dt.getTime())) return false;
        if (dt.getUTCFullYear() !== y) return false;
        if (filter.month && filter.month >= 1 && filter.month <= 12) {
          return dt.getUTCMonth() + 1 === Math.trunc(filter.month);
        }
        return true;
      });
    }

    if (filter?.offset) {
      list = list.slice(filter.offset);
    }
    if (filter?.limit) {
      list = list.slice(0, filter.limit);
    }
    return list;
  }

  private mapSupabasePost(row: SupabasePostRow): BlogPost {
    return {
      id: row.id,
      wix_id: row.wix_id ?? undefined,
      title: row.title,
      slug: row.slug,
      subtitle: row.subtitle ?? undefined,
      excerpt: row.excerpt,
      content_html: row.content_html ?? '',
      content_markdown: row.content_markdown ?? undefined,
      cover_image_url: row.cover_image_url || '/images/posts/og-hero.jpg',
      cover_image_caption: row.cover_image_caption ?? undefined,
      created_by: row.created_by ?? undefined,
      author: row.author ?? SEED_AUTHORS['redaccion'],
      category: row.category ? this.normalizeCategory(row.category) : EMPTY_CATEGORY,
      tags: row.tags ?? [],
      reading_time_minutes: row.reading_time_minutes ?? 3,
      views_count: row.views_count ?? 0,
      likes_count: row.likes_count ?? 0,
      comments_count: row.comments?.[0]?.count ?? 0,
      is_featured: Boolean(row.is_featured),
      is_published: row.is_published,
      title_font_family: row.title_font_family ?? undefined,
      body_font_family: row.body_font_family ?? undefined,
      title_font_size: row.title_font_size ?? undefined,
      subtitle_font_size: row.subtitle_font_size ?? undefined,
      body_font_size: row.body_font_size ?? undefined,
      seo_title: row.seo_title ?? undefined,
      seo_description: row.seo_description ?? undefined,
      seo_keywords: row.seo_keywords ?? undefined,
      seo_canonical_url: row.seo_canonical_url ?? undefined,
      seo_og_image_url: row.seo_og_image_url ?? undefined,
      seo_no_index: Boolean(row.seo_no_index),
      published_at: row.published_at,
      updated_at: row.updated_at ?? undefined,
    };
  }

  private readIdSet(key: string): Set<string> {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return new Set();
      return new Set(JSON.parse(raw) as string[]);
    } catch {
      return new Set();
    }
  }

  private writeIdSet(key: string, set: Set<string>): void {
    try {
      localStorage.setItem(key, JSON.stringify([...set]));
    } catch {
      // Ignore storage quota errors
    }
  }

  private normalizeSiteSettings(raw?: Partial<SiteVisualSettings>): SiteVisualSettings {
    const merged: SiteVisualSettings = { ...DEFAULT_SITE_SETTINGS, ...(raw ?? {}) };
    const cols = raw?.monthly_intro_columns === 2 ? 2 : 3;
    const rawField = raw?.monthly_intro_body as unknown;
    const rawBody = Array.isArray(rawField)
      ? (rawField as string[])
      : rawField &&
          typeof rawField === 'object' &&
          Array.isArray((rawField as { columns?: unknown }).columns)
        ? ((rawField as { columns: string[] }).columns)
        : [];
    const body =
      rawBody.length >= 3
        ? rawBody.slice(0, 3)
        : [
            rawBody[0] ?? DEFAULT_SITE_SETTINGS.monthly_intro_body[0],
            rawBody[1] ?? DEFAULT_SITE_SETTINGS.monthly_intro_body[1],
            rawBody[2] ?? DEFAULT_SITE_SETTINGS.monthly_intro_body[2],
          ];
    return {
      ...merged,
      monthly_intro_columns: cols,
      monthly_intro_body: body,
    };
  }

  private loadLocalSettings(): SiteVisualSettings {
    try {
      const raw = localStorage.getItem(LOCAL_SETTINGS_KEY);
      if (raw) {
        return this.normalizeSiteSettings(JSON.parse(raw) as Partial<SiteVisualSettings>);
      }
    } catch {
      // ignore
    }
    return this.normalizeSiteSettings();
  }

  private saveLocalSettings(settings: SiteVisualSettings): void {
    try {
      localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }

  private loadLocalCategories(): Category[] {
    try {
      const raw = localStorage.getItem(LOCAL_CATEGORIES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Category>[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((c) => this.normalizeCategory(c));
        }
      }
    } catch {
      // ignore
    }
    return SEED_CATEGORIES.map((c) => ({ ...c, featured_post_ids: [...c.featured_post_ids] }));
  }

  private saveLocalCategories(): void {
    try {
      localStorage.setItem(LOCAL_CATEGORIES_KEY, JSON.stringify(this.localCategories));
    } catch {
      // ignore
    }
  }

  private loadLocalPosts(): BlogPost[] {
    try {
      const raw = localStorage.getItem(LOCAL_POSTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BlogPost[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return SEED_POSTS.map((p) => ({ ...p }));
  }

  private saveLocalPosts(): void {
    try {
      localStorage.setItem(LOCAL_POSTS_KEY, JSON.stringify(this.localPosts));
    } catch {
      // ignore
    }
  }

  private loadLocalComments(): PostComment[] {
    try {
      const raw = localStorage.getItem(LOCAL_COMMENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PostComment[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return SEED_COMMENTS.map((c) => ({ ...c }));
  }

  private saveLocalComments(): void {
    try {
      localStorage.setItem(LOCAL_COMMENTS_KEY, JSON.stringify(this.localComments));
    } catch {
      // ignore
    }
  }
}
