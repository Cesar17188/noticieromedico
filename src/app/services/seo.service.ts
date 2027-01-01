import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { BlogPost, Category } from '../models/blog.models';
import { stripHtml } from '../pipes/strip-html.pipe';
import { toSpanishSentenceCase } from '../pipes/sentence-case.pipe';

export const SITE_CANONICAL_ORIGIN = 'https://www.noticieromedico.com';
export const SITE_DEFAULT_NAME = 'Noticiero Médico Ecuador';
export const SITE_DEFAULT_DESCRIPTION =
  'Primera revista ecuatoriana dedicada a la salud y ciencia médica. Artículos científicos, actualidad clínica, salud mental, endocrinología y gremiales.';
export const SITE_LOGO_URL =
  'https://srkehxxouhdudyiazsxt.supabase.co/storage/v1/object/public/system/Noticiero_Medico_logotipo_horizontal_sinFondo.png';
export const SITE_DEFAULT_OG_IMAGE = `${SITE_CANONICAL_ORIGIN}/images/posts/og-hero.jpg`;
export const SITE_SAME_AS = [
  'https://www.linkedin.com/company/noticiero-m%C3%A9dico-ecuador/posts/?viewAsMember=true',
  'https://www.facebook.com/NoticieroMedico?locale=es_LA',
  'https://www.instagram.com/noticieromedico_ec/',
];

