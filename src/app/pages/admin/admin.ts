import { DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { RichTextEditorComponent } from '../../components/rich-text-editor/rich-text-editor';
import {
  AdminDashboardMetrics,
  AppRole,
  BlogPost,
  Category,
  DEFAULT_SITE_SETTINGS,
  FONT_OPTIONS,
  HomeSectionLayout,
  PostPublishFilter,
  SiteVisualSettings,
  UserProfile,
} from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
import { SentenceCasePipe } from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe, stripHtml } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
import {
  DocumentImportService,
  ParsedDocumentResult,
} from '../../services/document-import.service';
import {
  SuggestedImage,
  SuggestedImageService,
} from '../../services/suggested-image.service';
import { SeoService } from '../../services/seo.service';
import { SupabaseService } from '../../services/supabase.service';
import { formatArticleContentHtml } from '../../utils/article-format.util';
import {
  SpreadsheetSheet,
  downloadCsvSheets,
  downloadXlsxSheets,
} from '../../utils/export-spreadsheet.util';

type AdminTab = 'dashboard' | 'posts' | 'categories' | 'intro' | 'visual' | 'team';
type ExportGranularity = 'day' | 'week' | 'month' | 'year';
type ExportYearMode = 'rolling' | 'calendar';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [
    DecimalPipe,
    FormsModule,
    RouterLink,
    EsDatePipe,
    StripHtmlPipe,
    SentenceCasePipe,
    RichTextEditorComponent,
  ],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
export class AdminComponent implements OnInit, OnDestroy {
  protected readonly supabase = inject(SupabaseService);
  private readonly blogService = inject(BlogService);
  private readonly docImportService = inject(DocumentImportService);
  private readonly suggestedImageService = inject(SuggestedImageService);
  private readonly seo = inject(SeoService);
  private readonly route = inject(ActivatedRoute);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly fontOptions = FONT_OPTIONS;
  protected readonly layoutOptions: { value: HomeSectionLayout; label: string }[] = [
    { value: 'featured', label: 'Portada destacada grande (1 principal)' },
    { value: 'grid-3', label: 'Cuadrícula 3 columnas (Texto sobre imagen)' },
    { value: 'grid-2', label: 'Cuadrícula 2 columnas (Texto sobre imagen)' },
    { value: 'special', label: 'Banda especial resaltada (3 tarjetas)' },
    { value: 'editorial', label: 'Tarjetas editoriales con extracto (2 columnas)' },
  ];

  protected readonly activeTab = signal<AdminTab>('dashboard');
  protected readonly dashboard = signal<AdminDashboardMetrics | null>(null);
  protected readonly loadingDashboard = signal(false);
  protected readonly refreshingDashboardLive = signal(false);
  protected readonly realtimeConnected = signal(false);
  protected readonly lastMetricsSyncAt = signal('');
  private unsubscribeDashboardRealtime: (() => void) | null = null;
  private livePollTimer: ReturnType<typeof setInterval> | null = null;
  protected readonly categories = signal<Category[]>([]);
  protected readonly posts = signal<BlogPost[]>([]);
  protected readonly totalPosts = signal(0);
  protected readonly loadingPosts = signal(false);
  protected readonly loadingMorePosts = signal(false);
  protected readonly loadingPostDetail = signal(false);
  protected readonly popularTags = signal<{ name: string; count: number }[]>([]);
  protected readonly profiles = signal<UserProfile[]>([]);
  protected readonly categoryPostsCache = signal<Record<string, BlogPost[]>>({});
  protected readonly loadingCategoryPosts = signal(false);
  private searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly maxCategoryCount = computed(() => {
    const list = this.dashboard()?.category_breakdown ?? [];
    return Math.max(1, ...list.map((c) => c.post_count));
  });

  // =========================================================================
  // EXPORTACIÓN DE DATOS DEL DASHBOARD Y RANKINGS (CSV / EXCEL .XLSX)
  // =========================================================================
  protected readonly exportMaxDate = this.formatIsoDateLocal(new Date());
  protected readonly exportMinDate = this.formatIsoDateLocal(this.getOneYearAgoDate());
  protected readonly exportGranularity = signal<ExportGranularity>('month');
  protected readonly exportSelectedDay = signal<string>(this.exportMaxDate);
  protected readonly exportSelectedWeekOffset = signal<number>(0);
  protected readonly exportSelectedMonthOffset = signal<number>(0);
  protected readonly exportYearMode = signal<ExportYearMode>('rolling');
  protected readonly exportingPeriod = signal(false);
  protected readonly exportingRankings = signal(false);
  protected readonly exportFeedback = signal<{ ok: boolean; message: string } | null>(null);

  protected readonly exportWeekOptions = this.buildLast52WeeksOptions();
  protected readonly exportMonthOptions = this.buildLast12MonthsOptions();

  protected readonly activeExportRange = computed(() => {
    const gran = this.exportGranularity();
    const now = new Date();
    const minBound = this.getOneYearAgoDate();

    if (gran === 'day') {
      let picked = this.exportSelectedDay() || this.exportMaxDate;
      if (picked < this.exportMinDate) picked = this.exportMinDate;
      if (picked > this.exportMaxDate) picked = this.exportMaxDate;
      const [y, m, d] = picked.split('-').map(Number);
      const start = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
      const end = new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
      return {
        startIso: start.toISOString(),
        endIso: end.toISOString(),
        label: `Día: ${this.formatEsShortDate(start)}`,
        slug: `dia-${picked}`,
      };
    }

    if (gran === 'week') {
      const idx = Math.max(0, Math.min(this.exportWeekOptions.length - 1, this.exportSelectedWeekOffset()));
      const opt = this.exportWeekOptions[idx] ?? this.exportWeekOptions[0];
      const clampedStart = opt.startDate < minBound ? minBound : opt.startDate;
      const clampedEnd = opt.endDate > now ? now : opt.endDate;
      return {
        startIso: clampedStart.toISOString(),
        endIso: clampedEnd.toISOString(),
        label: `Semana: ${this.formatEsShortDate(clampedStart)} – ${this.formatEsShortDate(clampedEnd)}`,
        slug: `semana-${this.formatIsoDateLocal(clampedStart)}_${this.formatIsoDateLocal(clampedEnd)}`,
      };
    }

    if (gran === 'month') {
      const idx = Math.max(0, Math.min(this.exportMonthOptions.length - 1, this.exportSelectedMonthOffset()));
      const opt = this.exportMonthOptions[idx] ?? this.exportMonthOptions[0];
      const start = new Date(opt.year, opt.month, 1, 0, 0, 0, 0);
      const monthEnd = new Date(opt.year, opt.month + 1, 0, 23, 59, 59, 999);
      const clampedStart = start < minBound ? minBound : start;
      const clampedEnd = monthEnd > now ? now : monthEnd;
      return {
        startIso: clampedStart.toISOString(),
        endIso: clampedEnd.toISOString(),
        label: `Mes: ${opt.label}`,
        slug: `mes-${opt.year}-${String(opt.month + 1).padStart(2, '0')}`,
      };
    }

    // Año (hasta 1 año atrás o año calendario actual)
    const yearMode = this.exportYearMode();
    if (yearMode === 'calendar') {
      const start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      return {
        startIso: start.toISOString(),
        endIso: now.toISOString(),
        label: `Año ${now.getFullYear()} (${this.formatEsShortDate(start)} – ${this.formatEsShortDate(now)})`,
        slug: `anio-${now.getFullYear()}`,
      };
    }

    return {
      startIso: minBound.toISOString(),
      endIso: now.toISOString(),
      label: `Último año (${this.formatEsShortDate(minBound)} – ${this.formatEsShortDate(now)})`,
      slug: `ultimo-anio-${this.exportMaxDate}`,
    };
  });
  protected readonly roleFeedback = signal<{ ok: boolean; message: string } | null>(null);
  protected readonly roleOptions: { value: AppRole; label: string }[] = [
    { value: 'admin', label: 'Administrador (acceso total)' },
    { value: 'escritor', label: 'Escritor (sus posts y categorías)' },
    { value: 'ayudante', label: 'Ayudante (solo borradores y moderación)' },
    { value: 'lector', label: 'Lector (sin acceso al panel)' },
  ];

