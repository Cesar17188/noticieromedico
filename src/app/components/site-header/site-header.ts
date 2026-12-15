import { Component, OnInit, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { Category } from '../../models/blog.models';
import { BlogService } from '../../services/blog.service';
import { SupabaseService } from '../../services/supabase.service';

interface PrimaryMenuItem {
  label: string;
  commands: string[];
  exact?: boolean;
}

@Component({
  selector: 'app-site-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, FormsModule],
  templateUrl: './site-header.html',
  styleUrl: './site-header.scss',
})
export class SiteHeaderComponent implements OnInit {
  private readonly router = inject(Router);
  protected readonly blogService = inject(BlogService);
  protected readonly supabase = inject(SupabaseService);
  protected readonly settings = this.blogService.siteSettings;

  protected readonly menuItems = signal<PrimaryMenuItem[]>(this.buildMenuItems([]));
  protected readonly secondaryMenuItems = signal<PrimaryMenuItem[]>(
    this.buildSecondaryMenuItems([]),
  );
  protected readonly mobileMenuOpen = signal(false);
  protected readonly searchOpen = signal(false);
  protected readonly searchTerm = signal('');

  protected readonly emailInput = signal('');
  protected readonly subscribing = signal(false);
  protected readonly subscribeMessage = signal<{ ok: boolean; text: string } | null>(null);

  constructor() {
    effect(() => {
      this.blogService.catalogRevision();
      void this.loadNavCategories();
    });
  }

  ngOnInit(): void {
    void this.loadNavCategories();
  }

  private async loadNavCategories(): Promise<void> {
    const all = await this.blogService.getCategories();
    this.menuItems.set(this.buildMenuItems(all));
    this.secondaryMenuItems.set(this.buildSecondaryMenuItems(all));
  }

  private resolveCategorySlug(
    categories: Category[],
    targetName: string,
    fallbackSlug: string,
  ): string {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const target = norm(targetName);
    const found = categories.find((c) => norm(c.name) === target || norm(c.slug) === target);
    return found ? found.slug : fallbackSlug;
  }

  private buildMenuItems(categories: Category[]): PrimaryMenuItem[] {
    return [
      { label: 'Inicio', commands: ['/'], exact: true },
      {
        label: 'Gremiales',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Gremiales', 'gremiales')],
      },
      {
        label: 'Ciencia y Tecnología',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Ciencia y Tecnología', 'ciencia-y-tecnología'),
        ],
      },
      {
        label: 'Consulta Externa',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Consulta Externa', 'consulta_externa'),
        ],
      },
      {
        label: 'Coleccionable',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Coleccionable', 'coleccionable'),
        ],
      },
      { label: 'Especiales', commands: ['/contenido/categories', 'especiales'] },
      {
        label: 'Perfiles',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Perfiles', 'perfiles')],
      },
      { label: 'Ediciones Anteriores', commands: ['/contenido'], exact: true },
    ];
  }

  private buildSecondaryMenuItems(categories: Category[]): PrimaryMenuItem[] {
    return [
      {
        label: 'Noticias',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Noticias', 'noticias')],
      },
      {
        label: 'Actualidad',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Actualidad', 'actualidad'),
        ],
      },
      {
        label: 'Editorial',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Editorial', 'editorial')],
      },
      {
        label: 'Agenda',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Agenda', 'agenda')],
      },
      { label: 'Quienes somos', commands: ['/quienes-somos'] },
      { label: 'Contacto', commands: ['/contacto'] },
    ];
  }

  protected toggleMobileMenu(): void {
    this.mobileMenuOpen.update((v) => !v);
  }

  protected closeMobileMenu(): void {
    this.mobileMenuOpen.set(false);
  }

  protected toggleSearch(): void {
    this.searchOpen.update((v) => !v);
  }

  protected onSearchSubmit(): void {
    const q = this.searchTerm().trim();
    this.searchOpen.set(false);
    this.closeMobileMenu();
    void this.router.navigate(['/contenido'], {
      queryParams: q ? { q } : {},
    });
  }

  protected focusNewsletter(): void {
    const input = document.getElementById('header-email-sub') as HTMLInputElement | null;
    if (input) {
      input.focus();
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  protected async onHeaderSubscribe(): Promise<void> {
    const email = this.emailInput().trim();
    if (!email) return;
    this.subscribing.set(true);
    this.subscribeMessage.set(null);
    try {
      const res = await this.blogService.subscribeNewsletter(email);
      this.subscribeMessage.set({ ok: res.ok, text: res.message });
      if (res.ok) {
        this.emailInput.set('');
      }
    } finally {
      this.subscribing.set(false);
    }
  }
}
