import { DecimalPipe, DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, OnDestroy, OnInit, computed, effect, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, Meta, SafeHtml, Title } from '@angular/platform-browser';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BlogCategoryNavComponent } from '../../components/blog-category-nav/blog-category-nav';
import { PostCardComponent } from '../../components/post-card/post-card';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { BlogPost, PostComment } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
import {
  normalizeHtmlSentenceCase,
  toSpanishSentenceCase,
} from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe, stripHtml } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
import { SupabaseService } from '../../services/supabase.service';
import { formatArticleContentHtml } from '../../utils/article-format.util';
import { enhanceProsePersonImages } from '../../utils/person-framing.util';
import {
  buildSectionThemeVars,
  resolveSectionDisplayTitle,
  resolveSectionTheme,
} from '../../utils/section-theme';

@Component({
  selector: 'app-post-detail',
  standalone: true,
  imports: [
    RouterLink,
    FormsModule,
    DecimalPipe,
    EsDatePipe,
    StripHtmlPipe,
    BlogCategoryNavComponent,
    PostCardComponent,
    SmartImageDirective,
  ],
  templateUrl: './post-detail.html',
  styleUrl: './post-detail.scss',
})
export class PostDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly blogService = inject(BlogService);
  protected readonly supabase = inject(SupabaseService);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  private activeVisitId: string | null = null;
  private visitStartedAt = 0;

  protected readonly settings = this.blogService.siteSettings;
  protected readonly post = signal<BlogPost | null>(null);
  protected readonly relatedPosts = signal<BlogPost[]>([]);
  protected readonly recentPosts = signal<BlogPost[]>([]);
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

  protected readonly categoryDisplayName = computed<string>(() =>
    resolveSectionDisplayTitle(this.post()?.category),
  );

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
    this.flushReadDuration();
  }

  private flushReadDuration(): void {
    if (this.activeVisitId && this.visitStartedAt > 0) {
      const elapsedSec = Math.round((Date.now() - this.visitStartedAt) / 1000);
      void this.blogService.updateVisitReadDuration(this.activeVisitId, elapsedSec);
    }
    this.activeVisitId = null;
    this.visitStartedAt = 0;
  }

  private async loadPost(slug: string): Promise<void> {
    this.flushReadDuration();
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

    const [related, recent, postComments, updatedViews, visitId] = await Promise.all([
      this.blogService.getRelatedPostsByTags(found, 3),
      this.blogService.getRecentPosts(found.slug, 3),
      this.blogService.getComments(found.id),
      this.blogService.incrementViews(found),
      this.blogService.recordPageVisit(`/post/${found.slug}`, found.id),
    ]);

    this.activeVisitId = visitId;
    this.visitStartedAt = Date.now();
    this.relatedPosts.set(related);
    this.recentPosts.set(recent);
    this.comments.set(postComments);
    this.post.update((p) =>
      p ? { ...p, views_count: updatedViews, comments_count: postComments.length } : null,
    );
    this.loading.set(false);
  }

  private applySeoMetadata(post: BlogPost): void {
    const siteName = this.settings().site_name;
    const plainTitle = toSpanishSentenceCase(stripHtml(post.title));
    const seoTitle = post.seo_title?.trim() || `${plainTitle} | ${siteName}`;
    const seoDesc = post.seo_description?.trim() || post.excerpt;
    const seoKeywords = post.seo_keywords?.trim() || post.tags.join(', ');
    const ogImage = post.seo_og_image_url?.trim() || post.cover_image_url;

    this.titleService.setTitle(seoTitle);
    this.metaService.updateTag({ name: 'description', content: seoDesc });
    this.metaService.updateTag({ name: 'keywords', content: seoKeywords });
    this.metaService.updateTag({
      name: 'robots',
      content: post.seo_no_index ? 'noindex, nofollow' : 'index, follow',
    });
    this.metaService.updateTag({ property: 'og:title', content: seoTitle });
    this.metaService.updateTag({ property: 'og:description', content: seoDesc });
    this.metaService.updateTag({ property: 'og:type', content: 'article' });
    if (ogImage) {
      this.metaService.updateTag({ property: 'og:image', content: ogImage });
    }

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

  protected toggleMoreMenu(): void {
    this.moreMenuOpen.update((v) => !v);
  }

  protected get currentUrl(): string {
    return typeof window !== 'undefined' ? window.location.href : '';
  }

  protected shareTo(network: 'facebook' | 'x' | 'linkedin' | 'whatsapp'): void {
    const p = this.post();
    if (!p) return;
    const url = encodeURIComponent(this.currentUrl);
    const text = encodeURIComponent(stripHtml(p.title));
    const urls: Record<string, string> = {
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
      x: `https://twitter.com/intent/tweet?url=${url}&text=${text}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`,
      whatsapp: `https://wa.me/?text=${text}%20${url}`,
    };
    window.open(urls[network], '_blank', 'noopener,noreferrer,width=640,height=520');
    this.moreMenuOpen.set(false);
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.currentUrl);
      this.linkCopied.set(true);
      this.moreMenuOpen.set(false);
      setTimeout(() => this.linkCopied.set(false), 2600);
    } catch {
      // Fallback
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
