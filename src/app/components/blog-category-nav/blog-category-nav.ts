import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Category } from '../../models/blog.models';
import { BlogService } from '../../services/blog.service';
import { resolveSectionDisplayTitle, resolveSectionTheme } from '../../utils/section-theme';

@Component({
  selector: 'app-blog-category-nav',
  standalone: true,
  imports: [RouterLink, FormsModule],
  templateUrl: './blog-category-nav.html',
  styleUrl: './blog-category-nav.scss',
})
export class BlogCategoryNavComponent {
  private readonly blogService = inject(BlogService);
  private readonly router = inject(Router);

  readonly activeCategorySlug = input<string | null>(null);
  readonly initialSearch = input<string>('');

  protected readonly categories = signal<Category[]>([]);
  protected readonly moreOpen = signal(false);
  protected readonly searchOpen = signal(false);
  protected readonly searchTerm = signal('');

  protected readonly primaryCategories = computed(() =>
    this.categories().filter((c) => c.is_primary_nav).slice(0, 6),
  );

  protected readonly overflowCategories = computed(() => {
    const primaryIds = new Set(this.primaryCategories().map((c) => c.id));
    return this.categories().filter((c) => !primaryIds.has(c.id));
  });

  constructor() {
    effect(() => {
      // Se recarga automáticamente cuando el administrador crea/edita/reordena categorías
      this.blogService.catalogRevision();
      void this.blogService.getCategories().then((list) => this.categories.set(list));
    });

    effect(() => {
      const initial = this.initialSearch();
      if (initial) {
        this.searchTerm.set(initial);
        this.searchOpen.set(true);
      }
    });
  }

  protected getCategoryAccent(cat: Category): string {
    return resolveSectionTheme(cat).accentColor;
  }

  protected getCategoryLabel(cat: Category): string {
    return resolveSectionDisplayTitle(cat);
  }

  protected toggleMore(): void {
    this.moreOpen.update((v) => !v);
  }

  protected closeMore(): void {
    this.moreOpen.set(false);
  }

  protected openSearch(): void {
    this.searchOpen.set(true);
    this.moreOpen.set(false);
  }

  protected closeSearch(): void {
    this.searchTerm.set('');
    this.searchOpen.set(false);
    if (this.router.url.includes('q=')) {
      this.router.navigate(['/contenido']);
    }
  }

  protected submitSearch(): void {
    const q = this.searchTerm().trim();
    if (q) {
      this.router.navigate(['/contenido'], { queryParams: { q } });
    } else {
      this.router.navigate(['/contenido']);
    }
  }
}