  // Login Supabase Auth
  protected readonly loginEmail = signal('');
  protected readonly loginPassword = signal('');
  protected readonly loginError = signal('');
  protected readonly signingIn = signal(false);

  // =========================================================================
  // TAB 1: ENTRADAS (LISTADO + EDITOR COMPLETO + PREVIEW)
  // =========================================================================
  protected readonly postSearch = signal('');
  protected readonly postCategoryFilter = signal('');
  protected readonly postStatusFilter = signal<PostPublishFilter>('all');
  protected readonly editorOpen = signal(false);
  protected readonly previewMode = signal(false);
  protected readonly editingPostId = signal<string | null>(null);

  // Campos de la entrada
  protected readonly postTitle = signal('');
  protected readonly postSlug = signal('');
  protected readonly postSubtitle = signal('');
  protected readonly postCategorySlug = signal('actualidad');
  protected readonly postAuthorName = signal('Noticiero Médico');
  protected readonly postCoverUrl = signal('/images/posts/og-hero.jpg');
  protected readonly postCoverCaption = signal('');
  protected readonly postReadingTime = signal(4);
  protected readonly postIsFeatured = signal(false);
  protected readonly postIsPublished = signal(true);
  protected readonly postExcerpt = signal('');
  protected readonly postContentHtml = signal(
    '<p>Escribe aquí el desarrollo clínico o científico del artículo.</p><h2>Hallazgos principales</h2><p>Puedes insertar <strong>tablas</strong>, <em>citas</em>, superíndices<sup>1</sup>, subíndices (CO<sub>2</sub>) y personalizar el tipo y tamaño de fuente.</p><blockquote>Cita destacada del artículo médico.</blockquote>',
  );

  // Tipografía por entrada
  protected readonly postTitleFont = signal('');
  protected readonly postBodyFont = signal('');
  protected readonly postTitleSize = signal(40);
  protected readonly postSubtitleSize = signal(18);
  protected readonly postBodySize = signal(18);

  // Etiquetas
  protected readonly postTags = signal<string[]>(['actualidad', 'medicina']);
  protected readonly newTagInput = signal('');

  // Ajustes SEO por entrada
  protected readonly seoTitle = signal('');
  protected readonly seoDescription = signal('');
  protected readonly seoKeywords = signal('');
  protected readonly seoCanonicalUrl = signal('');
  protected readonly seoOgImageUrl = signal('');
  protected readonly seoNoIndex = signal(false);

  protected readonly uploadingCover = signal(false);
  protected readonly savingPost = signal(false);
  protected readonly postFeedback = signal<{ ok: boolean; message: string; slug?: string } | null>(
    null,
  );

  // Importador de Word / Google Docs (.docx) + Sugerencia automática de imagen por título
  protected readonly importingDoc = signal(false);
  protected readonly importDragOver = signal(false);
  protected readonly importedDoc = signal<ParsedDocumentResult | null>(null);
  protected readonly importError = signal('');
  protected readonly importUseThirdLineAsSubtitle = signal(true);
  protected readonly searchingImages = signal(false);
  protected readonly suggestedImages = signal<SuggestedImage[]>([]);
  protected readonly imageSearchQuery = signal('');
  protected readonly coverAutoOrigin = signal<'document' | 'suggested' | 'manual' | null>(null);
  protected readonly mirroringCover = signal(false);

  protected readonly filteredPosts = computed(() => this.posts());
  protected readonly hasMorePosts = computed(() => this.posts().length < this.totalPosts());

  protected readonly liveRelatedPreview = computed(() => {
    const currentTags = new Set(this.postTags().map((t) => t.toLowerCase()));
    const currentId = this.editingPostId();
    if (currentTags.size === 0) return [];
    return this.posts()
      .filter((p) => p.id !== currentId)
      .map((p) => ({
        post: p,
        matches: p.tags.filter((t) => currentTags.has(t.toLowerCase())).length,
      }))
      .filter((item) => item.matches > 0)
      .sort((a, b) => b.matches - a.matches)
      .slice(0, 3);
  });

