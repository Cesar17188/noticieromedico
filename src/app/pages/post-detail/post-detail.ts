import { DecimalPipe, DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, Meta, SafeHtml, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BlogCategoryNavComponent } from '../../components/blog-category-nav/blog-category-nav';
import { PostCardComponent } from '../../components/post-card/post-card';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { BlogPost, Category, PostComment, hasAssignedCategory } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
import {
  SentenceCasePipe,
  normalizeHtmlSentenceCase,
  toSpanishSentenceCase,
} from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe, stripHtml } from '../../pipes/strip-html.pipe';
import { AnalyticsService } from '../../services/analytics.service';
import { BlogService } from '../../services/blog.service';
import { SupabaseService } from '../../services/supabase.service';
import { formatArticleContentHtml } from '../../utils/article-format.util';
import { enhanceProsePersonImages } from '../../utils/person-framing.util';
import {
  SectionTheme,
  SplitSectionTitle,
  buildSectionThemeVars,
  resolveSectionDisplayTitle,
  resolveSectionTheme,
  splitSectionTitle,
} from '../../utils/section-theme';

interface VisibleSectionShowcase {
  category: Category;
  posts: BlogPost[];
  theme: SectionTheme;
  themeVars: Record<string, string>;
  displayTitle: string;
  titleParts: SplitSectionTitle;
}

