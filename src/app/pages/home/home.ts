import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { BlogPost, Category } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
import { StripHtmlPipe } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';

interface HomeSectionView {
  category: Category;
  posts: BlogPost[];
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, DecimalPipe, EsDatePipe, StripHtmlPipe],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomeComponent {
  private readonly blogService = inject(BlogService);
  private readonly titleService = inject(Title);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly loading = signal(true);
  protected readonly latestPosts = signal<BlogPost[]>([]);
  protected readonly pinnedHeroPost = signal<BlogPost | null>(null);
  protected readonly pinnedSecondaryHeroPost = signal<BlogPost | null>(null);
  protected readonly mostReadLast30Days = signal<BlogPost[]>([]);
  protected readonly sections = signal<HomeSectionView[]>([]);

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
    const used = new Set<string>(
      [
        this.heroPost()?.id,
        this.secondaryHeroPost()?.id,
        ...this.latestBriefs().map((p) => p.id),
      ].filter(Boolean) as string[],
    );

    const editorialSection = this.sections().find((s) =>
      /editorial|opini/i.test(`${s.category.slug} ${s.category.name}`),
    );
    const fromSection = editorialSection?.posts.find((p) => !used.has(p.id));
    if (fromSection) return fromSection;

    const fromLatest = this.latestPosts().find(
      (p) => !used.has(p.id) && /editorial|opini/i.test(`${p.category.slug} ${p.category.name}`),
    );
    if (fromLatest) return fromLatest;

    const remaining = this.latestPosts().filter((p) => !used.has(p.id));
    return remaining[2] ?? remaining[0] ?? this.heroPost();
  });

  protected readonly evidenceCards = computed<BlogPost[]>(() => {
    const used = new Set<string>(
      [
        this.heroPost()?.id,
        this.secondaryHeroPost()?.id,
        ...this.latestBriefs().map((p) => p.id),
        this.editorialSpotlight()?.id,
      ].filter(Boolean) as string[],
    );
    const candidates = this.latestPosts().filter((p) => !used.has(p.id));
    if (candidates.length >= 2) return candidates.slice(0, 2);

    // Completar desde secciones cargadas si hubiera pocos posts recientes distintos
    const extra: BlogPost[] = [...candidates];
    for (const sec of this.sections()) {
      for (const p of sec.posts) {
        if (!used.has(p.id) && !extra.some((e) => e.id === p.id)) {
          extra.push(p);
          if (extra.length >= 2) return extra;
        }
      }
    }
    return extra.slice(0, 2);
  });

  protected readonly monthlyIntroTitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.settings().monthly_intro_title || ''),
  );

  protected readonly monthlyIntroSubtitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(this.settings().monthly_intro_subtitle || ''),
  );

  protected readonly monthlyIntroColumns = computed<SafeHtml[]>(() => {
    const s = this.settings();
    const count = s.monthly_intro_columns === 2 ? 2 : 3;
    const raw = Array.isArray(s.monthly_intro_body) ? s.monthly_intro_body : [];
    return raw.slice(0, count).map((html) => this.sanitizer.bypassSecurityTrustHtml(html || ''));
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
      const [pinnedHero, pinnedSecondary, latest, topRead30, categories] = await Promise.all([
        this.blogService.getHeroPost(),
        this.blogService.getHeroSecondaryPost(),
        this.blogService.getPosts({ limit: 14 }),
        this.blogService.getMostReadPostsLast30Days(3),
        this.blogService.getCategories(),
      ]);

      this.pinnedHeroPost.set(pinnedHero);
      this.pinnedSecondaryHeroPost.set(pinnedSecondary);
      this.latestPosts.set(latest);
      this.mostReadLast30Days.set(topRead30);

      const visibleCategories = categories.filter((c) => c.show_on_home);
      const loaded = await Promise.all(
        visibleCategories.map(async (category) => ({
          category,
          posts: await this.blogService.getPostsForHomeSection(category),
        })),
      );

      this.sections.set(loaded.filter((sec) => sec.posts.length > 0));
    } finally {
      this.loading.set(false);
    }
  }
}
