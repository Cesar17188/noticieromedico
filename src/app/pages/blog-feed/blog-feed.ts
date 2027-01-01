import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest } from 'rxjs';
import { BlogCategoryNavComponent } from '../../components/blog-category-nav/blog-category-nav';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { ArchivePeriod, BlogPost, Category } from '../../models/blog.models';
import { SentenceCasePipe } from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
import { SITE_DEFAULT_DESCRIPTION, SeoService } from '../../services/seo.service';
import {
  SectionTheme,
  SplitSectionTitle,
  buildSectionThemeVars,
  resolveSectionDisplayTitle,
  resolveSectionTheme,
  splitSectionTitle,
} from '../../utils/section-theme';

interface SpecialThemeOption {
  slug: string;
  label: string;
}

interface ArchiveMonthGroup {
  key: string;
  label: string;
  posts: BlogPost[];
}

const MONTH_NAMES_ES = [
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

// En secciones individuales: 3 principales grandes + 12 anteriores (4 filas de 3)
// En "Ver todas las secciones" / archivo general: 12 uniformes (4 filas completas de 3)
const SECTION_INITIAL_PAGE_SIZE = 15;
const UNIFORM_INITIAL_PAGE_SIZE = 12;
const LOAD_MORE_SIZE = 12;

@Component({
  selector: 'app-blog-feed',
  standalone: true,
  imports: [
    RouterLink,
    BlogCategoryNavComponent,
    PostMetaFooterComponent,
    SmartImageDirective,
    StripHtmlPipe,
    SentenceCasePipe,
  ],
  templateUrl: './blog-feed.html',
  styleUrl: './blog-feed.scss',
})
export class BlogFeedComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly blogService = inject(BlogService);
  private readonly seo = inject(SeoService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly posts = signal<BlogPost[]>([]);
  protected readonly topSpecialPosts = signal<BlogPost[]>([]);
  protected readonly topAgendaFeaturedPosts = signal<BlogPost[]>([]);
  protected readonly totalPosts = signal(0);
  protected readonly categories = signal<Category[]>([]);
  protected readonly popularTags = signal<{ name: string; count: number }[]>([]);
  protected readonly archivePeriods = signal<ArchivePeriod[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);

  protected readonly activeCategorySlug = signal<string | null>(null);
  protected readonly activeTag = signal<string | null>(null);
  protected readonly searchQuery = signal<string>('');
  protected readonly activeYear = signal<number | null>(null);
  protected readonly activeMonth = signal<number | null>(null);
  protected readonly isCurrentEditionMode = signal<boolean>(false);
  protected readonly allSectionsOpen = signal<boolean>(false);

  protected readonly activeCategory = computed(() => {
    const slug = this.activeCategorySlug();
    if (!slug) return null;
    const found = this.categories().find((c) => c.slug === slug);
    if (found) return found;
    if (slug === 'especiales') {
      return {
        id: 'virtual-especiales',
        name: 'Especiales',
        slug: 'especiales',
        description:
          'Ediciones especiales, monográficos científicos y coberturas temáticas de Noticiero Médico.',
        display_order: 0,
        is_primary_nav: true,
        is_special: true,
        show_on_home: false,
        home_layout: 'special' as const,
        home_posts_limit: 6,
        featured_post_ids: [],
      };
    }
    return null;
  });

  protected readonly sectionTheme = computed<SectionTheme>(() =>
    resolveSectionTheme(this.activeCategory()),
  );

  protected readonly sectionThemeVars = computed<Record<string, string>>(() =>
    buildSectionThemeVars(this.activeCategory()),
  );

  protected readonly isSpecialSection = computed<boolean>(() => this.sectionTheme().isSpecial);

  protected readonly latestEdition = computed<ArchivePeriod | null>(
    () => this.archivePeriods()[0] ?? null,
  );

  protected readonly archiveYears = computed<number[]>(() => {
    const years = new Set<number>();
    for (const p of this.archivePeriods()) {
      years.add(p.year);
    }
    return [...years].sort((a, b) => b - a);
  });

  protected readonly displayYearForMonths = computed<number | null>(
    () => this.activeYear() ?? this.archiveYears()[0] ?? null,
  );

  protected readonly monthsForDisplayYear = computed<ArchivePeriod[]>(() => {
    const y = this.displayYearForMonths();
    if (!y) return [];
    return this.archivePeriods().filter((p) => p.year === y);
  });

  protected readonly activePeriodLabel = computed<string | null>(() => {
    const y = this.activeYear();
    const m = this.activeMonth();
    if (!y) return null;
    if (m && m >= 1 && m <= 12) {
      return `${MONTH_NAMES_ES[m - 1]} ${y}`;
    }
    return `Año ${y}`;
  });

  protected readonly featuredBandHeading = computed<string>(() => {
    const period = this.activePeriodLabel();
    if (this.activeCategorySlug() === 'especiales' && !this.searchQuery()) {
      return period ? `Más Vistas en Especiales (${period})` : 'Más Vistas en Especiales';
    }
    return period ? `Principales de ${period}` : 'Principales del Mes';
  });

  protected readonly sectionDisplayTitle = computed<string>(() => {
    const cat = this.activeCategory();
    if (cat) {
      return resolveSectionDisplayTitle(cat);
    }
    if (this.allSectionsOpen()) {
      return 'Todas las Secciones';
    }
    if (this.isCurrentEditionMode()) {
      return 'Edición Actual';
    }
    return 'Ediciones Anteriores';
  });

  // En "Ver todas las secciones" / archivo general no destacamos ninguna: todo va de 3 en 3 por mes y año
  protected readonly isUniformArchiveView = computed<boolean>(() => !this.activeCategory());

  protected readonly sectionTitleParts = computed<SplitSectionTitle>(() =>
    splitSectionTitle(this.sectionDisplayTitle(), this.sectionTheme().twoToneTitle),
  );

  protected readonly specialThemeOptions = computed<SpecialThemeOption[]>(() => {
    const specials = this.categories().filter(
      (c) => c.is_special || c.home_layout === 'special',
    );
    const sorted = [...specials].sort((a, b) => {
      if (a.show_on_home !== b.show_on_home) return a.show_on_home ? -1 : 1;
      return a.display_order - b.display_order;
    });

    const seen = new Set<string>();
    const options: SpecialThemeOption[] = [];

    for (const cat of sorted) {
      const label = resolveSectionDisplayTitle(cat);
      const normKey = label
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
      if (!normKey || normKey === 'especiales' || seen.has(normKey)) {
        continue;
      }
      seen.add(normKey);
      options.push({ slug: cat.slug, label });
    }

    return options;
  });

  protected readonly activeSpecialTopicLabel = computed<string | null>(() => {
    if (!this.isSpecialSection()) return null;
    const slug = this.activeCategorySlug();
    if (slug && slug !== 'especiales') {
      return this.sectionDisplayTitle();
    }
    return this.specialThemeOptions()[0]?.label ?? null;
  });

  protected getCategoryAccentColor(category?: Partial<Category> | null): string {
    return resolveSectionTheme(category).accentColor;
  }

  protected getCategoryDisplayLabel(category?: Partial<Category> | null): string {
    return resolveSectionDisplayTitle(category);
  }

  protected getCategoryThemeVars(category?: Partial<Category> | null): Record<string, string> {
    return buildSectionThemeVars(category);
  }

  // En Especiales prioriza las 3 noticias más vistas de todas las categorías especiales;
  // en Agenda prioriza las últimas (más recientes) noticias destacadas;
  // en el resto de secciones prioriza entradas fijadas como destacadas en /admin (si existen)
  protected readonly orderedPosts = computed<BlogPost[]>(() => {
    const all = this.posts();
    if (this.activeCategorySlug() === 'especiales' && !this.searchQuery()) {
      const topSpecials = this.topSpecialPosts();
      if (topSpecials.length > 0) {
        const topIds = new Set(topSpecials.map((p) => p.id));
        return [...topSpecials, ...all.filter((p) => !topIds.has(p.id))];
      }
    }
    const activeCat = this.activeCategory();
    if (this.blogService.isAgendaCategory(activeCat) && !this.searchQuery()) {
      if (!this.activeYear()) {
        const agendaTop = this.topAgendaFeaturedPosts();
        if (agendaTop.length > 0) {
          const topIds = new Set(agendaTop.map((p) => p.id));
          return [...agendaTop, ...all.filter((p) => !topIds.has(p.id))];
        }
      }
      // Si hay filtro de año/mes en Agenda, priorizar las destacadas más recientes de ese período
      const pinnedSet = new Set(activeCat?.featured_post_ids ?? []);
      const featuredInPeriod = all
        .filter((p) => p.is_featured || pinnedSet.has(p.id))
        .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
      if (featuredInPeriod.length > 0) {
        const featIds = new Set(featuredInPeriod.map((p) => p.id));
        return [...featuredInPeriod, ...all.filter((p) => !featIds.has(p.id))];
      }
    }
    const pinnedIds = activeCat?.featured_post_ids ?? [];
    if (pinnedIds.length === 0 || this.searchQuery() || this.activeYear()) {
      return all;
    }
    const byId = new Map(all.map((p) => [p.id, p]));
    const pinned = pinnedIds
      .map((id) => byId.get(id))
      .filter((p): p is BlogPost => Boolean(p));
    const pinnedSet = new Set(pinned.map((p) => p.id));
    return [...pinned, ...all.filter((p) => !pinnedSet.has(p.id))];
  });

  protected readonly isAgendaView = computed<boolean>(() =>
    this.blogService.isAgendaCategory(this.activeCategory()),
  );

  // Cuando en Agenda hay más de 3 noticias destacadas, se muestran todas en filas de 3 en 3
  protected readonly agendaMultiFeaturedPosts = computed<BlogPost[]>(() => {
    const activeCat = this.activeCategory();
    if (!this.blogService.isAgendaCategory(activeCat) || this.searchQuery()) {
      return [];
    }
    if (!this.activeYear()) {
      const list = this.topAgendaFeaturedPosts();
      return list.length > 3 ? list : [];
    }
    const pinnedSet = new Set(activeCat?.featured_post_ids ?? []);
    const inPeriod = this.posts()
      .filter((p) => p.is_featured || pinnedSet.has(p.id))
      .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());
    return inPeriod.length > 3 ? inPeriod : [];
  });

  protected readonly isAgendaMultiFeatured = computed<boolean>(
    () => this.agendaMultiFeaturedPosts().length > 3,
  );

  // 3 noticias principales del mes en formato grande (cuando no aplica grilla multi-fila de Agenda)
  protected readonly featuredLead = computed<BlogPost | null>(
    () => this.orderedPosts()[0] ?? null,
  );
  protected readonly featuredPair = computed<BlogPost[]>(() =>
    this.orderedPosts().slice(1, 3),
  );

  // Publicaciones anteriores más pequeñas en 3 columnas debajo, agrupadas por Mes y Año
  protected readonly archivePosts = computed<BlogPost[]>(() => {
    if (this.isAgendaMultiFeatured()) {
      const featuredIds = new Set(this.agendaMultiFeaturedPosts().map((p) => p.id));
      return this.orderedPosts().filter((p) => !featuredIds.has(p.id));
    }
    return this.orderedPosts().slice(3);
  });

  protected readonly groupedArchivePosts = computed<ArchiveMonthGroup[]>(() =>
    this.groupPostsByMonthYear(this.archivePosts()),
  );

  // Todas las publicaciones sin destacar ninguna, agrupadas por Mes y Año en columnas de 3 en 3
  protected readonly groupedAllPosts = computed<ArchiveMonthGroup[]>(() =>
    this.groupPostsByMonthYear(this.orderedPosts()),
  );

  private groupPostsByMonthYear(items: BlogPost[]): ArchiveMonthGroup[] {
    const map = new Map<string, ArchiveMonthGroup>();

    for (const post of items) {
      const dt = new Date(post.published_at);
      const valid = !Number.isNaN(dt.getTime());
      const year = valid ? dt.getUTCFullYear() : 0;
      const month = valid ? dt.getUTCMonth() + 1 : 0;
      const key = valid ? `${year}-${String(month).padStart(2, '0')}` : 'sin-fecha';
      const label = valid ? `${MONTH_NAMES_ES[month - 1]} ${year}` : 'Archivo';

      const existing = map.get(key);
      if (existing) {
        existing.posts.push(post);
      } else {
        map.set(key, { key, label, posts: [post] });
      }
    }

    return [...map.values()];
  }

  protected readonly remainingCount = computed(() =>
    Math.max(0, this.totalPosts() - this.posts().length),
  );
  protected readonly hasMore = computed(() => this.remainingCount() > 0);

  ngOnInit(): void {
    void this.blogService.getCategories().then((cats) => this.categories.set(cats));
    void this.blogService.getPopularTags(18).then((tags) => this.popularTags.set(tags));

    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, queryParams]) => {
        const categorySlug = params.get('slug');
        const tag = params.get('tag');
        const q = queryParams.get('q') ?? '';
        const edicion = queryParams.get('edicion');
        const vista = queryParams.get('vista');
        const rawYear = Number(queryParams.get('year'));
        const rawMonth = Number(queryParams.get('month'));

        const year = Number.isInteger(rawYear) && rawYear >= 1990 && rawYear <= 2100 ? rawYear : null;
        const month = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : null;

        this.activeCategorySlug.set(categorySlug);
        this.activeTag.set(tag);
        this.searchQuery.set(q);
        this.isCurrentEditionMode.set(edicion === 'actual');
        this.allSectionsOpen.set(vista === 'secciones');

        void this.loadContextAndPosts({
          categorySlug: categorySlug ?? undefined,
          tag: tag ?? undefined,
          query: q || undefined,
          currentEdition: edicion === 'actual',
          year,
          month,
        });
      });
  }

  private async loadContextAndPosts(opts: {
    categorySlug?: string;
    tag?: string;
    query?: string;
    currentEdition: boolean;
    year: number | null;
    month: number | null;
  }): Promise<void> {
    this.loading.set(true);

    const periods = await this.blogService.getArchivePeriods(opts.categorySlug);
    this.archivePeriods.set(periods);

    let effectiveYear = opts.year;
    let effectiveMonth = opts.month;

    if (opts.currentEdition && !effectiveYear && periods.length > 0) {
      effectiveYear = periods[0].year;
      effectiveMonth = periods[0].month;
    }

    this.activeYear.set(effectiveYear);
    this.activeMonth.set(effectiveMonth);

    const initialLimit = opts.categorySlug ? SECTION_INITIAL_PAGE_SIZE : UNIFORM_INITIAL_PAGE_SIZE;

    const cats =
      this.categories().length > 0 ? this.categories() : await this.blogService.getCategories();
    const matchedCat = opts.categorySlug
      ? cats.find((c) => c.slug === opts.categorySlug) ?? null
      : null;

    const topSpecialPromise =
      opts.categorySlug === 'especiales' && !opts.query
        ? this.blogService.getTopViewedPostsForSpecialCategories(3, {
            year: effectiveYear ?? undefined,
            month: effectiveMonth ?? undefined,
          })
        : Promise.resolve<BlogPost[]>([]);

    const topAgendaPromise =
      matchedCat && this.blogService.isAgendaCategory(matchedCat) && !opts.query && !effectiveYear
        ? this.blogService.getLatestFeaturedPostsForCategory(matchedCat, { fallbackCount: 0 })
        : Promise.resolve<BlogPost[]>([]);

    const [page, topSpecials, topAgenda] = await Promise.all([
      this.blogService.getPostsPage({
        categorySlug: opts.categorySlug,
        tag: opts.tag,
        query: opts.query,
        year: effectiveYear ?? undefined,
        month: effectiveMonth ?? undefined,
        limit: initialLimit,
        offset: 0,
      }),
      topSpecialPromise,
      topAgendaPromise,
    ]);
    this.topSpecialPosts.set(topSpecials);
    this.topAgendaFeaturedPosts.set(topAgenda);
    this.posts.set(page.items);
    this.totalPosts.set(page.total);
    this.loading.set(false);

    const visiblePosts = this.orderedPosts().slice(0, 12);

    if (opts.categorySlug) {
      const cats =
        this.categories().length > 0 ? this.categories() : await this.blogService.getCategories();
      const matched = cats.find((c) => c.slug === opts.categorySlug);
      const label = matched
        ? resolveSectionDisplayTitle(matched)
        : opts.categorySlug === 'especiales'
          ? 'Especiales'
          : opts.categorySlug;
      const catTitle =
        matched?.seo_title?.trim() || `${label} | Contenido · Noticiero Médico Ecuador`;
      const catDesc =
        matched?.seo_description?.trim() ||
        matched?.description?.trim() ||
        `Artículos, noticias clínicas y publicaciones de la sección ${label} en Noticiero Médico Ecuador.`;
      const catPath = `/contenido/categories/${encodeURIComponent(opts.categorySlug)}`;

      this.seo.setPageMeta({
        title: catTitle,
        description: catDesc,
        path: catPath,
        image: visiblePosts[0]?.cover_image_url,
        jsonLd: this.seo.buildCollectionPageSchema({
          name: label,
          description: catDesc,
          path: catPath,
          category: matched,
          posts: visiblePosts,
          breadcrumbs: [
            { name: 'Portada', path: '/' },
            { name: 'Contenido', path: '/contenido' },
            { name: label, path: catPath },
          ],
        }),
      });
    } else if (opts.tag) {
      const tagTitle = `Etiqueta: ${opts.tag} | Noticiero Médico Ecuador`;
      const tagDesc = `Publicaciones médicas relacionadas con la etiqueta ${opts.tag} en Noticiero Médico Ecuador.`;
      const tagPath = `/contenido/tags/${encodeURIComponent(opts.tag)}`;
      this.seo.setPageMeta({
        title: tagTitle,
        description: tagDesc,
        path: tagPath,
        image: visiblePosts[0]?.cover_image_url,
        jsonLd: this.seo.buildCollectionPageSchema({
          name: `Etiqueta: ${opts.tag}`,
          description: tagDesc,
          path: tagPath,
          posts: visiblePosts,
          breadcrumbs: [
            { name: 'Portada', path: '/' },
            { name: 'Contenido', path: '/contenido' },
            { name: `#${opts.tag}`, path: tagPath },
          ],
        }),
      });
    } else if (opts.query) {
      this.seo.setPageMeta({
        title: `Resultados para "${opts.query}" | Noticiero Médico Ecuador`,
        description: `Resultados de búsqueda para "${opts.query}" en Noticiero Médico Ecuador.`,
        path: '/contenido',
        noIndex: true,
        noFollow: false,
      });
    } else if (opts.currentEdition && effectiveYear && effectiveMonth) {
      const edTitle = `Edición Actual (${MONTH_NAMES_ES[effectiveMonth - 1]} ${effectiveYear}) | Noticiero Médico Ecuador`;
      this.seo.setPageMeta({
        title: edTitle,
        description: SITE_DEFAULT_DESCRIPTION,
        path: '/contenido',
        image: visiblePosts[0]?.cover_image_url,
        jsonLd: this.seo.buildCollectionPageSchema({
          name: edTitle,
          description: SITE_DEFAULT_DESCRIPTION,
          path: '/contenido',
          posts: visiblePosts,
          breadcrumbs: [
            { name: 'Portada', path: '/' },
            { name: 'Ediciones Anteriores', path: '/contenido' },
          ],
        }),
      });
    } else if (effectiveYear) {
      const periodSuffix = effectiveMonth
        ? `${MONTH_NAMES_ES[effectiveMonth - 1]} ${effectiveYear}`
        : `${effectiveYear}`;
      const archTitle = `Histórico ${periodSuffix} | Noticiero Médico Ecuador`;
      const archDesc = `Archivo editorial de publicaciones médicas de ${periodSuffix} en Noticiero Médico Ecuador.`;
      this.seo.setPageMeta({
        title: archTitle,
        description: archDesc,
        path: '/contenido',
        image: visiblePosts[0]?.cover_image_url,
        jsonLd: this.seo.buildCollectionPageSchema({
          name: archTitle,
          description: archDesc,
          path: '/contenido',
          posts: visiblePosts,
          breadcrumbs: [
            { name: 'Portada', path: '/' },
            { name: 'Ediciones Anteriores', path: '/contenido' },
          ],
        }),
      });
    } else {
      const defaultTitle = 'Ediciones Anteriores | Noticiero Médico Ecuador';
      const defaultDesc =
        'Explora todas las ediciones anteriores, secciones médicas y archivo histórico por mes y año de Noticiero Médico Ecuador.';
      this.seo.setPageMeta({
        title: defaultTitle,
        description: defaultDesc,
        path: '/contenido',
        image: visiblePosts[0]?.cover_image_url,
        jsonLd: this.seo.buildCollectionPageSchema({
          name: 'Ediciones Anteriores',
          description: defaultDesc,
          path: '/contenido',
          posts: visiblePosts,
          breadcrumbs: [
            { name: 'Portada', path: '/' },
            { name: 'Ediciones Anteriores', path: '/contenido' },
          ],
        }),
      });
    }
  }

  protected toggleAllSections(): void {
    this.allSectionsOpen.update((v) => !v);
  }

  protected selectCurrentEdition(): void {
    const commands = this.currentRouteCommands();
    void this.router.navigate(commands, {
      queryParams: {
        q: this.searchQuery() || null,
        edicion: 'actual',
        year: null,
        month: null,
        vista: null,
      },
    });
  }

  protected selectAllHistory(): void {
    const commands = this.currentRouteCommands();
    void this.router.navigate(commands, {
      queryParams: {
        q: this.searchQuery() || null,
        edicion: null,
        year: null,
        month: null,
        vista: null,
      },
    });
  }

  protected selectYear(year: number): void {
    const commands = this.currentRouteCommands();
    void this.router.navigate(commands, {
      queryParams: {
        q: this.searchQuery() || null,
        edicion: null,
        year,
        month: null,
        vista: null,
      },
    });
  }

  protected selectPeriod(year: number, month: number): void {
    const commands = this.currentRouteCommands();
    void this.router.navigate(commands, {
      queryParams: {
        q: this.searchQuery() || null,
        edicion: null,
        year,
        month,
        vista: null,
      },
    });
  }

  private currentRouteCommands(): string[] {
    const slug = this.activeCategorySlug();
    if (slug) return ['/contenido/categories', slug];
    const tag = this.activeTag();
    if (tag) return ['/contenido/tags', tag];
    return ['/contenido'];
  }

  protected async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.hasMore()) return;
    this.loadingMore.set(true);
    try {
      const page = await this.blogService.getPostsPage({
        categorySlug: this.activeCategorySlug() ?? undefined,
        tag: this.activeTag() ?? undefined,
        query: this.searchQuery() || undefined,
        year: this.activeYear() ?? undefined,
        month: this.activeMonth() ?? undefined,
        limit: LOAD_MORE_SIZE,
        offset: this.posts().length,
      });
      this.posts.update((curr) => {
        const existingIds = new Set(curr.map((p) => p.id));
        const fresh = page.items.filter((p) => !existingIds.has(p.id));
        return [...curr, ...fresh];
      });
      this.totalPosts.set(page.total);
    } finally {
      this.loadingMore.set(false);
    }
  }
}
