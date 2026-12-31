import { Component, DestroyRef, HostListener, OnInit, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { Category } from '../../models/blog.models';
import { BlogService } from '../../services/blog.service';
import { SupabaseService } from '../../services/supabase.service';
import { resolveSectionTheme } from '../../utils/section-theme';

interface PrimaryMenuItem {
  label: string;
  commands: string[];
  exact?: boolean;
  accentColor?: string;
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
  private readonly destroyRef = inject(DestroyRef);
  protected readonly blogService = inject(BlogService);
  protected readonly supabase = inject(SupabaseService);
  protected readonly settings = this.blogService.siteSettings;

  protected readonly isAdminRoute = signal<boolean>(this.router.url.startsWith('/admin'));

  protected readonly menuItems = signal<PrimaryMenuItem[]>(this.buildMenuItems([]));
  protected readonly secondaryMenuItems = signal<PrimaryMenuItem[]>(
    this.buildSecondaryMenuItems([]),
  );
  protected readonly mobileMenuOpen = signal(false);
  protected readonly searchOpen = signal(false);
  protected readonly searchTerm = signal('');
  protected readonly subscribeOpen = signal(false);

  protected readonly nameInput = signal('');
  protected readonly emailInput = signal('');
  protected readonly honeypotInput = signal('');
  protected readonly consentAccepted = signal(false);
  protected readonly challengeA = signal(0);
  protected readonly challengeB = signal(0);
  protected readonly challengeAnswer = signal('');
  protected readonly subscribing = signal(false);
  protected readonly subscribeMessage = signal<{ ok: boolean; text: string } | null>(null);
  private formLoadedAt = Date.now();

  // Diálogo modal de Inicio de sesión / Registro (Correo y Google)
  protected readonly authDialogOpen = signal(false);
  protected readonly authDialogMode = signal<'login' | 'signup'>('login');
  protected readonly authEmail = signal('');
  protected readonly authPassword = signal('');
  protected readonly authFullName = signal('');
  protected readonly authSubmitting = signal(false);
  protected readonly authError = signal('');
  protected readonly authInfo = signal('');

  constructor() {
    this.regenerateChallenge();

    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((e) => {
        this.isAdminRoute.set(e.urlAfterRedirects.startsWith('/admin'));
      });

    effect(() => {
      this.blogService.catalogRevision();
      void this.loadNavCategories();
    });
  }

  protected async onAdminLogout(): Promise<void> {
    await this.supabase.signOut();
    await this.router.navigate(['/']);
  }

  private regenerateChallenge(): void {
    this.challengeA.set(Math.floor(Math.random() * 7) + 2);
    this.challengeB.set(Math.floor(Math.random() * 6) + 1);
    this.challengeAnswer.set('');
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
    const items: PrimaryMenuItem[] = [
      { label: 'Portada', commands: ['/'], exact: true },
      {
        label: 'Gremiales',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Gremiales', 'gremiales')],
      },
      {
        label: 'Actualidad',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Actualidad', 'actualidad'),
        ],
      },
      {
        label: 'Ciencia y Tecnología',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Ciencia y Tecnología', 'ciencia-y-tecnología'),
        ],
      },
      {
        label: 'Noticias',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Noticias', 'noticias')],
      },
      {
        label: 'Coleccionable',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Coleccionable', 'coleccionable'),
        ],
      },
      {
        label: 'Editorial',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Editorial', 'editorial')],
      },
      { label: 'Especiales', commands: ['/contenido/categories', 'especiales'] },
    ];
    return items.map((item) => ({
      ...item,
      accentColor: resolveSectionTheme({ name: item.label, slug: item.commands[1] ?? '' }).accentColor,
    }));
  }

  private buildSecondaryMenuItems(categories: Category[]): PrimaryMenuItem[] {
    const items: PrimaryMenuItem[] = [
      {
        label: 'Consulta Externa',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Consulta Externa', 'consulta_externa'),
        ],
      },
      {
        label: 'Perfiles',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Perfiles', 'perfiles')],
      },
      {
        label: 'Salud Mental',
        commands: [
          '/contenido/categories',
          this.resolveCategorySlug(categories, 'Salud Mental', 'salud-mental'),
        ],
      },
      {
        label: 'Agenda',
        commands: ['/contenido/categories', this.resolveCategorySlug(categories, 'Agenda', 'agenda')],
      },
      { label: 'Quiénes Somos', commands: ['/quienes-somos'] },
      { label: 'Contacto', commands: ['/contacto'] },
      { label: 'Ediciones Anteriores', commands: ['/contenido'], exact: true },
    ];
    return items.map((item) => ({
      ...item,
      accentColor: resolveSectionTheme({ name: item.label, slug: item.commands[1] ?? '' }).accentColor,
    }));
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

  protected toggleSubscribeStrip(): void {
    const next = !this.subscribeOpen();
    this.subscribeOpen.set(next);
    if (next) {
      this.formLoadedAt = Date.now();
      this.subscribeMessage.set(null);
      this.regenerateChallenge();
    }
  }

  protected onSearchSubmit(): void {
    const q = this.searchTerm().trim();
    this.searchOpen.set(false);
    this.closeMobileMenu();
    void this.router.navigate(['/contenido'], {
      queryParams: q ? { q } : {},
    });
  }

  protected openAuthDialog(mode: 'login' | 'signup' = 'login'): void {
    this.closeMobileMenu();
    this.authDialogMode.set(mode);
    this.authError.set('');
    this.authInfo.set('');
    this.authPassword.set('');
    this.authDialogOpen.set(true);
  }

  protected closeAuthDialog(): void {
    this.authDialogOpen.set(false);
    this.authError.set('');
    this.authInfo.set('');
  }

  protected switchAuthDialogMode(mode: 'login' | 'signup'): void {
    this.authDialogMode.set(mode);
    this.authError.set('');
    this.authInfo.set('');
  }

  @HostListener('document:keydown.escape')
  protected onEscapeKey(): void {
    if (this.authDialogOpen()) {
      this.closeAuthDialog();
    }
  }

  protected async onDialogLogin(): Promise<void> {
    this.authSubmitting.set(true);
    this.authError.set('');
    this.authInfo.set('');
    try {
      const { error } = await this.supabase.signIn(this.authEmail().trim(), this.authPassword());
      if (error) {
        this.authError.set(error);
        return;
      }
      this.authPassword.set('');
      this.closeAuthDialog();
      if (this.supabase.isAdmin()) {
        await this.router.navigate(['/admin']);
      }
    } finally {
      this.authSubmitting.set(false);
    }
  }

  protected async onDialogSignup(): Promise<void> {
    this.authSubmitting.set(true);
    this.authError.set('');
    this.authInfo.set('');
    try {
      const { error, needsEmailConfirm } = await this.supabase.signUp(
        this.authEmail().trim(),
        this.authPassword(),
        this.authFullName().trim(),
      );
      if (error) {
        this.authError.set(error);
        return;
      }
      this.authPassword.set('');
      if (needsEmailConfirm) {
        this.authInfo.set(
          '¡Cuenta creada! Revisa tu correo electrónico para confirmar el registro y luego inicia sesión.',
        );
        this.authDialogMode.set('login');
      } else {
        this.closeAuthDialog();
        await this.router.navigate(['/perfil']);
      }
    } finally {
      this.authSubmitting.set(false);
    }
  }

  protected async onDialogGoogleAuth(): Promise<void> {
    this.authSubmitting.set(true);
    this.authError.set('');
    this.authInfo.set('');
    try {
      const { error } = await this.supabase.signInWithGoogle();
      if (error) {
        this.authError.set(error);
      }
    } finally {
      this.authSubmitting.set(false);
    }
  }

  protected async onHeaderSubscribe(): Promise<void> {
    this.subscribing.set(true);
    this.subscribeMessage.set(null);
    try {
      const res = await this.blogService.subscribeNewsletter({
        name: this.nameInput(),
        email: this.emailInput(),
        consentAccepted: this.consentAccepted(),
        honeypot: this.honeypotInput(),
        elapsedMs: Date.now() - this.formLoadedAt,
        challengeAnswer: this.challengeAnswer(),
        expectedAnswer: this.challengeA() + this.challengeB(),
      });
      this.subscribeMessage.set({ ok: res.ok, text: res.message });
      if (res.ok) {
        this.nameInput.set('');
        this.emailInput.set('');
        this.consentAccepted.set(false);
        this.formLoadedAt = Date.now();
      }
      this.regenerateChallenge();
    } finally {
      this.subscribing.set(false);
    }
  }
}
