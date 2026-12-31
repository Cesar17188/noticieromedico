import { Component, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { PostMetaFooterComponent } from '../../components/post-meta-footer/post-meta-footer';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { BlogPost, Category } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
import { SentenceCasePipe } from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
import {
  resolveSectionDisplayTitle,
  resolveSectionTheme,
} from '../../utils/section-theme';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, EsDatePipe, StripHtmlPipe, SentenceCasePipe, PostMetaFooterComponent, SmartImageDirective],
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
    linkedin: 'https://www.linkedin.com/company/noticiero-m%C3%A9dico-ecuador/posts/?viewAsMember=true',
    facebook: 'https://www.facebook.com/NoticieroMedico?locale=es_LA',
    instagram: 'https://www.instagram.com',
    email: 'mailto:noticieromedico@gmail.com',
  };
  protected readonly latestPosts = signal<BlogPost[]>([]);
  protected readonly pinnedHeroPost = signal<BlogPost | null>(null);
  protected readonly pinnedSecondaryHeroPost = signal<BlogPost | null>(null);
  protected readonly pinnedEvidencePosts = signal<BlogPost[]>([]);
  protected readonly latestEditorialPost = signal<BlogPost | null>(null);
  protected readonly agendaPosts = signal<BlogPost[]>([]);
  protected readonly agendaCategory = signal<Category | null>(null);

  // Excluye artículos de Agenda del respaldo automático de portada (salvo selección manual en /admin)
  private readonly nonAgendaLatestPosts = computed<BlogPost[]>(() => {
    const all = this.latestPosts();
    const filtered = all.filter((p) => !this.blogService.isAgendaCategory(p.category));
    return filtered.length > 0 ? filtered : all;
  });

  // Bloques principales de la portada editorial (sin duplicar artículos entre bloques)
  protected readonly heroPost = computed<BlogPost | null>(() => {
    const pinned = this.pinnedHeroPost();
    if (pinned) return pinned;
    const all = this.nonAgendaLatestPosts();
    if (all.length === 0) return null;
    return all.find((p) => p.is_featured) ?? all[0];
  });

  protected readonly secondaryHeroPost = computed<BlogPost | null>(() => {
    const heroId = this.heroPost()?.id;
    const pinnedSec = this.pinnedSecondaryHeroPost();
    if (pinnedSec && pinnedSec.id !== heroId) {
      return pinnedSec;
    }
    return this.nonAgendaLatestPosts().find((p) => p.id !== heroId) ?? null;
  });

  protected readonly agendaEvents = computed<BlogPost[]>(() =>
    this.agendaPosts().slice(0, 5),
  );

  protected readonly editorialSpotlight = computed<BlogPost | null>(() => {
    const latestEd = this.latestEditorialPost();
    if (latestEd) return latestEd;

    const fromLatest = this.nonAgendaLatestPosts().find((p) =>
      /editorial/i.test(`${p.category.slug} ${p.category.name}`),
    );
    return fromLatest ?? this.nonAgendaLatestPosts()[0] ?? null;
  });

  protected readonly evidenceCards = computed<BlogPost[]>(() => {
    const pinned = this.pinnedEvidencePosts().slice(0, 2);
    if (pinned.length >= 2) return pinned;

    const used = new Set<string>(
      [
        this.heroPost()?.id,
        this.secondaryHeroPost()?.id,
        this.editorialSpotlight()?.id,
        ...this.agendaEvents().map((p) => p.id),
        ...pinned.map((p) => p.id),
      ].filter(Boolean) as string[],
    );

    const extra: BlogPost[] = [...pinned];
    for (const p of this.nonAgendaLatestPosts()) {
      if (!used.has(p.id)) {
        used.add(p.id);
        extra.push(p);
        if (extra.length >= 2) return extra;
      }
    }

    return extra.slice(0, 2);
  });

  constructor() {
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
      // Esperar cualquier escritura pendiente del admin y luego sincronizar site_settings desde Supabase
      await this.blogService.waitForPendingHomeSlotsWrites();
      await this.blogService.loadSiteSettings();

      const [
        pinnedHero,
        pinnedSecondary,
        pinnedEvidence,
        editorialRecent,
        latest,
        categories,
      ] = await Promise.all([
        this.blogService.getHeroPost(),
        this.blogService.getHeroSecondaryPost(),
        this.blogService.getEvidencePosts(),
        this.blogService.getPosts({ categorySlug: 'editorial', limit: 1 }),
        this.blogService.getPosts({ limit: 30 }),
        this.blogService.getCategories(),
      ]);

      const agendaCat = categories.find((c) => this.blogService.isAgendaCategory(c)) ?? null;
      const agendaList = agendaCat
        ? await this.blogService.getLatestFeaturedPostsForCategory(agendaCat, {
            limit: 5,
            fallbackCount: 5,
          })
        : await this.blogService.getPosts({ categorySlug: 'agenda', limit: 5 });

      this.pinnedHeroPost.set(pinnedHero);
      this.pinnedSecondaryHeroPost.set(pinnedSecondary);
      this.pinnedEvidencePosts.set(pinnedEvidence);
      this.latestEditorialPost.set(editorialRecent[0] ?? null);
      this.latestPosts.set(latest);
      this.agendaCategory.set(agendaCat);
      this.agendaPosts.set(agendaList.slice(0, 5));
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
}
