import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { combineLatest } from 'rxjs';
import { BlogCategoryNavComponent } from '../../components/blog-category-nav/blog-category-nav';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { BlogPost, Category } from '../../models/blog.models';
import { SentenceCasePipe } from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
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

// 3 noticias principales grandes + 12 publicaciones anteriores compactas (4 filas completas de 3)
const INITIAL_PAGE_SIZE = 15;
const LOAD_MORE_SIZE = 12;

@Component({
  selector: 'app-blog-feed',
  standalone: true,
  imports: [
    RouterLink,
    BlogCategoryNavComponent,
    PostMetaFooterComponent,
    StripHtmlPipe,
    SentenceCasePipe,
  ],
  templateUrl: './blog-feed.html',
  styleUrl: './blog-feed.scss',
})
export class BlogFeedComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly blogService = inject(BlogService);
  private readonly titleService = inject(Title);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly posts = signal<BlogPost[]>([]);
  protected readonly totalPosts = signal(0);
  protected readonly categories = signal<Category[]>([]);
  protected readonly popularTags = signal<{ name: string; count: number }[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadingMore = signal(false);

  protected readonly activeCategorySlug = signal<string | null>(null);
  protected readonly activeTag = signal<string | null>(null);
  protected readonly searchQuery = signal<string>('');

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

  protected readonly sectionDisplayTitle = computed<string>(() => {
    const cat = this.activeCategory();
    if (cat) {
      return resolveSectionDisplayTitle(cat);
    }
    return 'Ediciones Anteriores';
  });

  protected readonly sectionTitleParts = computed<SplitSectionTitle>(() =>
    splitSectionTitle(this.sectionDisplayTitle(), this.sectionTheme().twoToneTitle),
  );

  /**
   * Lista deduplicada de temas específicos dentro de Especiales (priorizando las categorías
   * temáticas con mayor visibilidad en portada, como "Día Mundial de la Diabetes").
   */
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

  // Ordena priorizando entradas fijadas como destacadas en /admin (si existen en esta sección)
  protected readonly orderedPosts = computed<BlogPost[]>(() => {
    const all = this.posts();
    const pinnedIds = this.activeCategory()?.featured_post_ids ?? [];
    if (pinnedIds.length === 0 || this.searchQuery()) {
      return all;
    }
    const byId = new Map(all.map((p) => [p.id, p]));
    const pinned = pinnedIds
      .map((id) => byId.get(id))
      .filter((p): p is BlogPost => Boolean(p));
    const pinnedSet = new Set(pinned.map((p) => p.id));
    return [...pinned, ...all.filter((p) => !pinnedSet.has(p.id))];
  });

  // 3 noticias principales del mes en formato grande
  protected readonly featuredLead = computed<BlogPost | null>(
    () => this.orderedPosts()[0] ?? null,
  );
  protected readonly featuredPair = computed<BlogPost[]>(() =>
    this.orderedPosts().slice(1, 3),
  );

  // Publicaciones anteriores más pequeñas en 3 columnas debajo
  protected readonly archivePosts = computed<BlogPost[]>(() =>
    this.orderedPosts().slice(3),
  );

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

        this.activeCategorySlug.set(categorySlug);
        this.activeTag.set(tag);
        this.searchQuery.set(q);
        void this.loadFirstPage(categorySlug ?? undefined, tag ?? undefined, q || undefined);
      });
  }

  private async loadFirstPage(categorySlug?: string, tag?: string, query?: string): Promise<void> {
    this.loading.set(true);
    const page = await this.blogService.getPostsPage({
      categorySlug,
      tag,
      query,
      limit: INITIAL_PAGE_SIZE,
      offset: 0,
    });
    this.posts.set(page.items);
    this.totalPosts.set(page.total);
    this.loading.set(false);

    if (categorySlug) {
      const cats =
        this.categories().length > 0 ? this.categories() : await this.blogService.getCategories();
      const matched = cats.find((c) => c.slug === categorySlug);
      const label = matched
        ? resolveSectionDisplayTitle(matched)
        : categorySlug === 'especiales'
          ? 'Especiales'
          : categorySlug;
      this.titleService.setTitle(
        `${label} | Contenido · Noticiero Médico Ecuador`,
      );
    } else if (tag) {
      this.titleService.setTitle(`Etiqueta: ${tag} | Noticiero Médico Ecuador`);
    } else if (query) {
      this.titleService.setTitle(`Resultados para "${query}" | Noticiero Médico Ecuador`);
    } else {
      this.titleService.setTitle('Contenido | Noticiero Médico Ecuador');
    }
  }

  protected async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.hasMore()) return;
    this.loadingMore.set(true);
    try {
      const page = await this.blogService.getPostsPage({
        categorySlug: this.activeCategorySlug() ?? undefined,
        tag: this.activeTag() ?? undefined,
        query: this.searchQuery() || undefined,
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