const JSONLD_SCRIPT_ID = 'nm-route-jsonld';

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface PageSeoConfig {
  title: string;
  description?: string;
  keywords?: string;
  path?: string;
  canonicalUrl?: string;
  image?: string;
  imageAlt?: string;
  type?: 'website' | 'article';
  noIndex?: boolean;
  noFollow?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
  section?: string;
  author?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

@Injectable({
  providedIn: 'root',
})
export class SeoService {
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly document = inject(DOCUMENT);

  get origin(): string {
    if (typeof window !== 'undefined' && window.location?.origin) {
      const curr = window.location.origin;
      // En producción o preview preferir el dominio canónico oficial para canonical y JSON-LD
      if (/noticieromedico\.com/i.test(curr)) {
        return SITE_CANONICAL_ORIGIN;
      }
      return curr;
    }
    return SITE_CANONICAL_ORIGIN;
  }

  resolveAbsoluteUrl(rawUrl: string | null | undefined, fallback = SITE_DEFAULT_OG_IMAGE): string {
    const clean = (rawUrl ?? '').trim();
    if (!clean) return fallback;
    if (/^https?:\/\//i.test(clean)) return clean;
    if (clean.startsWith('//')) return `https:${clean}`;
    return `${SITE_CANONICAL_ORIGIN}${clean.startsWith('/') ? clean : `/${clean}`}`;
  }

  buildCanonicalUrl(path?: string): string {
    const cleanPath = (path ?? '/').trim();
    if (/^https?:\/\//i.test(cleanPath)) return cleanPath;
    const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
    return `${SITE_CANONICAL_ORIGIN}${normalized === '/' ? '/' : normalized.replace(/\/+$/, '')}`;
  }

  setPageMeta(config: PageSeoConfig): void {
    const title = config.title.trim() || SITE_DEFAULT_NAME;
    const description = (config.description?.trim() || SITE_DEFAULT_DESCRIPTION).slice(0, 320);
    const canonical = config.canonicalUrl?.trim()
      ? this.resolveAbsoluteUrl(config.canonicalUrl.trim(), SITE_CANONICAL_ORIGIN)
      : this.buildCanonicalUrl(config.path ?? '/');
    const image = this.resolveAbsoluteUrl(config.image, SITE_DEFAULT_OG_IMAGE);
    const imageAlt = (config.imageAlt?.trim() || title).slice(0, 200);
    const ogType = config.type ?? 'website';

    const robotsContent = config.noIndex
      ? config.noFollow === false
        ? 'noindex, follow'
        : 'noindex, nofollow'
      : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1';

    this.titleService.setTitle(title);
    this.metaService.updateTag({ name: 'description', content: description });
    this.metaService.updateTag({ name: 'robots', content: robotsContent });

    if (config.keywords?.trim()) {
      this.metaService.updateTag({ name: 'keywords', content: config.keywords.trim() });
    } else {
      this.metaService.removeTag("name='keywords'");
    }

    this.metaService.updateTag({ property: 'og:type', content: ogType });
    this.metaService.updateTag({ property: 'og:site_name', content: SITE_DEFAULT_NAME });
    this.metaService.updateTag({ property: 'og:locale', content: 'es_EC' });
    this.metaService.updateTag({ property: 'og:url', content: canonical });
    this.metaService.updateTag({ property: 'og:title', content: title });
    this.metaService.updateTag({ property: 'og:description', content: description });
    this.metaService.updateTag({ property: 'og:image', content: image });
    this.metaService.updateTag({ property: 'og:image:secure_url', content: image });
    this.metaService.updateTag({ property: 'og:image:alt', content: imageAlt });

    this.metaService.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.metaService.updateTag({ name: 'twitter:title', content: title });
    this.metaService.updateTag({ name: 'twitter:description', content: description });
    this.metaService.updateTag({ name: 'twitter:image', content: image });

    this.updateOptionalMeta('property', 'article:published_time', config.publishedTime);
    this.updateOptionalMeta('property', 'article:modified_time', config.modifiedTime);
    this.updateOptionalMeta('property', 'article:section', config.section);
    this.updateOptionalMeta('property', 'article:author', config.author);

    this.setCanonicalLink(canonical);

    if (config.jsonLd) {
      const nodes = Array.isArray(config.jsonLd) ? config.jsonLd : [config.jsonLd];
      this.setJsonLd({
        '@context': 'https://schema.org',
        '@graph': nodes,
      });
    } else {
      this.clearJsonLd();
    }
  }

  buildOrganizationRef(): Record<string, unknown> {
    return {
      '@type': 'NewsMediaOrganization',
      '@id': `${SITE_CANONICAL_ORIGIN}/#organization`,
      name: SITE_DEFAULT_NAME,
      alternateName: 'Noticiero Médico',
      url: SITE_CANONICAL_ORIGIN,
      email: 'noticieromedico@gmail.com',
      logo: {
        '@type': 'ImageObject',
        url: SITE_LOGO_URL,
      },
      sameAs: SITE_SAME_AS,
      publishingPrinciples: `${SITE_CANONICAL_ORIGIN}/quienes-somos`,
      areaServed: {
        '@type': 'Country',
        name: 'Ecuador',
      },
    };
  }

  buildWebSiteRef(): Record<string, unknown> {
    return {
      '@type': 'WebSite',
      '@id': `${SITE_CANONICAL_ORIGIN}/#website`,
      url: SITE_CANONICAL_ORIGIN,
      name: SITE_DEFAULT_NAME,
      description: SITE_DEFAULT_DESCRIPTION,
      inLanguage: 'es-EC',
      publisher: { '@id': `${SITE_CANONICAL_ORIGIN}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_CANONICAL_ORIGIN}/contenido?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    };
  }

  buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
    return {
      '@type': 'BreadcrumbList',
      itemListElement: items.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        item: this.buildCanonicalUrl(item.path),
      })),
    };
  }

  buildItemListSchema(name: string, posts: BlogPost[]): Record<string, unknown> {
    return {
      '@type': 'ItemList',
      name,
      numberOfItems: posts.length,
      itemListElement: posts.map((post, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        url: this.buildCanonicalUrl(`/post/${encodeURIComponent(post.slug)}`),
        name: toSpanishSentenceCase(stripHtml(post.title)),
      })),
    };
  }

  buildPostStructuredData(post: BlogPost, canonicalUrl: string): Record<string, unknown>[] {
    const plainTitle = toSpanishSentenceCase(stripHtml(post.title));
    const plainSubtitle = post.subtitle ? stripHtml(post.subtitle) : '';
    const plainDesc = (post.seo_description?.trim() || stripHtml(post.excerpt) || SITE_DEFAULT_DESCRIPTION).slice(0, 320);
    const plainBody = stripHtml(post.content_html || '');
    const wordCount = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : 0;
    const readingMinutes = Math.max(1, Number(post.reading_time_minutes) || 3);
    const imageUrl = this.resolveAbsoluteUrl(
      post.seo_og_image_url?.trim() || post.cover_image_url?.trim(),
      SITE_DEFAULT_OG_IMAGE,
    );
    const hasCat = Boolean(post.category?.slug?.trim() && post.category?.name?.trim());
    const authorName = post.author?.full_name?.trim() || SITE_DEFAULT_NAME;

    const articleNode: Record<string, unknown> = {
      '@type': ['NewsArticle', 'MedicalWebPage'],
      '@id': `${canonicalUrl}#article`,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': canonicalUrl,
      },
      headline: plainTitle.slice(0, 110),
      description: plainDesc,
      image: [imageUrl],
      datePublished: post.published_at,
      dateModified: post.updated_at || post.published_at,
      inLanguage: 'es-EC',
      isAccessibleForFree: true,
      timeRequired: `PT${readingMinutes}M`,
      author:
        authorName.toLowerCase().includes('noticiero')
          ? { '@id': `${SITE_CANONICAL_ORIGIN}/#organization` }
          : {
              '@type': 'Person',
              name: authorName,
              ...(post.author?.role_title ? { jobTitle: post.author.role_title } : {}),
            },
      publisher: { '@id': `${SITE_CANONICAL_ORIGIN}/#organization` },
      isPartOf: { '@id': `${SITE_CANONICAL_ORIGIN}/#website` },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['.post-title', '.post-subtitle', '.post-body > p:first-of-type'],
      },
    };

    if (plainSubtitle) {
      articleNode['alternativeHeadline'] = plainSubtitle;
    }
    if (hasCat) {
      articleNode['articleSection'] = post.category.name;
    }
    if (post.tags.length > 0) {
      articleNode['keywords'] = post.tags.join(', ');
    }
    if (wordCount > 0) {
      articleNode['wordCount'] = wordCount;
    }

    const breadcrumbs: BreadcrumbItem[] = [{ name: 'Portada', path: '/' }];
    if (hasCat) {
      breadcrumbs.push({
        name: post.category.name,
        path: `/contenido/categories/${encodeURIComponent(post.category.slug)}`,
      });
    }
    breadcrumbs.push({
      name: plainTitle,
      path: `/post/${encodeURIComponent(post.slug)}`,
    });

    const graph: Record<string, unknown>[] = [
      this.buildOrganizationRef(),
      this.buildWebSiteRef(),
      articleNode,
      this.buildBreadcrumbSchema(breadcrumbs),
    ];

    // AEO: extraer automáticamente preguntas y respuestas si existen encabezados con interrogación (¿...?)
    const faqEntries = this.extractFaqFromHtml(post.content_html || '');
    if (faqEntries.length > 0) {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: faqEntries.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.answer,
          },
        })),
      });
    }

    return graph;
  }

  buildCollectionPageSchema(options: {
    name: string;
    description: string;
    path: string;
    category?: Category | null;
    posts?: BlogPost[];
    breadcrumbs: BreadcrumbItem[];
  }): Record<string, unknown>[] {
    const url = this.buildCanonicalUrl(options.path);
    const graph: Record<string, unknown>[] = [
      this.buildOrganizationRef(),
      this.buildWebSiteRef(),
      {
        '@type': 'CollectionPage',
        '@id': `${url}#webpage`,
        url,
        name: options.name,
        description: options.description,
        inLanguage: 'es-EC',
        isPartOf: { '@id': `${SITE_CANONICAL_ORIGIN}/#website` },
      },
      this.buildBreadcrumbSchema(options.breadcrumbs),
    ];

    if (options.posts && options.posts.length > 0) {
      graph.push(this.buildItemListSchema(options.name, options.posts.slice(0, 12)));
    }

    return graph;
  }

  private extractFaqFromHtml(html: string): { question: string; answer: string }[] {
    if (!html || typeof DOMParser === 'undefined' || !html.includes('?')) return [];
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (!root) return [];

      const headings = Array.from(root.querySelectorAll('h2, h3, h4'));
      const faqs: { question: string; answer: string }[] = [];

      for (const h of headings) {
        const q = stripHtml(h.innerHTML).trim();
        if (q.length < 10 || q.length > 180 || !q.endsWith('?')) continue;

        const answerParts: string[] = [];
        let next = h.nextElementSibling;
        while (next && !/^H[1-4]$/.test(next.tagName) && answerParts.length < 2) {
          const text = stripHtml(next.innerHTML).trim();
          if (text.length >= 20) {
            answerParts.push(text);
          }
          next = next.nextElementSibling;
        }

        if (answerParts.length > 0) {
          faqs.push({
            question: q,
            answer: answerParts.join(' ').slice(0, 600),
          });
        }
        if (faqs.length >= 6) break;
      }

      return faqs;
    } catch {
      return [];
    }
  }

  private updateOptionalMeta(
    attr: 'name' | 'property',
    key: string,
    value?: string | null,
  ): void {
    const clean = (value ?? '').trim();
    if (clean) {
      this.metaService.updateTag(attr === 'property' ? { property: key, content: clean } : { name: key, content: clean });
    } else {
      this.metaService.removeTag(`${attr}='${key}'`);
    }
  }

  private setCanonicalLink(href: string): void {
    let canonical = this.document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = this.document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      this.document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', href);
  }

  private setJsonLd(payload: Record<string, unknown>): void {
    let script = this.document.getElementById(JSONLD_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = this.document.createElement('script');
      script.id = JSONLD_SCRIPT_ID;
      script.type = 'application/ld+json';
      this.document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(payload);
  }

  clearJsonLd(): void {
    const existing = this.document.getElementById(JSONLD_SCRIPT_ID);
    if (existing) {
      existing.remove();
    }
  }
}
