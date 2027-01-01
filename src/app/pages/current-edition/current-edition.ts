import { Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { ArchivePeriod, BlogPost, Category } from '../../models/blog.models';
import { SentenceCasePipe } from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
import { SeoService } from '../../services/seo.service';
import {
  SectionTheme,
  SplitSectionTitle,
  buildSectionThemeVars,
  resolveSectionDisplayTitle,
  resolveSectionTheme,
  splitSectionTitle,
} from '../../utils/section-theme';

interface EditionSectionView {
  category: Category;
  posts: BlogPost[];
  theme: SectionTheme;
  themeVars: Record<string, string>;
  displayTitle: string;
  titleParts: SplitSectionTitle;
  isAgenda: boolean;
}

@Component({
  selector: 'app-current-edition',
  standalone: true,
  imports: [RouterLink, StripHtmlPipe, SentenceCasePipe, PostMetaFooterComponent, SmartImageDirective],
  templateUrl: './current-edition.html',
  styleUrl: './current-edition.scss',
})
export class CurrentEditionComponent {
  private readonly blogService = inject(BlogService);
  private readonly seo = inject(SeoService);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly loading = signal(true);
  protected readonly spotlightPost = signal<BlogPost | null>(null);
  protected readonly sections = signal<EditionSectionView[]>([]);
  protected readonly latestEdition = signal<ArchivePeriod | null>(null);

  constructor() {
    effect(() => {
      const siteName = this.settings().site_name;
      const latest = this.latestEdition();
      const suffix = latest ? ` (${latest.label})` : '';
      const pageTitle = `Edición Actual${suffix} | ${siteName}`;
      const description =
        'Selección vigente con las 3 publicaciones médicas más consultadas del año en cada sección destacada de Noticiero Médico Ecuador.';
      const posts = [
        ...(this.spotlightPost() ? [this.spotlightPost()!] : []),
        ...this.sections().flatMap((sec) => sec.posts.slice(0, 2)),
      ];

      this.seo.setPageMeta({
        title: pageTitle,
        description,
        path: '/edicion-actual',
        image: this.spotlightPost()?.cover_image_url,
        jsonLd: this.seo.buildCollectionPageSchema({
          name: pageTitle,
          description,
          path: '/edicion-actual',
          posts: posts.slice(0, 12),
          breadcrumbs: [
            { name: 'Portada', path: '/' },
            { name: 'Edición Actual', path: '/edicion-actual' },
          ],
        }),
      });
    });

    effect(() => {
      // Se sincroniza automáticamente si el administrador modifica secciones, orden o destacados
      this.blogService.catalogRevision();
      void this.loadCurrentEditionSections();
    });
  }

  private async loadCurrentEditionSections(): Promise<void> {
    this.loading.set(true);
    try {
      const [categories, periods, spotlight] = await Promise.all([
        this.blogService.getCategories(true),
        this.blogService.getArchivePeriods(),
        this.blogService.findPublishedPostByTitleQuery([
          '17.900 Visualizaciones en 2026',
          'Universo Digital de la Medicina',
          '17.900',
        ]),
      ]);

      this.latestEdition.set(periods[0] ?? null);
      this.spotlightPost.set(spotlight);

      const featuredCategories = categories.filter((c) => c.show_on_home);

      // Consolidar las categorías marcadas como Especiales en una única sección "Especiales"
      // ubicada en la posición de la primera especial visible, mostrando las 3 más vistas de todas ellas.
      let specialInserted = false;
      const editionTargets: { category: Category; aggregateSpecials: boolean }[] = [];

      for (const cat of featuredCategories) {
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
            editionTargets.push({ category: consolidatedCategory, aggregateSpecials: true });
          }
        } else {
          editionTargets.push({ category: cat, aggregateSpecials: false });
        }
      }

      const loaded = await Promise.all(
        editionTargets.map(async ({ category, aggregateSpecials }) => {
          const theme = resolveSectionTheme(category);
          const displayTitle = resolveSectionDisplayTitle(category);
          const isAgenda = !aggregateSpecials && this.blogService.isAgendaCategory(category);
          let posts = aggregateSpecials
            ? await this.blogService.getTopViewedPostsForSpecialCategories(3, { withinYear: true })
            : isAgenda
              ? await this.blogService.getLatestFeaturedPostsForCategory(category, {
                  fallbackCount: 3,
                })
              : await this.blogService.getTopViewedPostsByCategoryInYear(
                  category,
                  spotlight && spotlight.category.id === category.id ? 4 : 3,
                );

          if (!isAgenda) {
            if (spotlight && !aggregateSpecials && posts.length > 3) {
              posts = posts.filter((p) => p.id !== spotlight.id).slice(0, 3);
            } else {
              posts = posts.slice(0, 3);
            }
          } else if (spotlight) {
            posts = posts.filter((p) => p.id !== spotlight.id);
          }
          return {
            category,
            posts,
            theme,
            themeVars: buildSectionThemeVars(category),
            displayTitle,
            titleParts: splitSectionTitle(displayTitle, theme.twoToneTitle),
            isAgenda,
          };
        }),
      );

      this.sections.set(loaded);
    } finally {
      this.loading.set(false);
    }
  }

  protected getCategoryDisplayLabel(category?: Partial<Category> | null): string {
    return resolveSectionDisplayTitle(category);
  }

  protected getCategoryThemeVars(category?: Partial<Category> | null): Record<string, string> {
    return buildSectionThemeVars(category);
  }

  protected scrollToSection(slug: string): void {
    const el = document.getElementById(`sec-${slug}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