  protected readonly safePreviewTitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.postTitle() || 'Título de ejemplo'),
  );

  protected readonly safePreviewSubtitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      this.postSubtitle() || 'Subtítulo o bajada editorial de la entrada de blog',
    ),
  );

  protected readonly safePreviewHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(formatArticleContentHtml(this.postContentHtml() || '')),
  );

  protected readonly showPreviewHero = computed<boolean>(() => {
    const cover = this.postCoverUrl().trim();
    const html = this.postContentHtml() || '';
    if (!cover) return false;
    const cleanCover = cover.split('?')[0];
    if (html.includes(cleanCover)) return false;
    const file = cleanCover.split('/').pop()?.toLowerCase();
    if (!file || file === 'og-hero.jpg') return true;
    const re = /<img[^>]+src=["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      if (m[1].split('?')[0].split('/').pop()?.toLowerCase() === file) {
        return false;
      }
    }
    return true;
  });

  protected readonly effectiveSeoTitle = computed(() => {
    const custom = this.seoTitle().trim();
    if (custom) return custom;
    const base = stripHtml(this.postTitle()) || 'Título de la entrada';
    return `${base} | ${this.visualSettings().site_name}`;
  });

  protected readonly effectiveSeoDescription = computed(() => {
    return (
      this.seoDescription().trim() ||
      this.postExcerpt().trim() ||
      'Descripción SEO del artículo médico para buscadores y redes sociales.'
    );
  });

  protected readonly effectiveSlug = computed(
    () =>
      this.postSlug().trim() ||
      this.blogService.slugify(stripHtml(this.postTitle()) || 'nueva-entrada'),
  );

  // =========================================================================
  // TAB 2: CATEGORÍAS / SECCIONES Y DESTACADOS
  // =========================================================================
  protected readonly editingCategoryId = signal<string | null>(null);
  protected readonly catName = signal('');
  protected readonly catSlug = signal('');
  protected readonly catSubtitle = signal('');
  protected readonly catDescription = signal('');
  protected readonly catSeoTitle = signal('');
  protected readonly catSeoDescription = signal('');
  protected readonly catLayout = signal<HomeSectionLayout>('grid-3');
  protected readonly catLimit = signal(3);
  protected readonly catShowOnHome = signal(true);
  protected readonly catIsPrimaryNav = signal(true);
  protected readonly catIsSpecial = signal(false);
  protected readonly savingCategory = signal(false);
  protected readonly togglingCategoryHomeId = signal<string | null>(null);
  protected readonly togglingCategorySpecialId = signal<string | null>(null);
  protected readonly updatingCategoryLimitId = signal<string | null>(null);
  protected readonly categoryFeedback = signal<{ ok: boolean; message: string } | null>(null);
  protected readonly expandedFeaturedCategoryId = signal<string | null>(null);

  // =========================================================================
  // TAB 3: DISEÑO VISUAL DEL SITIO
  // =========================================================================
  protected readonly visualSettings = signal<SiteVisualSettings>({ ...DEFAULT_SITE_SETTINGS });
  protected readonly savingVisual = signal(false);
  protected readonly visualFeedback = signal<{ ok: boolean; message: string } | null>(null);

  // Única noticia principal, única secundaria del Hero y 2 entradas de "Evidencia en 3 minutos"
  protected readonly heroPostId = this.blogService.heroPostId;
  protected readonly heroSecondaryPostId = this.blogService.heroSecondaryPostId;
  protected readonly evidencePostIds = this.blogService.evidencePostIds;
  protected readonly hasRemoteHomeSlots = this.blogService.hasRemoteHomeSlots;
  protected readonly homeSlotsDirty = this.blogService.homeSlotsDirty;
  protected readonly syncingHomeSlots = signal(false);
  protected readonly heroPostSummary = signal<BlogPost | null>(null);
  protected readonly heroSecondarySummary = signal<BlogPost | null>(null);
  protected readonly evidenceSummaries = signal<BlogPost[]>([]);
  protected readonly heroFeedback = signal<{ ok: boolean; message: string } | null>(null);

  async ngOnInit(): Promise<void> {
    this.seo.setPageMeta({
      title: 'Módulo de Administrador | Noticiero Médico Ecuador',
      path: '/admin',
      noIndex: true,
      noFollow: true,
    });
    await this.supabase.ready;
    await this.refreshAll();
    this.startDashboardRealtime();

    // Si llega desde el menú "Editar en Administrador" de un post (?edit=slug)
    const editSlug = this.route.snapshot.queryParamMap.get('edit');
    if (editSlug) {
      const target = await this.blogService.getPostBySlug(editSlug);
      if (target) {
        await this.startEditPost(target);
      }
    }
  }

  ngOnDestroy(): void {
    this.stopDashboardRealtime();
    if (this.searchDebounceTimer) {
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = null;
    }
  }

  private startDashboardRealtime(): void {
    this.stopDashboardRealtime();
    this.unsubscribeDashboardRealtime = this.blogService.subscribeToDashboardRealtime(
      () => {
        if (this.activeTab() === 'dashboard' && this.canEdit) {
          void this.refreshDashboardLive();
        }
      },
      (connected) => this.realtimeConnected.set(connected),
    );

    // Refresco periódico suave cada 30 s para actualizar contadores de ventana móvil (5 min / hoy)
    this.livePollTimer = setInterval(() => {
      if (
        this.activeTab() === 'dashboard' &&
        this.canEdit &&
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible'
      ) {
        void this.refreshDashboardLive();
      }
    }, 30_000);
  }

  private stopDashboardRealtime(): void {
    if (this.unsubscribeDashboardRealtime) {
      this.unsubscribeDashboardRealtime();
      this.unsubscribeDashboardRealtime = null;
    }
    if (this.livePollTimer) {
      clearInterval(this.livePollTimer);
      this.livePollTimer = null;
    }
  }

  protected async refreshDashboardLive(): Promise<void> {
    if (this.refreshingDashboardLive()) return;
    this.refreshingDashboardLive.set(true);
    try {
      const metrics = await this.blogService.getAdminDashboardMetrics();
      this.dashboard.set(metrics);
      this.stampMetricsSyncTime();
    } finally {
      this.refreshingDashboardLive.set(false);
    }
  }

  private stampMetricsSyncTime(): void {
    this.lastMetricsSyncAt.set(
      new Date().toLocaleTimeString('es-EC', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }

  protected async retrySupabaseConnection(): Promise<void> {
    const ok = await this.supabase.checkConnection();
    if (ok) {
      await this.refreshAll();
    }
  }

  protected get canEdit(): boolean {
    return !this.supabase.isConfigured || (this.supabase.isAuthenticated() && this.supabase.canAccessAdmin());
  }

  protected canEditPostItem(post: BlogPost): boolean {
    if (this.supabase.isAdmin()) return true;
    if (this.supabase.isWriter()) {
      return !post.created_by || post.created_by === this.supabase.user()?.id;
    }
    if (this.supabase.isHelper()) {
      return !post.is_published;
    }
    return false;
  }

  protected async refreshAll(): Promise<void> {
    this.loadingPosts.set(true);
    this.loadingDashboard.set(true);
    try {
      const [metrics, cats, page, tags, settings] = await Promise.all([
        this.blogService.getAdminDashboardMetrics(),
        this.blogService.getCategories(),
        this.blogService.getAdminPostsPage({
          query: this.postSearch() || undefined,
          categorySlug: this.postCategoryFilter() || undefined,
          status: this.postStatusFilter(),
          limit: 25,
          offset: 0,
        }),
        this.blogService.getPopularTags(24),
        this.blogService.loadSiteSettings(),
      ]);

      // Si el admin ya tenía selecciones locales de Hero/Secundaria/Evidencias que aún no se
      // habían subido a site_settings en Supabase, sincronizarlas automáticamente al abrir /admin.
      const hasLocalSlots = Boolean(
        this.heroPostId() || this.heroSecondaryPostId() || this.evidencePostIds().length > 0,
      );
      if (
        this.supabase.canEditVisualSettings() &&
        !this.blogService.hasRemoteHomeSlots() &&
        hasLocalSlots
      ) {
        const autoSync = await this.blogService.syncHomeSlotsToSupabase();
        if (autoSync.ok) {
          this.heroFeedback.set({
            ok: true,
            message:
              'Selección de portada (Hero, Secundaria y Evidencias) sincronizada automáticamente con el servidor para todos los visitantes.',
          });
        } else {
          this.heroFeedback.set({
            ok: false,
            message: `No se pudo sincronizar automáticamente la selección de portada: ${autoSync.error}`,
          });
        }
      }

      const [heroPost, heroSecondary, evidencePosts] = await Promise.all([
        this.blogService.getHeroPost(),
        this.blogService.getHeroSecondaryPost(),
        this.blogService.getEvidencePosts(),
      ]);

      this.dashboard.set(metrics);
      this.stampMetricsSyncTime();
      this.categories.set(cats);
      this.posts.set(page.items);
      this.totalPosts.set(page.total);
      this.popularTags.set(tags);
      this.visualSettings.set({ ...settings });
      this.heroPostSummary.set(heroPost);
      this.heroSecondarySummary.set(heroSecondary);
      this.evidenceSummaries.set(evidencePosts);
      if (this.supabase.canManageUsers()) {
        this.profiles.set(await this.blogService.getProfiles());
      }
    } finally {
      this.loadingPosts.set(false);
      this.loadingDashboard.set(false);
    }
  }

  protected openPostsByStatus(status: PostPublishFilter, categorySlug = ''): void {
    this.editorOpen.set(false);
    this.postStatusFilter.set(status);
    this.postCategoryFilter.set(categorySlug);
    this.postSearch.set('');
    this.activeTab.set('posts');
    void this.reloadAdminPosts();
  }

  protected async openPostByIdFromDashboard(postId: string): Promise<void> {
    this.loadingPostDetail.set(true);
    this.activeTab.set('posts');
    try {
      const full = await this.blogService.getPostById(postId);
      if (full) {
        await this.startEditPost(full);
      }
    } finally {
      this.loadingPostDetail.set(false);
    }
  }

  protected formatReadSeconds(seconds: number): string {
    if (!seconds || seconds < 5) return '';
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  // =========================================================================
  // EXPORTACIÓN CSV / EXCEL (.XLSX) DESDE EL DASHBOARD
  // =========================================================================
  protected async onDownloadPeriodReport(format: 'csv' | 'xlsx'): Promise<void> {
    if (this.exportingPeriod()) return;
    this.exportingPeriod.set(true);
    this.exportFeedback.set(null);

    try {
      const range = this.activeExportRange();
      const data = await this.blogService.getDashboardPeriodExportData(
        range.startIso,
        range.endIso,
      );
      const generatedAt = this.formatIsoToEsDateTime(new Date().toISOString());

      const summarySheet: SpreadsheetSheet = {
        name: 'Resumen',
        headers: ['Indicador', 'Valor', 'Detalle'],
        rows: [
          ['Período seleccionado', range.label, `${this.formatIsoToEsDateTime(range.startIso)} a ${this.formatIsoToEsDateTime(range.endIso)}`],
          ['Generado el', generatedAt, 'Noticiero Médico Ecuador'],
          ['Total noticias en el período', data.total_posts, `${data.published_posts} publicadas / ${data.draft_posts} borradores`],
          ['Noticias publicadas', data.published_posts, 'Entradas visibles en el portal'],
          ['Borradores', data.draft_posts, 'Entradas pendientes de publicación'],
          ['Visualizaciones totales', data.total_views, 'Suma de vistas de entradas del período'],
          ['Visitantes únicos', data.unique_visitors, data.is_estimated_traffic ? 'Estimado' : 'Registro en vivo'],
          ['Lectores únicos', data.unique_readers, data.is_estimated_traffic ? 'Estimado' : 'Registro en vivo'],
          ['Me gusta totales', data.total_likes, 'Interacciones en artículos del período'],
          ['Comentarios totales', data.total_comments, 'Comentarios aprobados'],
          ['Tiempo medio de lectura (min)', data.avg_reading_minutes, data.avg_real_read_seconds >= 5 ? `Sesión real promedio: ${this.formatReadSeconds(data.avg_real_read_seconds)}` : 'Promedio estimado'],
        ],
      };

      const postsSheet: SpreadsheetSheet = {
        name: 'Publicaciones',
        headers: [
          'Título',
          'Sección',
          'Estado',
          'Fecha de publicación',
          'Autor',
          'Visualizaciones',
          'Me gusta',
          'Comentarios',
          'Tiempo lectura (min)',
          'Enlace',
        ],
        rows: data.posts.map((p) => [
          p.title,
          p.category_name,
          p.is_published ? 'Publicada' : 'Borrador',
          this.formatIsoToEsDateTime(p.published_at),
          p.author_name,
          p.views_count,
          p.likes_count,
          p.comments_count,
          p.reading_time_minutes,
          p.slug ? `/noticia/${p.slug}` : '',
        ]),
      };

      const sectionSheet: SpreadsheetSheet = {
        name: 'Por Sección',
        headers: [
          'Sección',
          'Noticias',
          'Visualizaciones totales',
          'Promedio vistas / noticia',
          'Me gusta',
          'Comentarios',
          'Tiempo medio lectura (min)',
        ],
        rows: data.section_summary.map((s) => [
          s.section_name,
          s.posts_count,
          s.total_views,
          s.avg_views,
          s.total_likes,
          s.total_comments,
          s.avg_reading_minutes,
        ]),
      };

      const filename = `noticiero-medico-dashboard-${range.slug}`;
      const sheets = [summarySheet, postsSheet, sectionSheet];

      if (format === 'xlsx') {
        downloadXlsxSheets(filename, sheets);
      } else {
        downloadCsvSheets(filename, sheets);
      }

      this.exportFeedback.set({
        ok: true,
        message: `Reporte ${format.toUpperCase()} descargado (${range.label} · ${data.total_posts} entradas).`,
      });
    } catch (err: any) {
      this.exportFeedback.set({
        ok: false,
        message: err?.message || 'No se pudo generar el archivo de exportación.',
      });
    } finally {
      this.exportingPeriod.set(false);
    }
  }

  protected async onDownloadTopRankings(format: 'csv' | 'xlsx'): Promise<void> {
    if (this.exportingRankings()) return;
    this.exportingRankings.set(true);
    this.exportFeedback.set(null);

    try {
      const rankings = await this.blogService.getTopRankingsExportData();
      const top10Sheet: SpreadsheetSheet = {
        name: 'Top 10 Más Vistas Año',
        headers: [
          'Posición',
          'Título',
          'Sección',
          'Fecha de publicación',
          'Autor',
          'Visualizaciones',
          'Me gusta',
          'Comentarios',
          'Tiempo lectura (min)',
          'Enlace',
        ],
        rows: rankings.top10Year.map((p, idx) => [
          idx + 1,
          p.title,
          p.category_name,
          this.formatIsoToEsDateTime(p.published_at),
          p.author_name,
          p.views_count,
          p.likes_count,
          p.comments_count,
          p.reading_time_minutes,
          p.slug ? `/noticia/${p.slug}` : '',
        ]),
      };

      const top3Rows: (string | number)[][] = [];
      for (const group of rankings.top3BySection) {
        group.posts.forEach((p, idx) => {
          top3Rows.push([
            group.section_name,
            idx + 1,
            p.title,
            this.formatIsoToEsDateTime(p.published_at),
            p.author_name,
            p.views_count,
            p.likes_count,
            p.comments_count,
            p.reading_time_minutes,
            p.slug ? `/noticia/${p.slug}` : '',
          ]);
        });
      }

      const top3Sheet: SpreadsheetSheet = {
        name: 'Top 3 por Sección',
        headers: [
          'Sección',
          'Puesto en sección',
          'Título',
          'Fecha de publicación',
          'Autor',
          'Visualizaciones',
          'Me gusta',
          'Comentarios',
          'Tiempo lectura (min)',
          'Enlace',
        ],
        rows: top3Rows,
      };

      const filename = `noticiero-medico-top10-anio-y-top3-secciones-${this.exportMaxDate}`;
      const sheets = [top10Sheet, top3Sheet];

      if (format === 'xlsx') {
        downloadXlsxSheets(filename, sheets);
      } else {
        downloadCsvSheets(filename, sheets);
      }

      this.exportFeedback.set({
        ok: true,
        message: `Rankings ${format.toUpperCase()} descargados (${rankings.top10Year.length} en Top del año · ${rankings.top3BySection.length} secciones).`,
      });
    } catch (err: any) {
      this.exportFeedback.set({
        ok: false,
        message: err?.message || 'No se pudo generar el reporte de noticias más vistas.',
      });
    } finally {
      this.exportingRankings.set(false);
    }
  }

  private getOneYearAgoDate(): Date {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  private formatIsoDateLocal(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  private formatEsShortDate(d: Date): string {
    return d.toLocaleDateString('es-EC', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  private formatIsoToEsDateTime(iso: string): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('es-EC', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  }

  private buildLast52WeeksOptions(): {
    offset: number;
    label: string;
    startDate: Date;
    endDate: Date;
  }[] {
    const now = new Date();
    const dayOfWeek = (now.getDay() + 6) % 7; // Lunes = 0
    const currentMonday = new Date(now);
    currentMonday.setDate(now.getDate() - dayOfWeek);
    currentMonday.setHours(0, 0, 0, 0);

    const options: { offset: number; label: string; startDate: Date; endDate: Date }[] = [];
    for (let offset = 0; offset < 52; offset++) {
      const start = new Date(currentMonday);
      start.setDate(currentMonday.getDate() - offset * 7);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      const displayEnd = end > now ? now : end;

      const prefix =
        offset === 0
          ? 'Semana actual'
          : offset === 1
            ? 'Semana pasada'
            : `Hace ${offset} semanas`;
      options.push({
        offset,
        label: `${prefix} (${this.formatEsShortDate(start)} – ${this.formatEsShortDate(displayEnd)})`,
        startDate: start,
        endDate: displayEnd,
      });
    }
    return options;
  }

  private buildLast12MonthsOptions(): {
    offset: number;
    label: string;
    year: number;
    month: number;
  }[] {
    const now = new Date();
    const monthsEs = [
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
    const options: { offset: number; label: string; year: number; month: number }[] = [];
    for (let offset = 0; offset < 12; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      options.push({
        offset,
        label: `${monthsEs[m]} ${y}`,
        year: y,
        month: m,
      });
    }
    return options;
  }

  protected async onToggleHeroPost(post: BlogPost): Promise<void> {
    if (!post.is_published) return;
    const isCurrentlyHero = this.heroPostId() === post.id;
    const nextId = isCurrentlyHero ? null : post.id;

    this.heroPostSummary.set(nextId ? post : null);
    if (nextId && this.heroSecondarySummary()?.id === nextId) {
      this.heroSecondarySummary.set(null);
    }
    if (nextId) {
      this.evidenceSummaries.update((list) => list.filter((p) => p.id !== nextId));
    }

    const res = await this.blogService.setHeroPostId(nextId);
    this.heroFeedback.set({
      ok: res.ok,
      message: res.ok
        ? nextId
          ? `«${stripHtml(post.title)}» guardada como única noticia principal del Hero para todo el sitio.`
          : 'Se quitó la selección manual de la noticia principal del Hero.'
        : `Guardada solo localmente (error en servidor: ${res.error}).`,
    });
  }

  protected async onClearHeroPost(): Promise<void> {
    this.heroPostSummary.set(null);
    const res = await this.blogService.setHeroPostId(null);
    this.heroFeedback.set({
      ok: res.ok,
      message: res.ok
        ? 'Se quitó la selección manual de la noticia principal del Hero.'
        : `No se pudo sincronizar con Supabase: ${res.error}`,
    });
  }

  protected async onToggleHeroSecondaryPost(post: BlogPost): Promise<void> {
    if (!post.is_published) return;
    const isCurrentlySecondary = this.heroSecondaryPostId() === post.id;
    const nextId = isCurrentlySecondary ? null : post.id;

    this.heroSecondarySummary.set(nextId ? post : null);
    if (nextId && this.heroPostSummary()?.id === nextId) {
      this.heroPostSummary.set(null);
    }
    if (nextId) {
      this.evidenceSummaries.update((list) => list.filter((p) => p.id !== nextId));
    }

    const res = await this.blogService.setHeroSecondaryPostId(nextId);
    this.heroFeedback.set({
      ok: res.ok,
      message: res.ok
        ? nextId
          ? `«${stripHtml(post.title)}» guardada como única noticia secundaria del Hero para todo el sitio.`
          : 'Se quitó la selección manual de la noticia secundaria del Hero.'
        : `Guardada solo localmente (error en servidor: ${res.error}).`,
    });
  }

  protected async onClearHeroSecondaryPost(): Promise<void> {
    this.heroSecondarySummary.set(null);
    const res = await this.blogService.setHeroSecondaryPostId(null);
    this.heroFeedback.set({
      ok: res.ok,
      message: res.ok
        ? 'Se quitó la selección manual de la noticia secundaria del Hero.'
        : `No se pudo sincronizar con Supabase: ${res.error}`,
    });
  }

  protected evidenceSlotNumber(postId: string): number {
    const idx = this.evidencePostIds().indexOf(postId);
    return idx >= 0 ? idx + 1 : 0;
  }

  protected async onToggleEvidencePost(post: BlogPost): Promise<void> {
    if (!post.is_published) return;
    const prevIds = this.evidencePostIds();
    const willSelect = !prevIds.includes(post.id);
    const optimisticIds = willSelect
      ? prevIds.length < 2
        ? [...prevIds, post.id]
        : [prevIds[1], post.id]
      : prevIds.filter((id) => id !== post.id);

    if (willSelect) {
      if (this.heroPostSummary()?.id === post.id) this.heroPostSummary.set(null);
      if (this.heroSecondarySummary()?.id === post.id) this.heroSecondarySummary.set(null);
    }
    const currentById = new Map<string, BlogPost>(
      [...this.evidenceSummaries(), post].map((p) => [p.id, p]),
    );
    this.evidenceSummaries.set(
      optimisticIds.map((id) => currentById.get(id)).filter((p): p is BlogPost => Boolean(p)),
    );

    const res = await this.blogService.toggleEvidencePostId(post.id);
    const { selected, ids } = res;
    const finalById = new Map<string, BlogPost>(
      [...this.evidenceSummaries(), post].map((p) => [p.id, p]),
    );
    this.evidenceSummaries.set(
      ids.map((id) => finalById.get(id)).filter((p): p is BlogPost => Boolean(p)),
    );
    this.heroFeedback.set({
      ok: res.ok,
      message: res.ok
        ? selected
          ? `«${stripHtml(post.title)}» guardada en Evidencia ${ids.indexOf(post.id) + 1} (${ids.length}/2) para todo el sitio.`
          : `«${stripHtml(post.title)}» retirada de Evidencias.`
        : `Guardada solo localmente (error en servidor: ${res.error}).`,
    });
  }

  protected async onSyncHomeSlotsNow(): Promise<void> {
    if (this.syncingHomeSlots()) return;
    this.syncingHomeSlots.set(true);
    try {
      const res = await this.blogService.syncHomeSlotsToSupabase();
      if (res.ok) {
        await this.blogService.loadSiteSettings();
        const [heroPost, heroSecondary, evidencePosts] = await Promise.all([
          this.blogService.getHeroPost(),
          this.blogService.getHeroSecondaryPost(),
          this.blogService.getEvidencePosts(),
        ]);
        this.heroPostSummary.set(heroPost);
        this.heroSecondarySummary.set(heroSecondary);
        this.evidenceSummaries.set(evidencePosts);
        this.heroFeedback.set({
          ok: true,
          message:
            'Portada sincronizada en Supabase: Hero, Secundaria, Evidencia 1 y Evidencia 2 ya coinciden para todos los visitantes.',
        });
      } else {
        this.heroFeedback.set({
          ok: false,
          message: `No se pudo sincronizar con Supabase: ${res.error}`,
        });
      }
    } finally {
      this.syncingHomeSlots.set(false);
    }
  }

  protected async onRemoveEvidencePost(postId: string): Promise<void> {
    this.evidenceSummaries.update((list) => list.filter((p) => p.id !== postId));
    const res = await this.blogService.removeEvidencePostId(postId);
    this.heroFeedback.set({
      ok: res.ok,
      message: res.ok
        ? 'Entrada retirada de Evidencias.'
        : `No se pudo sincronizar con Supabase: ${res.error}`,
    });
  }

  protected onStatusFilterChange(status: PostPublishFilter): void {
    this.postStatusFilter.set(status);
    void this.reloadAdminPosts();
  }

  protected onSearchInputChange(value: string): void {
    this.postSearch.set(value);
    if (this.searchDebounceTimer) clearTimeout(this.searchDebounceTimer);
    this.searchDebounceTimer = setTimeout(() => {
      void this.reloadAdminPosts();
    }, 280);
  }

  protected onCategoryFilterChange(slug: string): void {
    this.postCategoryFilter.set(slug);
    void this.reloadAdminPosts();
  }

  protected async reloadAdminPosts(): Promise<void> {
    this.loadingPosts.set(true);
    try {
      const page = await this.blogService.getAdminPostsPage({
        query: this.postSearch() || undefined,
        categorySlug: this.postCategoryFilter() || undefined,
        status: this.postStatusFilter(),
        limit: 25,
        offset: 0,
      });
      this.posts.set(page.items);
      this.totalPosts.set(page.total);
    } finally {
      this.loadingPosts.set(false);
    }
  }

  protected async loadMoreAdminPosts(): Promise<void> {
    if (this.loadingMorePosts() || !this.hasMorePosts()) return;
    this.loadingMorePosts.set(true);
    try {
      const page = await this.blogService.getAdminPostsPage({
        query: this.postSearch() || undefined,
        categorySlug: this.postCategoryFilter() || undefined,
        status: this.postStatusFilter(),
        limit: 25,
        offset: this.posts().length,
      });
      this.posts.update((curr) => [...curr, ...page.items]);
      this.totalPosts.set(page.total);
    } finally {
      this.loadingMorePosts.set(false);
    }
  }

  protected setTab(tab: AdminTab): void {
    if (tab === 'categories' && !this.supabase.canManageCategories()) return;
    if ((tab === 'intro' || tab === 'visual') && !this.supabase.canEditVisualSettings()) return;
    if (tab === 'team' && !this.supabase.canManageUsers()) return;
    this.activeTab.set(tab);
  }

  protected async onChangeUserRole(profile: UserProfile, nextRole: AppRole): Promise<void> {
    this.roleFeedback.set(null);
    const res = await this.blogService.updateUserRole(profile.id, nextRole);
    if (res.error) {
      this.roleFeedback.set({ ok: false, message: res.error });
    } else {
      this.roleFeedback.set({
        ok: true,
        message: `Rol de ${profile.email} actualizado a "${nextRole}".`,
      });
      this.profiles.set(await this.blogService.getProfiles());
    }
  }

  // =========================================================================
  // AUTH
  // =========================================================================
  protected async onLogin(): Promise<void> {
    this.signingIn.set(true);
    this.loginError.set('');
    try {
      const { error } = await this.supabase.signIn(this.loginEmail(), this.loginPassword());
      if (error) {
        this.loginError.set(error);
      } else {
        await this.refreshAll();
      }
    } finally {
      this.signingIn.set(false);
    }
  }

  protected async onLogout(): Promise<void> {
    await this.supabase.signOut();
  }

  // =========================================================================
  // GESTIÓN DE ENTRADAS (CREAR / EDITAR / ELIMINAR / ETIQUETAS / SEO)
  // =========================================================================
  protected startNewPost(): void {
    const s = this.visualSettings();
    this.editingPostId.set(null);
    this.postTitle.set('');
    this.postSlug.set('');
    this.postSubtitle.set('');
    this.postCategorySlug.set(this.categories()[0]?.slug ?? 'actualidad');
    this.postAuthorName.set('Noticiero Médico');
    this.postCoverUrl.set('/images/posts/og-hero.jpg');
    this.postCoverCaption.set('');
    this.postReadingTime.set(4);
    this.postIsFeatured.set(false);
    this.postIsPublished.set(this.supabase.canPublishPosts());
    this.postExcerpt.set('');
    this.postContentHtml.set(
      '<p>Escribe aquí el contenido principal del artículo médico.</p><h2>Desarrollo clínico</h2><p>Incluye hallazgos, referencias con superíndice<sup>1</sup> o tablas comparativas desde la barra de herramientas.</p>',
    );
    this.postTitleFont.set(s.default_title_font);
    this.postBodyFont.set(s.default_body_font);
    this.postTitleSize.set(s.default_title_size);
    this.postSubtitleSize.set(s.default_subtitle_size);
    this.postBodySize.set(s.default_body_size);
    this.postTags.set([]);
    this.newTagInput.set('');
    this.seoTitle.set('');
    this.seoDescription.set('');
    this.seoKeywords.set('');
    this.seoCanonicalUrl.set('');
    this.seoOgImageUrl.set('');
    this.seoNoIndex.set(false);
    this.postFeedback.set(null);
    this.importedDoc.set(null);
    this.importError.set('');
    this.importUseThirdLineAsSubtitle.set(true);
    this.suggestedImages.set([]);
    this.imageSearchQuery.set('');
    this.coverAutoOrigin.set(null);
    this.previewMode.set(false);
    this.editorOpen.set(true);
    this.activeTab.set('posts');
  }

  protected openWordImporter(): void {
    this.startNewPost();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected onDocDragOver(event: DragEvent): void {
    event.preventDefault();
    this.importDragOver.set(true);
  }

  protected onDocDragLeave(): void {
    this.importDragOver.set(false);
  }

  protected async onDocDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.importDragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      await this.processDocumentFile(file);
    }
  }

  protected async onDocFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      await this.processDocumentFile(file);
    }
    input.value = '';
  }

  private async processDocumentFile(file: File): Promise<void> {
    this.importingDoc.set(true);
    this.importError.set('');
    this.postFeedback.set(null);
    try {
      const cats =
        this.categories().length > 0 ? this.categories() : await this.blogService.getCategories();
      const parsed = await this.docImportService.importFile(file, cats);
      this.importedDoc.set(parsed);
      this.importUseThirdLineAsSubtitle.set(parsed.hasSubtitle);
      await this.applyParsedDocumentToEditor(parsed);
    } catch (err: any) {
      this.importError.set(
        err?.message || 'No se pudo procesar el documento. Verifica que sea un .docx válido.',
      );
    } finally {
      this.importingDoc.set(false);
    }
  }

  protected onToggleImportSubtitle(useThirdLine: boolean): void {
    this.importUseThirdLineAsSubtitle.set(useThirdLine);
    const current = this.importedDoc();
    if (!current) return;
    const reparsed = this.docImportService.reparseBlocks(current, this.categories(), useThirdLine);
    this.importedDoc.set(reparsed);
    void this.applyParsedDocumentToEditor(reparsed);
  }

  private async applyParsedDocumentToEditor(parsed: ParsedDocumentResult): Promise<void> {
    if (parsed.matchedCategory) {
      this.postCategorySlug.set(parsed.matchedCategory.slug);
    }
    this.postTitle.set(parsed.titleHtml);
    this.postSlug.set('');
    this.postSubtitle.set(parsed.subtitleHtml);
    this.postContentHtml.set(parsed.bodyHtml);
    this.postExcerpt.set(parsed.excerpt);
    this.postReadingTime.set(parsed.readingTimeMinutes);

    // Sugerir etiqueta inicial con el nombre de la categoría detectada
    if (parsed.matchedCategory) {
      const tagName = parsed.matchedCategory.name.toLowerCase();
      if (!this.postTags().includes(tagName)) {
        this.postTags.set([tagName, ...this.postTags()]);
      }
    }

    // Caso 1: El documento Word/Docs trae imagen -> se usa directamente como portada
    if (parsed.coverImageUrl) {
      this.postCoverUrl.set(parsed.coverImageUrl);
      this.coverAutoOrigin.set('document');
      this.suggestedImages.set([]);
      return;
    }

    // Caso 2: El documento NO trae imagen -> buscar e incorporar automáticamente según el título
    await this.findSuggestedImagesForTitle(
      stripHtml(parsed.titleHtml),
      parsed.matchedCategory?.name ?? '',
      true,
    );
  }

  protected async findSuggestedImagesForTitle(
    customQuery?: string,
    categoryName?: string,
    autoSelectFirst = true,
  ): Promise<void> {
    const queryBase = (customQuery ?? this.imageSearchQuery().trim()) || stripHtml(this.postTitle());
    if (!queryBase) return;

    const catName =
      categoryName ??
      this.categories().find((c) => c.slug === this.postCategorySlug())?.name ??
      '';

    this.searchingImages.set(true);
    try {
      const { images } = await this.suggestedImageService.searchByTitle(queryBase, catName, 6);
      this.suggestedImages.set(images);
      if (autoSelectFirst && images.length > 0) {
        await this.selectSuggestedImage(images[0]);
      }
    } finally {
      this.searchingImages.set(false);
    }
  }

  protected async selectSuggestedImage(img: SuggestedImage): Promise<void> {
    this.coverAutoOrigin.set('suggested');
    this.postCoverUrl.set(img.url);
    if (img.attribution && !this.postCoverCaption().trim()) {
      this.postCoverCaption.set(`Imagen ilustrativa (${img.attribution})`);
    }

    // Si Supabase está conectado y es una imagen externa, la respaldamos en blog-media
    if (img.source === 'wikimedia' && this.supabase.isConfigured) {
      this.mirroringCover.set(true);
      try {
        const storedUrl = await this.suggestedImageService.mirrorExternalImageToStorage(img.url);
        if (storedUrl && this.postCoverUrl() === img.url) {
          this.postCoverUrl.set(storedUrl);
        }
      } finally {
        this.mirroringCover.set(false);
      }
    }
  }

  protected async startEditPost(summary: BlogPost): Promise<void> {
    this.loadingPostDetail.set(true);
    try {
      const post = summary.content_html
        ? summary
        : ((await this.blogService.getPostById(summary.id)) ?? summary);
      const s = this.visualSettings();
      this.editingPostId.set(post.id);
      this.postTitle.set(post.title);
      this.postSlug.set(post.slug);
      this.postSubtitle.set(post.subtitle ?? '');
      this.postCategorySlug.set(post.category?.slug ?? '');
      this.postAuthorName.set(post.author.full_name);
      this.postCoverUrl.set(post.cover_image_url);
      this.postCoverCaption.set(post.cover_image_caption ?? '');
      this.postReadingTime.set(post.reading_time_minutes);
      this.postIsFeatured.set(Boolean(post.is_featured));
      this.postIsPublished.set(Boolean(post.is_published));
      this.postExcerpt.set(post.excerpt);
      this.postContentHtml.set(post.content_html);
      this.postTitleFont.set(post.title_font_family || s.default_title_font);
      this.postBodyFont.set(post.body_font_family || s.default_body_font);
      this.postTitleSize.set(post.title_font_size || s.default_title_size);
      this.postSubtitleSize.set(post.subtitle_font_size || s.default_subtitle_size);
      this.postBodySize.set(post.body_font_size || s.default_body_size);
      this.postTags.set([...post.tags]);
      this.newTagInput.set('');
      this.seoTitle.set(post.seo_title ?? '');
      this.seoDescription.set(post.seo_description ?? '');
      this.seoKeywords.set(post.seo_keywords ?? '');
      this.seoCanonicalUrl.set(post.seo_canonical_url ?? '');
      this.seoOgImageUrl.set(post.seo_og_image_url ?? '');
      this.seoNoIndex.set(Boolean(post.seo_no_index));
      this.postFeedback.set(null);
      this.previewMode.set(false);
      this.editorOpen.set(true);
      this.activeTab.set('posts');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      this.loadingPostDetail.set(false);
    }
  }

  protected closePostEditor(): void {
    this.editorOpen.set(false);
    this.previewMode.set(false);
  }

  protected applyEntryTypographyToBody(): void {
    const cleaned = formatArticleContentHtml(this.postContentHtml(), {
      clearAllInlineTypography: true,
    });
    this.postContentHtml.set(cleaned);
    this.postFeedback.set({
      ok: true,
      message:
        'Se aplicaron la fuente y el tamaño seleccionados a todo el contenido del artículo (eliminando estilos heredados).',
    });
  }

  protected addTag(raw?: string): void {
    const source = raw ?? this.newTagInput();
    const parts = source
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;

    const merged = [...this.postTags()];
    for (const tag of parts) {
      if (!merged.includes(tag)) {
        merged.push(tag);
      }
    }
    this.postTags.set(merged);
    if (!raw) this.newTagInput.set('');
  }

  protected onTagKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.addTag();
    }
  }

  protected removeTag(tag: string): void {
    this.postTags.update((list) => list.filter((t) => t !== tag));
  }

  protected async onCoverFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.uploadingCover.set(true);
    try {
      const res = await this.blogService.uploadImage(file);
      if (res.url) this.postCoverUrl.set(res.url);
    } finally {
      this.uploadingCover.set(false);
      input.value = '';
    }
  }

  protected async onSavePost(): Promise<void> {
    if (!this.postTitle().trim() || !this.postExcerpt().trim() || !this.postContentHtml().trim()) {
      return;
    }

    this.savingPost.set(true);
    this.postFeedback.set(null);
    try {
      const formattedContentHtml = formatArticleContentHtml(this.postContentHtml());
      this.postContentHtml.set(formattedContentHtml);

      const res = await this.blogService.savePost({
        id: this.editingPostId() ?? undefined,
        title: this.postTitle(),
        slug: this.postSlug().trim() || undefined,
        subtitle: this.postSubtitle(),
        excerpt: this.postExcerpt(),
        content_html: formattedContentHtml,
        cover_image_url: this.postCoverUrl(),
        cover_image_caption: this.postCoverCaption(),
        category_slug: this.postCategorySlug(),
        author_name: this.postAuthorName(),
        tags: this.postTags(),
        reading_time_minutes: Number(this.postReadingTime()) || 3,
        is_featured: this.postIsFeatured(),
        is_published: this.supabase.canPublishPosts() ? this.postIsPublished() : false,
        title_font_family: this.postTitleFont() || undefined,
        body_font_family: this.postBodyFont() || undefined,
        title_font_size: Number(this.postTitleSize()) || 40,
        subtitle_font_size: Number(this.postSubtitleSize()) || 18,
        body_font_size: Number(this.postBodySize()) || 18,
        seo_title: this.seoTitle(),
        seo_description: this.seoDescription(),
        seo_keywords: this.seoKeywords(),
        seo_canonical_url: this.seoCanonicalUrl(),
        seo_og_image_url: this.seoOgImageUrl(),
        seo_no_index: this.seoNoIndex(),
      });

      if (res.error) {
        this.postFeedback.set({ ok: false, message: res.error });
      } else if (res.post) {
        this.editingPostId.set(res.post.id);
        this.postSlug.set(res.post.slug);
        this.postFeedback.set({
          ok: true,
          message: 'Entrada guardada y publicada correctamente.',
          slug: res.post.slug,
        });
        await this.refreshAll();
      }
    } finally {
      this.savingPost.set(false);
    }
  }

  protected async onDeletePost(post: BlogPost): Promise<void> {
    if (!window.confirm(`¿Eliminar la entrada "${stripHtml(post.title)}"?`)) return;
    const res = await this.blogService.deletePost(post.id);
    if (!res.error) {
      if (this.editingPostId() === post.id) {
        this.editorOpen.set(false);
      }
      await this.refreshAll();
    }
  }

  // =========================================================================
  // GESTIÓN DE CATEGORÍAS (SECCIONES) Y ENTRADAS DESTACADAS POR CATEGORÍA
  // =========================================================================
  protected startNewCategory(): void {
    this.editingCategoryId.set(null);
    this.catName.set('');
    this.catSlug.set('');
    this.catSubtitle.set('');
    this.catDescription.set('');
    this.catSeoTitle.set('');
    this.catSeoDescription.set('');
    this.catLayout.set('grid-3');
    this.catLimit.set(3);
    this.catShowOnHome.set(true);
    this.catIsPrimaryNav.set(true);
    this.catIsSpecial.set(false);
    this.categoryFeedback.set(null);
  }

  protected startEditCategory(cat: Category): void {
    this.editingCategoryId.set(cat.id);
    this.catName.set(cat.name);
    this.catSlug.set(cat.slug);
    this.catSubtitle.set(cat.section_subtitle ?? '');
    this.catDescription.set(cat.description ?? '');
    this.catSeoTitle.set(cat.seo_title ?? '');
    this.catSeoDescription.set(cat.seo_description ?? '');
    this.catLayout.set(cat.home_layout);
    this.catLimit.set(cat.home_posts_limit);
    this.catShowOnHome.set(cat.show_on_home);
    this.catIsPrimaryNav.set(cat.is_primary_nav);
    this.catIsSpecial.set(Boolean(cat.is_special));
    this.categoryFeedback.set(null);
  }

  protected async onSaveCategory(): Promise<void> {
    if (!this.catName().trim()) return;
    this.savingCategory.set(true);
    this.categoryFeedback.set(null);
    try {
      const existing = this.categories().find((c) => c.id === this.editingCategoryId());
      const res = await this.blogService.saveCategory({
        id: this.editingCategoryId() ?? undefined,
        name: this.catName(),
        slug: this.catSlug().trim() || undefined,
        section_subtitle: this.catSubtitle(),
        description: this.catDescription(),
        seo_title: this.catSeoTitle(),
        seo_description: this.catSeoDescription(),
        home_layout: this.catLayout(),
        home_posts_limit: Number(this.catLimit()) || 3,
        show_on_home: this.catShowOnHome(),
        is_primary_nav: this.catIsPrimaryNav(),
        is_special: this.catIsSpecial(),
        display_order: existing?.display_order,
        featured_post_ids: existing?.featured_post_ids ?? [],
      });

      if (res.error) {
        this.categoryFeedback.set({ ok: false, message: res.error });
      } else {
        this.categoryFeedback.set({
          ok: true,
          message: this.editingCategoryId()
            ? 'Categoría actualizada correctamente.'
            : 'Nueva categoría creada y disponible en el blog.',
        });
        this.startNewCategory();
        await this.refreshAll();
      }
    } finally {
      this.savingCategory.set(false);
    }
  }

  protected async onDeleteCategory(cat: Category): Promise<void> {
    if (
      !window.confirm(
        `¿Eliminar la categoría "${cat.name}"? Las entradas existentes no se borrarán.`,
      )
    ) {
      return;
    }
    await this.blogService.deleteCategory(cat.id);
    await this.refreshAll();
  }

  protected async moveCategory(cat: Category, dir: 'up' | 'down'): Promise<void> {
    await this.blogService.moveCategoryOrder(cat.id, dir);
    await this.refreshAll();
  }

  protected async onToggleCategoryHomeVisibility(cat: Category): Promise<void> {
    const nextVisible = !cat.show_on_home;
    this.togglingCategoryHomeId.set(cat.id);
    this.categoryFeedback.set(null);
    try {
      const res = await this.blogService.setCategoryHomeVisibility(cat.id, nextVisible);
      if (res.error) {
        this.categoryFeedback.set({ ok: false, message: res.error });
        return;
      }

      this.categories.update((list) =>
        list.map((item) => (item.id === cat.id ? { ...item, show_on_home: nextVisible } : item)),
      );
      if (this.editingCategoryId() === cat.id) {
        this.catShowOnHome.set(nextVisible);
      }
      this.categoryFeedback.set({
        ok: true,
        message: nextVisible
          ? `La sección «${cat.name}» ahora es visible en el inicio.`
          : `Se quitó la visibilidad de «${cat.name}» en el inicio.`,
      });
    } finally {
      this.togglingCategoryHomeId.set(null);
    }
  }

  protected isCategorySpecial(cat: Category): boolean {
    return Boolean(cat.is_special || cat.home_layout === 'special');
  }

  protected async onToggleCategorySpecial(cat: Category): Promise<void> {
    const nextSpecial = !this.isCategorySpecial(cat);
    this.togglingCategorySpecialId.set(cat.id);
    this.categoryFeedback.set(null);
    try {
      const res = await this.blogService.setCategorySpecialMode(
        cat.id,
        nextSpecial,
        cat.home_layout,
      );
      if (res.error) {
        this.categoryFeedback.set({ ok: false, message: res.error });
        return;
      }

      this.categories.update((list) =>
        list.map((item) =>
          item.id === cat.id
            ? { ...item, is_special: nextSpecial, home_layout: res.nextLayout }
            : item,
        ),
      );
      if (this.editingCategoryId() === cat.id) {
        this.catIsSpecial.set(nextSpecial);
        this.catLayout.set(res.nextLayout);
      }
      this.categoryFeedback.set({
        ok: true,
        message: nextSpecial
          ? `«${cat.name}» ahora se mostrará con el recuadro verde de Sección Especial en el inicio.`
          : `Se desactivó el recuadro de Sección Especial para «${cat.name}».`,
      });
    } finally {
      this.togglingCategorySpecialId.set(null);
    }
  }

  protected async onAdjustCategoryLimit(cat: Category, delta: number): Promise<void> {
    const current = Number(cat.home_posts_limit) || 3;
    const nextLimit = Math.max(1, Math.min(12, current + delta));
    if (nextLimit === current) return;

    this.updatingCategoryLimitId.set(cat.id);
    this.categoryFeedback.set(null);
    try {
      const res = await this.blogService.setCategoryHomePostsLimit(cat.id, nextLimit);
      if (res.error) {
        this.categoryFeedback.set({ ok: false, message: res.error });
        return;
      }

      this.categories.update((list) =>
        list.map((item) =>
          item.id === cat.id ? { ...item, home_posts_limit: nextLimit } : item,
        ),
      );
      if (this.editingCategoryId() === cat.id) {
        this.catLimit.set(nextLimit);
      }
      this.categoryFeedback.set({
        ok: true,
        message: `Límite de «${cat.name}» actualizado a ${nextLimit} ${nextLimit === 1 ? 'entrada' : 'entradas'} en portada.`,
      });
    } finally {
      this.updatingCategoryLimitId.set(null);
    }
  }

  protected async toggleFeaturedPanel(categoryId: string): Promise<void> {
    const nextId = this.expandedFeaturedCategoryId() === categoryId ? null : categoryId;
    this.expandedFeaturedCategoryId.set(nextId);
    if (!nextId) return;

    const cat = this.categories().find((c) => c.id === nextId);
    if (!cat) return;

    if (!this.categoryPostsCache()[cat.slug]) {
      this.loadingCategoryPosts.set(true);
      try {
        const list = await this.blogService.getPosts({ categorySlug: cat.slug, limit: 30 });
        this.categoryPostsCache.update((map) => ({ ...map, [cat.slug]: list }));
      } finally {
        this.loadingCategoryPosts.set(false);
      }
    }
  }

  protected getPostsForCategory(categorySlug: string): BlogPost[] {
    return (
      this.categoryPostsCache()[categorySlug] ??
      this.posts().filter((p) => p.category.slug === categorySlug)
    );
  }

  protected isPostPinnedInCategory(cat: Category, postId: string): boolean {
    return (cat.featured_post_ids ?? []).includes(postId);
  }

  protected getPinnedOrder(cat: Category, postId: string): number {
    const idx = (cat.featured_post_ids ?? []).indexOf(postId);
    return idx >= 0 ? idx + 1 : 0;
  }

  protected async togglePinnedPost(cat: Category, postId: string): Promise<void> {
    const current = [...(cat.featured_post_ids ?? [])];
    const idx = current.indexOf(postId);
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(postId);
    }
    await this.blogService.setCategoryFeaturedPosts(cat.id, current);
    await this.refreshAll();
  }

  protected getLayoutLabel(layout: HomeSectionLayout): string {
    return this.layoutOptions.find((l) => l.value === layout)?.label ?? layout;
  }

  // =========================================================================
  // DISEÑO VISUAL E INTRODUCCIÓN DEL MES
  // =========================================================================
  protected readonly introPreviewTitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      this.visualSettings().monthly_intro_title || 'Título de ejemplo',
    ),
  );

  protected readonly introPreviewSubtitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.visualSettings().monthly_intro_subtitle || ''),
  );

  protected readonly introPreviewColumns = computed<SafeHtml[]>(() => {
    const s = this.visualSettings();
    const count = s.monthly_intro_columns === 2 ? 2 : 3;
    const body = Array.isArray(s.monthly_intro_body) ? s.monthly_intro_body : [];
    return body.slice(0, count).map((html) => this.sanitizer.bypassSecurityTrustHtml(html || ''));
  });

  protected updateIntroColumn(index: number, html: string): void {
    this.visualSettings.update((curr) => {
      const nextBody = [...(curr.monthly_intro_body ?? ['', '', ''])];
      while (nextBody.length < 3) nextBody.push('');
      nextBody[index] = html;
      return { ...curr, monthly_intro_body: nextBody };
    });
  }

  protected updateVisualField<K extends keyof SiteVisualSettings>(
    key: K,
    value: SiteVisualSettings[K],
  ): void {
    this.visualSettings.update((curr) => ({ ...curr, [key]: value }));
  }

  protected async onMastheadFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const res = await this.blogService.uploadImage(file);
    if (res.url) {
      this.updateVisualField('masthead_image_url', res.url);
    }
    input.value = '';
  }

  protected async onSaveVisualSettings(): Promise<void> {
    this.savingVisual.set(true);
    this.visualFeedback.set(null);
    try {
      const res = await this.blogService.saveSiteSettings(this.visualSettings());
      if (res.ok) {
        this.visualFeedback.set({
          ok: true,
          message: 'Cambios visuales aplicados correctamente en todo el portal.',
        });
      } else {
        this.visualFeedback.set({
          ok: false,
          message: res.error || 'No se pudieron guardar los ajustes visuales.',
        });
      }
    } finally {
      this.savingVisual.set(false);
    }
  }

  protected async onResetVisualSettings(): Promise<void> {
    if (!window.confirm('¿Restaurar colores, tipografía y cabecera originales de Noticiero Médico?')) {
      return;
    }
    const restored = await this.blogService.resetSiteSettings();
    this.visualSettings.set({ ...restored });
    this.visualFeedback.set({ ok: true, message: 'Diseño original restaurado.' });
  }
}
