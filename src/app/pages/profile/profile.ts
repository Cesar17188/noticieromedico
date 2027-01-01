import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SeoService } from '../../services/seo.service';
import { SupabaseService } from '../../services/supabase.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class ProfileComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  protected readonly supabase = inject(SupabaseService);

  // Modo de acceso (iniciar sesión vs crear cuenta)
  protected readonly authMode = signal<'login' | 'register'>('login');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly registerName = signal('');
  protected readonly submittingAuth = signal(false);
  protected readonly authError = signal('');
  protected readonly authInfo = signal('');

  // Edición de perfil
  protected readonly editFullName = signal('');
  protected readonly editAvatarUrl = signal('');
  protected readonly savingProfile = signal(false);
  protected readonly profileFeedback = signal<{ ok: boolean; message: string } | null>(null);

  protected readonly roleLabel = computed(() => {
    switch (this.supabase.role()) {
      case 'admin':
        return 'Administrador';
      case 'escritor':
        return 'Escritor';
      case 'ayudante':
        return 'Ayudante editorial';
      default:
        return 'Lector';
    }
  });

  protected readonly initials = computed(() => {
    const name =
      this.supabase.profile()?.full_name ||
      this.supabase.user()?.email ||
      'NM';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  });

  constructor() {
    effect(() => {
      const prof = this.supabase.profile();
      if (prof) {
        this.editFullName.set(prof.full_name ?? '');
        this.editAvatarUrl.set(prof.avatar_url ?? '');
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.supabase.ready;
    this.updateTitle();
  }

  private updateTitle(): void {
    const isAuth = this.supabase.isAuthenticated();
    this.seo.setPageMeta({
      title: isAuth
        ? 'Perfil de usuario | Noticiero Médico Ecuador'
        : 'Iniciar sesión | Noticiero Médico Ecuador',
      path: isAuth ? '/perfil' : '/iniciar-sesion',
      noIndex: true,
      noFollow: true,
    });
  }

  protected setAuthMode(mode: 'login' | 'register'): void {
    this.authMode.set(mode);
    this.authError.set('');
    this.authInfo.set('');
  }

  protected async onLogin(): Promise<void> {
    this.submittingAuth.set(true);
    this.authError.set('');
    this.authInfo.set('');
    try {
      const { error } = await this.supabase.signIn(this.email().trim(), this.password());
      if (error) {
        this.authError.set(error);
        return;
      }
      this.password.set('');
      this.updateTitle();
      if (this.supabase.isAdmin()) {
        await this.router.navigate(['/admin']);
      } else {
        await this.router.navigate(['/perfil']);
      }
    } finally {
      this.submittingAuth.set(false);
    }
  }

  protected async onRegister(): Promise<void> {
    this.submittingAuth.set(true);
    this.authError.set('');
    this.authInfo.set('');
    try {
      const { error, needsEmailConfirm } = await this.supabase.signUp(
        this.email().trim(),
        this.password(),
        this.registerName().trim(),
      );
      if (error) {
        this.authError.set(error);
        return;
      }
      this.password.set('');
      if (needsEmailConfirm) {
        this.authInfo.set(
          'Cuenta creada. Revisa tu correo electrónico para confirmar el registro y luego inicia sesión.',
        );
        this.authMode.set('login');
      } else {
        this.updateTitle();
        await this.router.navigate(['/perfil']);
      }
    } finally {
      this.submittingAuth.set(false);
    }
  }

  protected async onGoogleSignIn(): Promise<void> {
    this.submittingAuth.set(true);
    this.authError.set('');
    this.authInfo.set('');
    try {
      const { error } = await this.supabase.signInWithGoogle();
      if (error) {
        this.authError.set(error);
      }
    } finally {
      this.submittingAuth.set(false);
    }
  }

  protected async onSaveProfile(): Promise<void> {
    this.savingProfile.set(true);
    this.profileFeedback.set(null);
    try {
      const { error } = await this.supabase.updateMyProfile({
        full_name: this.editFullName(),
        avatar_url: this.editAvatarUrl(),
      });
      if (error) {
        this.profileFeedback.set({ ok: false, message: error });
      } else {
        this.profileFeedback.set({ ok: true, message: 'Tu perfil se actualizó correctamente.' });
      }
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async onSignOut(): Promise<void> {
    await this.supabase.signOut();
    this.updateTitle();
    await this.router.navigate(['/']);
  }
}
