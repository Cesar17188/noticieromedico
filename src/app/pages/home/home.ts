import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { PostCardComponent } from '../../components/post-card/post-card';
import { BlogPost, Category } from '../../models/blog.models';
import { BlogService } from '../../services/blog.service';

interface HomeSectionView {
  category: Category;
  posts: BlogPost[];
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, FormsModule, PostCardComponent],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomeComponent {
  private readonly blogService = inject(BlogService);
  private readonly titleService = inject(Title);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly settings = this.blogService.siteSettings;
  protected readonly loading = signal(true);
  protected readonly sections = signal<HomeSectionView[]>([]);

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

  // Suscripción
  protected readonly newsletterEmail = signal('');
  protected readonly newsletterStatus = signal<{ ok: boolean; message: string } | null>(null);
  protected readonly subscribing = signal(false);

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
    const categories = await this.blogService.getCategories();
    const visibleCategories = categories.filter((c) => c.show_on_home);

    const loaded = await Promise.all(
      visibleCategories.map(async (category) => ({
        category,
        posts: await this.blogService.getPostsForHomeSection(category),
      })),
    );

    this.sections.set(loaded.filter((sec) => sec.posts.length > 0));
    this.loading.set(false);
  }

  protected async onSubscribe(): Promise<void> {
    if (!this.newsletterEmail().trim()) return;
    this.subscribing.set(true);
    try {
      const res = await this.blogService.subscribeNewsletter(this.newsletterEmail());
      this.newsletterStatus.set(res);
      if (res.ok) {
        this.newsletterEmail.set('');
      }
    } finally {
      this.subscribing.set(false);
    }
  }
}
