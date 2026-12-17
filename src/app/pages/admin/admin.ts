import { DecimalPipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml, Title } from '@angular/platform-browser';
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
import { SupabaseService } from '../../services/supabase.service';
import { formatArticleContentHtml } from '../../utils/article-format.util';

type AdminTab = 'dashboard' | 'posts' | 'categories' | 'intro' | 'visual' | 'team';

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
export class AdminComponent implements OnInit {
  protected readonly supabase = inject(SupabaseService);
  private readonly blogService = inject(BlogService);
  private readonly docImportService = inject(DocumentImportService);
  private readonly suggestedImageService = inject(SuggestedImageService);
  private readonly titleService = inject(Title);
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
  protected readonly heroPostSummary = signal<BlogPost | null>(null);
  protected readonly heroSecondarySummary = signal<BlogPost | null>(null);
  protected readonly evidenceSummaries = signal<BlogPost[]>([]);
  protected readonly heroFeedback = signal<{ ok: boolean; message: string } | null>(null);

  async ngOnInit(): Promise<void> {
    this.titleService.setTitle('Módulo de Administrador | Noticiero Médico Ecuador');
    await this.supabase.ready;
    await this.refreshAll();

    // Si llega desde el menú "Editar en Administrador" de un post (?edit=slug)
    const editSlug = this.route.snapshot.queryParamMap.get('edit');
    if (editSlug) {
      const target = await this.blogService.getPostBySlug(editSlug);
      if (target) {
        await this.startEditPost(target);
      }
    }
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
      const [metrics, cats, page, tags, settings, heroPost, heroSecondary, evidencePosts] =
        await Promise.all([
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
          this.blogService.getHeroPost(),
          this.blogService.getHeroSecondaryPost(),
          this.blogService.getEvidencePosts(),
        ]);
      this.dashboard.set(metrics);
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

  protected onToggleHeroPost(post: BlogPost): void {
    if (!post.is_published) return;
    const isCurrentlyHero = this.heroPostId() === post.id;
    const nextId = isCurrentlyHero ? null : post.id;

    this.blogService.setHeroPostId(nextId);
    this.heroPostSummary.set(nextId ? post : null);
    if (nextId && this.heroSecondarySummary()?.id === nextId) {
      this.heroSecondarySummary.set(null);
    }
    this.heroFeedback.set({
      ok: true,
      message: nextId
        ? `«${stripHtml(post.title)}» seleccionada como única noticia principal del Hero.`
        : 'Se quitó la selección manual de la noticia principal del Hero.',
    });
  }

  protected onClearHeroPost(): void {
    this.blogService.setHeroPostId(null);
    this.heroPostSummary.set(null);
    this.heroFeedback.set({
      ok: true,
      message: 'Se quitó la selección manual de la noticia principal del Hero.',
    });
  }

  protected onToggleHeroSecondaryPost(post: BlogPost): void {
    if (!post.is_published) return;
    const isCurrentlySecondary = this.heroSecondaryPostId() === post.id;
    const nextId = isCurrentlySecondary ? null : post.id;

    this.blogService.setHeroSecondaryPostId(nextId);
    this.heroSecondarySummary.set(nextId ? post : null);
    if (nextId && this.heroPostSummary()?.id === nextId) {
      this.heroPostSummary.set(null);
    }
    this.heroFeedback.set({
      ok: true,
      message: nextId
        ? `«${stripHtml(post.title)}» seleccionada como única noticia secundaria del Hero.`
        : 'Se quitó la selección manual de la noticia secundaria del Hero.',
    });
  }

  protected onClearHeroSecondaryPost(): void {
    this.blogService.setHeroSecondaryPostId(null);
    this.heroSecondarySummary.set(null);
    this.heroFeedback.set({
      ok: true,
      message: 'Se quitó la selección manual de la noticia secundaria del Hero.',
    });
  }

  protected evidenceSlotNumber(postId: string): number {
    const idx = this.evidencePostIds().indexOf(postId);
    return idx >= 0 ? idx + 1 : 0;
  }

  protected onToggleEvidencePost(post: BlogPost): void {
    if (!post.is_published) return;
    const { selected, ids } = this.blogService.toggleEvidencePostId(post.id);
    const currentById = new Map<string, BlogPost>(
      [...this.evidenceSummaries(), post].map((p) => [p.id, p]),
    );
    this.evidenceSummaries.set(
      ids.map((id) => currentById.get(id)).filter((p): p is BlogPost => Boolean(p)),
    );
    this.heroFeedback.set({
      ok: true,
      message: selected
        ? `«${stripHtml(post.title)}» agregada a Evidencia en 3 minutos (${ids.length}/2).`
        : `«${stripHtml(post.title)}» retirada de Evidencia en 3 minutos.`,
    });
  }

  protected onRemoveEvidencePost(postId: string): void {
    this.blogService.removeEvidencePostId(postId);
    this.evidenceSummaries.update((list) => list.filter((p) => p.id !== postId));
    this.heroFeedback.set({
      ok: true,
      message: 'Entrada retirada de Evidencia en 3 minutos.',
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
      this.postCategorySlug.set(post.category.slug);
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
