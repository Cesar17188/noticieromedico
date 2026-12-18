import { Component, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { ArchivePeriod, BlogPost, Category } from '../../models/blog.models';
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

interface EditionSectionView {
  category: Category;
  posts: BlogPost[];
  theme: SectionTheme;
  themeVars: Record<string, string>;
  displayTitle: string;
  titleParts: SplitSectionTitle;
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
  private readonly titleService = inject(Title);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly loading = signal(true);
  protected readonly sections = signal<EditionSectionView[]>([]);
  protected readonly latestEdition = signal<ArchivePeriod | null>(null);

  constructor() {
    void this.blogService.recordPageVisit('/edicion-actual');

    effect(() => {
      const siteName = this.settings().site_name;
      const latest = this.latestEdition();
      const suffix = latest ? ` (${latest.label})` : '';
      this.titleService.setTitle(`Edición Actual${suffix} | ${siteName}`);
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
      const [categories, periods] = await Promise.all([
        this.blogService.getCategories(true),
        this.blogService.getArchivePeriods(),
      ]);

      this.latestEdition.set(periods[0] ?? null);

      const featuredCategories = categories.filter((c) => c.show_on_home);
      const loaded = await Promise.all(
        featuredCategories.map(async (category) => {
          const theme = resolveSectionTheme(category);
          const displayTitle = resolveSectionDisplayTitle(category);
          return {
            category,
            posts: await this.blogService.getPostsForHomeSection(category, { latestOnly: true }),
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

  protected getCategoryDisplayLabel(category?: Partial<Category> | null): string {
    return resolveSectionDisplayTitle(category);
  }

  protected scrollToSection(slug: string): void {
    const el = document.getElementById(`sec-${slug}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
