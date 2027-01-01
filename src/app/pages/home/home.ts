import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { BlogPost, Category } from '../../models/blog.models';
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

interface HomeSectionShowcase {
  category: Category;
  displayTitle: string;
  titleParts: SplitSectionTitle;
  theme: SectionTheme;
  themeVars: Record<string, string>;
  posts: BlogPost[];
  isAgenda: boolean;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, StripHtmlPipe, SentenceCasePipe, PostMetaFooterComponent, SmartImageDirective],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomeComponent {
  private readonly blogService = inject(BlogService);
  private readonly seo = inject(SeoService);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly loading = signal(true);

  // Enlaces oficiales de redes sociales de Noticiero Médico (actualizar con URLs definitivas)
  protected readonly officialSocialLinks = {
    linkedin: 'https://www.linkedin.com/company/noticiero-m%C3%A9dico-ecuador/posts/?viewAsMember=true',
    facebook: 'https://www.facebook.com/NoticieroMedico?locale=es_LA',
    instagram: 'https://www.instagram.com/noticieromedico_ec/',
    email: 'mailto:noticieromedico@gmail.com',
  };
  protected readonly latestPosts = signal<BlogPost[]>([]);
  protected readonly pinnedHeroPost = signal<BlogPost | null>(null);
  protected readonly latestEditorialPost = signal<BlogPost | null>(null);
  protected readonly spotlightPost = signal<BlogPost | null>(null);
  protected readonly homeSections = signal<HomeSectionShowcase[]>([]);

  // Franjas compactas del Hero derivadas de las mismas secciones (3 titulares por sección)
  protected readonly sectionTopStrips = computed<HomeSectionShowcase[]>(() =>
    this.homeSections()
      .filter((s) => s.posts.length > 0)
      .map((s) => ({ ...s, posts: s.posts.slice(0, 3) })),
  );

  // Excluye artículos de Agenda del respaldo automático de portada (salvo selección manual en /admin)
  private readonly nonAgendaLatestPosts = computed<BlogPost[]>(() => {
    const all = this.latestPosts();
    const filtered = all.filter((p) => !this.blogService.isAgendaCategory(p.category));
    return filtered.length > 0 ? filtered : all;
  });

  // Reportaje principal del Hero
  protected readonly heroPost = computed<BlogPost | null>(() => {
    const pinned = this.pinnedHeroPost();
    if (pinned) return pinned;
    const all = this.nonAgendaLatestPosts();
    if (all.length === 0) return null;
    return all.find((p) => p.is_featured) ?? all[0];
  });

  protected readonly editorialSpotlight = computed<BlogPost | null>(() => {
    const latestEd = this.latestEditorialPost();
    if (latestEd) return latestEd;

    const fromLatest = this.nonAgendaLatestPosts().find((p) =>
      /editorial/i.test(`${p.category.slug} ${p.category.name}`),
    );
    return fromLatest ?? this.nonAgendaLatestPosts()[0] ?? null;
  });

  constructor() {
    effect(() => {
      const s = this.settings();
      const lead = this.heroPost();
      const spot = this.spotlightPost();
      const sectionPosts = this.homeSections().flatMap((sec) => sec.posts.slice(0, 2));
      const featuredList = [lead, spot, ...sectionPosts].filter((p): p is BlogPost => Boolean(p));
      const uniqueFeatured: BlogPost[] = [];
      const seen = new Set<string>();
      for (const p of featuredList) {
        if (!seen.has(p.id)) {
          seen.add(p.id);
          uniqueFeatured.push(p);
        }
      }

      this.seo.setPageMeta({
        title: `${s.site_name} | ${s.tagline}`,
        description: SITE_DEFAULT_DESCRIPTION,
        path: '/',
        image: lead?.cover_image_url,
        imageAlt: s.site_name,
        type: 'website',
        jsonLd: this.seo.buildCollectionPageSchema({
          name: `${s.site_name} | ${s.tagline}`,
          description: SITE_DEFAULT_DESCRIPTION,
          path: '/',
          posts: uniqueFeatured.slice(0, 12),
          breadcrumbs: [{ name: 'Portada', path: '/' }],
        }),
      });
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
      // Esperar cualquier escritura pendiente del admin y luego sincronizar site_settings desde Supabase
      await this.blogService.waitForPendingHomeSlotsWrites();
      await this.blogService.loadSiteSettings();

      const [pinnedHero, editorialRecent, latest, categories, spotlight] = await Promise.all([
        this.blogService.getHeroPost(),
        this.blogService.getPosts({ categorySlug: 'editorial', limit: 1 }),
        this.blogService.getPosts({ limit: 30 }),
        this.blogService.getCategories(true),
        this.blogService.findPublishedPostByTitleQuery([
          '17.900 Visualizaciones en 2026',
          'Universo Digital de la Medicina',
          '17.900',
        ]),
      ]);

      // Construir las secciones visibles (consolidando categorías especiales bajo "Especiales")
      // con las 3 noticias más vistas durante el último año en cada sección.
      const visibleCategories = categories.filter((c) => c.show_on_home);
      const sourceCategories = visibleCategories.length > 0 ? visibleCategories : categories;
      let specialInserted = false;
      const sectionTargets: { category: Category; aggregateSpecials: boolean }[] = [];

      for (const cat of sourceCategories) {
        if (this.blogService.isSpecialCategory(cat)) {
          if (!specialInserted) {
            specialInserted = true;
            const existingSpecialRoot = categories.find((c) => c.slug === 'especiales');
            const consolidated: Category = existingSpecialRoot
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
            sectionTargets.push({ category: consolidated, aggregateSpecials: true });
          }
        } else {
          sectionTargets.push({ category: cat, aggregateSpecials: false });
        }
      }

      const builtSections = await Promise.all(
        sectionTargets.map(async ({ category, aggregateSpecials }): Promise<HomeSectionShowcase> => {
          const theme = resolveSectionTheme(category);
          const displayTitle = resolveSectionDisplayTitle(category);
          const isAgenda = !aggregateSpecials && this.blogService.isAgendaCategory(category);
          const needExtra = Boolean(spotlight && !aggregateSpecials && spotlight.category.id === category.id);
          let posts = aggregateSpecials
            ? await this.blogService.getTopViewedPostsForSpecialCategories(3, { withinYear: true })
            : isAgenda
              ? await this.blogService.getPosts({ categorySlug: category.slug, limit: 5 })
              : await this.blogService.getTopViewedPostsByCategoryInYear(
                  category,
                  needExtra ? 4 : 3,
                );

          if (isAgenda) {
            posts = posts.slice(0, 5);
          } else if (spotlight && !aggregateSpecials && posts.length > 3) {
            posts = posts.filter((p) => p.id !== spotlight.id).slice(0, 3);
          } else {
            posts = posts.slice(0, 3);
          }

          return {
            category,
            displayTitle,
            titleParts: splitSectionTitle(displayTitle, theme.twoToneTitle),
            theme,
            themeVars: buildSectionThemeVars(category),
            posts,
            isAgenda,
          };
        }),
      );

      this.pinnedHeroPost.set(pinnedHero);
      this.latestEditorialPost.set(editorialRecent[0] ?? null);
      this.latestPosts.set(latest);
      this.spotlightPost.set(spotlight);
      this.homeSections.set(builtSections.filter((s) => s.posts.length > 0));
    } finally {
      this.loading.set(false);
    }
  }

  protected getCategoryAccentColor(category?: Partial<Category> | null): string {
    return resolveSectionTheme(category).accentColor;
  }

  protected getCategoryThemeVars(category?: Partial<Category> | null): Record<string, string> {
    return buildSectionThemeVars(category);
  }

  protected getCategoryDisplayLabel(category?: Partial<Category> | null): string {
    return resolveSectionDisplayTitle(category);
  }
}
