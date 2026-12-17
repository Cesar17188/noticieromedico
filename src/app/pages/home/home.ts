import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { BlogPost, Category } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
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

interface HomeSectionView {
  category: Category;
  posts: BlogPost[];
  theme: SectionTheme;
  themeVars: Record<string, string>;
  displayTitle: string;
  titleParts: SplitSectionTitle;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, DecimalPipe, EsDatePipe, StripHtmlPipe, SentenceCasePipe, PostMetaFooterComponent],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomeComponent {
  private readonly blogService = inject(BlogService);
  private readonly titleService = inject(Title);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly loading = signal(true);

  // Enlaces oficiales de redes sociales de Noticiero Médico (actualizar con URLs definitivas)
  protected readonly officialSocialLinks = {
    linkedin: 'https://www.linkedin.com',
    facebook: 'https://www.facebook.com',
    instagram: 'https://www.instagram.com',
  };
  protected readonly latestPosts = signal<BlogPost[]>([]);
  protected readonly pinnedHeroPost = signal<BlogPost | null>(null);
  protected readonly pinnedSecondaryHeroPost = signal<BlogPost | null>(null);
  protected readonly pinnedEvidencePosts = signal<BlogPost[]>([]);
  protected readonly latestEditorialPost = signal<BlogPost | null>(null);
  protected readonly mostReadLast30Days = signal<BlogPost[]>([]);
  protected readonly sections = signal<HomeSectionView[]>([]);
  protected readonly allCategories = signal<Category[]>([]);
  protected readonly allSectionsOpen = signal(false);

  // Bloques principales de la portada editorial (sin duplicar artículos entre bloques)
  protected readonly heroPost = computed<BlogPost | null>(() => {
    const pinned = this.pinnedHeroPost();
    if (pinned) return pinned;
    const all = this.latestPosts();
    if (all.length === 0) return null;
    return all.find((p) => p.is_featured) ?? all[0];
  });

  protected readonly secondaryHeroPost = computed<BlogPost | null>(() => {
    const heroId = this.heroPost()?.id;
    const pinnedSec = this.pinnedSecondaryHeroPost();
    if (pinnedSec && pinnedSec.id !== heroId) {
      return pinnedSec;
    }
    return this.latestPosts().find((p) => p.id !== heroId) ?? null;
  });

  protected readonly latestBriefs = computed<BlogPost[]>(() => {
    const topRead = this.mostReadLast30Days();
    if (topRead.length > 0) return topRead.slice(0, 3);

    const excluded = new Set<string>(
      [this.heroPost()?.id, this.secondaryHeroPost()?.id].filter(Boolean) as string[],
    );
    return this.latestPosts()
      .filter((p) => !excluded.has(p.id))
      .slice(0, 3);
  });

  protected readonly editorialSpotlight = computed<BlogPost | null>(() => {
    const latestEd = this.latestEditorialPost();
    if (latestEd) return latestEd;

    const editorialSection = this.sections().find((s) =>
      /editorial/i.test(`${s.category.slug} ${s.category.name}`),
    );
    if (editorialSection?.posts[0]) return editorialSection.posts[0];

    const fromLatest = this.latestPosts().find((p) =>
      /editorial/i.test(`${p.category.slug} ${p.category.name}`),
    );
    return fromLatest ?? this.latestPosts()[0] ?? null;
  });

  protected readonly evidenceCards = computed<BlogPost[]>(() => {
    const pinned = this.pinnedEvidencePosts().slice(0, 2);
    if (pinned.length >= 2) return pinned;

    const used = new Set<string>(
      [
        this.heroPost()?.id,
        this.secondaryHeroPost()?.id,
        ...this.latestBriefs().map((p) => p.id),
        this.editorialSpotlight()?.id,
        ...pinned.map((p) => p.id),
      ].filter(Boolean) as string[],
    );

    const extra: BlogPost[] = [...pinned];
    for (const p of this.latestPosts()) {
      if (!used.has(p.id)) {
        used.add(p.id);
        extra.push(p);
        if (extra.length >= 2) return extra;
      }
    }

    for (const sec of this.sections()) {
      for (const p of sec.posts) {
        if (!used.has(p.id)) {
          used.add(p.id);
          extra.push(p);
          if (extra.length >= 2) return extra;
        }
      }
    }
    return extra.slice(0, 2);
  });

  constructor() {
    void this.blogService.recordPageVisit('/');

    effect(() => {
      const s = this.settings();
      this.titleService.setTitle(`${s.site_name} | ${s.tagline}`);
    });

    effect(() => {
      // Se recarga automáticamente si el admin modifica categorías, orden o destacados
      this.blogService.catalogRevision();
      void this.loadHomeSections();
    });
  }

  private async loadHomeSections(): Promise<void> {
    this.loading.set(true);
    try {
      const [
        pinnedHero,
        pinnedSecondary,
        pinnedEvidence,
        editorialRecent,
        latest,
        topRead30,
        categories,
      ] = await Promise.all([
        this.blogService.getHeroPost(),
        this.blogService.getHeroSecondaryPost(),
        this.blogService.getEvidencePosts(),
        this.blogService.getPosts({ categorySlug: 'editorial', limit: 1 }),
        this.blogService.getPosts({ limit: 14 }),
        this.blogService.getMostReadPostsLast30Days(3),
        this.blogService.getCategories(),
      ]);

      this.pinnedHeroPost.set(pinnedHero);
      this.pinnedSecondaryHeroPost.set(pinnedSecondary);
      this.pinnedEvidencePosts.set(pinnedEvidence);
      this.latestEditorialPost.set(editorialRecent[0] ?? null);
      this.latestPosts.set(latest);
      this.mostReadLast30Days.set(topRead30);
      this.allCategories.set(categories);

      const visibleCategories = categories.filter((c) => c.show_on_home);
      const loaded = await Promise.all(
        visibleCategories.map(async (category) => {
          const theme = resolveSectionTheme(category);
          const displayTitle = resolveSectionDisplayTitle(category);
          return {
            category,
            posts: await this.blogService.getPostsForHomeSection(category),
            theme,
            themeVars: buildSectionThemeVars(category),
            displayTitle,
            titleParts: splitSectionTitle(displayTitle, theme.twoToneTitle),
          };
        }),
      );

      this.sections.set(loaded);
    } finally {
      this.loading.set(false);
    }
  }

  protected getCategoryAccentColor(category?: Partial<Category> | null): string {
    return resolveSectionTheme(category).accentColor;
  }

  protected getCategoryDisplayLabel(category?: Partial<Category> | null): string {
    return resolveSectionDisplayTitle(category);
  }

  protected getCategoryThemeVars(category?: Partial<Category> | null): Record<string, string> {
    return buildSectionThemeVars(category);
  }

  protected toggleAllSections(): void {
    this.allSectionsOpen.update((v) => !v);
  }
}