@Component({
  selector: 'app-post-detail',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    DecimalPipe,
    EsDatePipe,
    SentenceCasePipe,
    StripHtmlPipe,
    BlogCategoryNavComponent,
    PostCardComponent,
    PostMetaFooterComponent,
    SmartImageDirective,
  ],
  templateUrl: './post-detail.html',
  styleUrl: './post-detail.scss',
})
export class PostDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly analytics = inject(AnalyticsService);
  private readonly blogService = inject(BlogService);
  protected readonly supabase = inject(SupabaseService);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly post = signal<BlogPost | null>(null);
  protected readonly relatedPosts = signal<BlogPost[]>([]);
  protected readonly recentPosts = signal<BlogPost[]>([]);
  protected readonly visibleSectionsShowcase = signal<VisibleSectionShowcase[]>([]);
  protected readonly comments = signal<PostComment[]>([]);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  protected readonly moreMenuOpen = signal(false);
  protected readonly linkCopied = signal(false);
  protected readonly lightboxOpen = signal(false);
  protected readonly lightboxSrc = signal('');
  protected readonly heroImagePortrait = signal(false);
  protected readonly postBodyEl = viewChild<ElementRef<HTMLElement>>('postBody');

  constructor() {
    effect(() => {
      const article = this.post();
      const bodyRef = this.postBodyEl();
      if (!article || !bodyRef) return;
      setTimeout(() => {
        enhanceProsePersonImages(bodyRef.nativeElement, article.category.slug);
      }, 0);
    });
  }

  // Estado del formulario de comentarios
  protected readonly commentAuthor = signal('');
  protected readonly commentEmail = signal('');
  protected readonly commentContent = signal('');
  protected readonly submittingComment = signal(false);
  protected readonly commentSuccess = signal('');

  protected readonly categoryTheme = computed(() =>
    resolveSectionTheme(this.post()?.category),
  );

  protected readonly categoryThemeVars = computed<Record<string, string>>(() =>
    buildSectionThemeVars(this.post()?.category),
  );

  protected readonly hasCategory = computed<boolean>(() =>
    hasAssignedCategory(this.post()?.category),
  );

  protected readonly categoryDisplayName = computed<string>(() =>
    resolveSectionDisplayTitle(this.post()?.category),
  );

  protected readonly isThreeColumnArticle = computed<boolean>(() => {
    const p = this.post();
    if (!p) return false;
    const normTitle = stripHtml(p.title || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const normSlug = (p.slug || '').toLowerCase();
    return (
      normTitle.includes('las noticias que nos unieron') ||
      normSlug.includes('las-noticias-que-nos-unieron')
    );
  });

  protected readonly safeTitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(normalizeHtmlSentenceCase(this.post()?.title ?? '')),
  );

  protected readonly safeSubtitleHtml = computed<SafeHtml>(() =>
    this.sanitizer.bypassSecurityTrustHtml(normalizeHtmlSentenceCase(this.post()?.subtitle ?? '')),
  );

  protected readonly safeContentHtml = computed<SafeHtml>(() => {
    const html = formatArticleContentHtml(this.post()?.content_html ?? '');
    return this.sanitizer.bypassSecurityTrustHtml(html);
  });

  /**
   * En Wix Blog la portada suele coincidir con la primera imagen dentro del cuerpo del artículo.
   * Si `cover_image_url` ya aparece dentro de `content_html`, evitamos mostrarla duplicada arriba.
   */
  protected readonly showHeroImage = computed<boolean>(() => {
    const p = this.post();
    if (!p?.cover_image_url) return false;
    return !this.isImageInHtml(p.cover_image_url, p.content_html || '');
  });

  protected readonly postTypographyStyle = computed<Record<string, string>>(() => {
    const p = this.post();
    const s = this.settings();
    return {
      '--post-title-font': p?.title_font_family || s.default_title_font,
      '--post-body-font': p?.body_font_family || s.default_body_font,
      '--post-title-size': `${p?.title_font_size || s.default_title_size || 40}px`,
      '--post-subtitle-size': `${p?.subtitle_font_size || s.default_subtitle_size || 18}px`,
      '--post-body-size': `${p?.body_font_size || s.default_body_size || 18}px`,
    };
  });

  ngOnInit(): void {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const slug = params.get('slug');
        if (slug) {
          void this.loadPost(slug);
        }
      });
  }

  ngOnDestroy(): void {
    this.analytics.endCurrentVisit();
    this.metaService.updateTag({
      name: 'robots',
      content: 'index, follow, max-image-preview:large',
    });
  }

  private async loadPost(slug: string): Promise<void> {
    this.analytics.endCurrentVisit();
    this.loading.set(true);
    this.notFound.set(false);
    this.moreMenuOpen.set(false);
    this.lightboxOpen.set(false);
    this.heroImagePortrait.set(false);
    window.scrollTo({ top: 0, behavior: 'instant' });

    const found = await this.blogService.getPostBySlug(slug);
    if (!found) {
      this.post.set(null);
      this.notFound.set(true);
      this.loading.set(false);
      this.titleService.setTitle(`Entrada no encontrada | ${this.settings().site_name}`);
      return;
    }

    this.post.set(found);
    this.applySeoMetadata(found);

    const showVisibleSections = this.isThreeColumnArticle();

    if (showVisibleSections) {
      const [sectionsShowcase, postComments, updatedViews] = await Promise.all([
        this.loadVisibleSectionsTopYear(found.id),
        this.blogService.getComments(found.id),
        this.blogService.incrementViews(found),
        this.analytics.trackPostVisit(`/post/${found.slug}`, found.id),
      ]);

      this.relatedPosts.set([]);
      this.recentPosts.set([]);
      this.visibleSectionsShowcase.set(sectionsShowcase);
      this.comments.set(postComments);
      this.post.update((p) =>
        p ? { ...p, views_count: updatedViews, comments_count: postComments.length } : null,
      );
      this.loading.set(false);
      return;
    }

    const [related, recent, postComments, updatedViews] = await Promise.all([
      this.blogService.getRelatedPostsByTags(found, 3),
      this.blogService.getRecentPosts(found.slug, 3),
      this.blogService.getComments(found.id),
      this.blogService.incrementViews(found),
      this.analytics.trackPostVisit(`/post/${found.slug}`, found.id),
    ]);

    this.visibleSectionsShowcase.set([]);
    this.relatedPosts.set(related);
    this.recentPosts.set(recent);
    this.comments.set(postComments);
    this.post.update((p) =>
      p ? { ...p, views_count: updatedViews, comments_count: postComments.length } : null,
    );
    this.loading.set(false);
  }

  protected getCategoryDisplayLabel(category?: Partial<Category> | null): string {
    return resolveSectionDisplayTitle(category);
  }

  private async loadVisibleSectionsTopYear(excludePostId: string): Promise<VisibleSectionShowcase[]> {
    const categories = await this.blogService.getCategories(true);
    const visibleCategories = categories.filter((c) => c.show_on_home);

    let specialInserted = false;
    const targets: { category: Category; aggregateSpecials: boolean }[] = [];

    for (const cat of visibleCategories) {
      if (this.blogService.isSpecialCategory(cat)) {
        if (!specialInserted) {
          specialInserted = true;
          const existingSpecialRoot = categories.find((c) => c.slug === 'especiales');
          const consolidatedCategory: Category = existingSpecialRoot
            ? {
                ...existingSpecialRoot,
                name: 'Especiales',
                slug: 'especiales',
                is_special: true,
                home_layout: 'special',
                section_subtitle: undefined,
              }
            : {
                ...cat,
                id: 'virtual-especiales',
                name: 'Especiales',
                slug: 'especiales',
                is_special: true,
                home_layout: 'special',
                section_subtitle: undefined,
              };
          targets.push({ category: consolidatedCategory, aggregateSpecials: true });
        }
      } else {
        targets.push({ category: cat, aggregateSpecials: false });
      }
    }

    const built = await Promise.all(
      targets.map(async ({ category, aggregateSpecials }) => {
        const theme = resolveSectionTheme(category);
        const displayTitle = resolveSectionDisplayTitle(category);
        let posts = aggregateSpecials
          ? await this.blogService.getTopViewedPostsForSpecialCategories(4, { withinYear: true })
          : await this.blogService.getTopViewedPostsByCategoryInYear(category, 4);

        posts = posts.filter((p) => p.id !== excludePostId).slice(0, 3);

        return {
          category,
          posts,
          theme,
          themeVars: buildSectionThemeVars(category),
          displayTitle,
          titleParts: splitSectionTitle(displayTitle, theme.twoToneTitle),
        };
      }),
    );

    return built.filter((s) => s.posts.length > 0);
  }

  private applySeoMetadata(post: BlogPost): void {
    const siteName = this.settings().site_name;
    const plainTitle = toSpanishSentenceCase(stripHtml(post.title));
    const seoTitle = post.seo_title?.trim() || `${plainTitle} | ${siteName}`;
    const seoDesc = post.seo_description?.trim() || post.excerpt;
    const seoKeywords = post.seo_keywords?.trim() || post.tags.join(', ');
    const rawOgImage = post.seo_og_image_url?.trim() || post.cover_image_url?.trim() || '';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.noticieromedico.com';
    const ogImage = rawOgImage
      ? /^https?:\/\//i.test(rawOgImage)
        ? rawOgImage
        : `${origin}${rawOgImage.startsWith('/') ? rawOgImage : `/${rawOgImage}`}`
      : `${origin}/images/posts/og-hero.jpg`;
    const shareUrl = this.currentUrl || `${origin}/post/${encodeURIComponent(post.slug)}`;

    this.titleService.setTitle(seoTitle);
    this.metaService.updateTag({ name: 'description', content: seoDesc });
    this.metaService.updateTag({ name: 'keywords', content: seoKeywords });
    this.metaService.updateTag({
      name: 'robots',
      content: post.seo_no_index ? 'noindex, nofollow' : 'index, follow, max-image-preview:large',
    });
    this.metaService.updateTag({ property: 'og:site_name', content: siteName });
    this.metaService.updateTag({ property: 'og:url', content: shareUrl });
    this.metaService.updateTag({ property: 'og:title', content: seoTitle });
    this.metaService.updateTag({ property: 'og:description', content: seoDesc });
    this.metaService.updateTag({ property: 'og:type', content: 'article' });
    this.metaService.updateTag({ property: 'og:image', content: ogImage });
    this.metaService.updateTag({ property: 'og:image:secure_url', content: ogImage });
    this.metaService.updateTag({ property: 'og:image:alt', content: plainTitle });
    this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.metaService.updateTag({ name: 'twitter:title', content: seoTitle });
    this.metaService.updateTag({ name: 'twitter:description', content: seoDesc });
    this.metaService.updateTag({ name: 'twitter:image', content: ogImage });

    // URL canónica
    let canonical = this.document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (post.seo_canonical_url?.trim()) {
      if (!canonical) {
        canonical = this.document.createElement('link');
        canonical.setAttribute('rel', 'canonical');
        this.document.head.appendChild(canonical);
      }
      canonical.setAttribute('href', post.seo_canonical_url.trim());
    } else if (canonical) {
      canonical.remove();
    }
  }

  protected isLiked(): boolean {
    const p = this.post();
    return p ? this.blogService.isLiked(p.id) : false;
  }

  protected isSaved(): boolean {
    const p = this.post();
    return p ? this.blogService.isSaved(p.id) : false;
  }

  protected async onToggleLike(): Promise<void> {
    const p = this.post();
    if (!p) return;
    const res = await this.blogService.toggleLike(p);
    this.post.update((curr) => (curr ? { ...curr, likes_count: res.likesCount } : null));
  }

  protected onToggleSave(): void {
    const p = this.post();
    if (!p) return;
    this.blogService.toggleSave(p.id);
  }

  @HostListener('document:click')
  protected onDocumentClick(): void {
    if (this.moreMenuOpen()) {
      this.moreMenuOpen.set(false);
    }
  }

  protected toggleMoreMenu(): void {
    this.moreMenuOpen.update((v) => !v);
  }

  protected get currentUrl(): string {
    if (typeof window === 'undefined') return '';
    const slug = this.post()?.slug?.trim();
    if (slug) {
      return `${window.location.origin}/post/${encodeURIComponent(slug)}`;
    }
    return window.location.href;
  }

  protected getShareUrl(network: 'facebook' | 'x' | 'linkedin' | 'whatsapp'): string {
    const shareUrl = this.currentUrl;
    const title = toSpanishSentenceCase(stripHtml(this.post()?.title ?? ''));
    const encodedUrl = encodeURIComponent(shareUrl);
    const encodedTitle = encodeURIComponent(title);

    switch (network) {
      case 'whatsapp':
        return `https://api.whatsapp.com/send?text=${encodeURIComponent(`${title} — ${shareUrl}`)}`;
      case 'facebook':
        return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedTitle}`;
      case 'linkedin':
        return `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
      case 'x':
        return `https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`;
    }
  }

  protected shareTo(network: 'facebook' | 'x' | 'linkedin' | 'whatsapp'): void {
    const targetUrl = this.getShareUrl(network);
    if (!targetUrl) return;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    this.moreMenuOpen.set(false);
  }

  protected async copyLink(): Promise<void> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(this.currentUrl);
      } else {
        const tmp = this.document.createElement('textarea');
        tmp.value = this.currentUrl;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        this.document.body.appendChild(tmp);
        tmp.select();
        this.document.execCommand('copy');
        tmp.remove();
      }
      this.linkCopied.set(true);
      setTimeout(() => {
        this.linkCopied.set(false);
        this.moreMenuOpen.set(false);
      }, 1100);
    } catch {
      this.moreMenuOpen.set(false);
    }
  }

  protected printPost(): void {
    this.moreMenuOpen.set(false);
    window.print();
  }

  protected onHeroImageLoad(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    // Para fotos verticales, enfoca el recorte cover hacia el tercio superior (rostros/sujetos)
    this.heroImagePortrait.set(img.naturalHeight > img.naturalWidth);
  }

  protected openLightbox(src: string): void {
    this.lightboxSrc.set(src);
    this.lightboxOpen.set(true);
  }

  protected onBodyClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (target?.tagName === 'IMG') {
      const src = (target as HTMLImageElement).src;
      if (src) this.openLightbox(src);
    }
  }

  private isImageInHtml(imageUrl: string, html: string): boolean {
    if (!imageUrl || !html) return false;
    const cleanTarget = imageUrl.split('?')[0].trim();
    if (html.includes(cleanTarget)) return true;

    const targetFile = cleanTarget.split('/').pop()?.toLowerCase();
    if (!targetFile || targetFile === 'og-hero.jpg') return false;

    const imgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
    let match: RegExpExecArray | null;
    while ((match = imgRegex.exec(html)) !== null) {
      const bodyFile = match[1].split('?')[0].split('/').pop()?.toLowerCase();
      if (bodyFile && bodyFile === targetFile) {
        return true;
      }
    }
    return false;
  }

  protected scrollToComments(): void {
    document.getElementById('comentarios')?.scrollIntoView({ behavior: 'smooth' });
  }

  protected getInitials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
  }

  protected async submitComment(): Promise<void> {
    const p = this.post();
    if (!p || !this.commentAuthor().trim() || !this.commentContent().trim()) return;

    this.submittingComment.set(true);
    try {
      const created = await this.blogService.addComment(
        p.id,
        this.commentAuthor(),
        this.commentEmail(),
        this.commentContent(),
      );
      this.comments.update((list) => [created, ...list]);
      this.post.update((curr) =>
        curr ? { ...curr, comments_count: curr.comments_count + 1 } : null,
      );
      this.commentAuthor.set('');
      this.commentEmail.set('');
      this.commentContent.set('');
      this.commentSuccess.set('Tu comentario ha sido publicado.');
      setTimeout(() => this.commentSuccess.set(''), 4000);
    } finally {
      this.submittingComment.set(false);
    }
  }
}
