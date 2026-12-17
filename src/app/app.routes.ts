import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.HomeComponent),
  },
  {
    path: 'edicion-actual',
    loadComponent: () =>
      import('./pages/current-edition/current-edition').then((m) => m.CurrentEditionComponent),
  },
  {
    path: 'contenido',
    loadComponent: () => import('./pages/blog-feed/blog-feed').then((m) => m.BlogFeedComponent),
  },
  {
    path: 'contenido/categories/:slug',
    loadComponent: () => import('./pages/blog-feed/blog-feed').then((m) => m.BlogFeedComponent),
  },
  {
    path: 'contenido/tags/:tag',
    loadComponent: () => import('./pages/blog-feed/blog-feed').then((m) => m.BlogFeedComponent),
  },
  {
    path: 'post/:slug',
    loadComponent: () =>
      import('./pages/post-detail/post-detail').then((m) => m.PostDetailComponent),
  },
  {
    path: 'quienes-somos',
    loadComponent: () => import('./pages/about/about').then((m) => m.AboutComponent),
  },
  {
    path: 'contacto',
    loadComponent: () => import('./pages/contact/contact').then((m) => m.ContactComponent),
  },
  {
    path: 'iniciar-sesion',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfileComponent),
  },
  {
    path: 'perfil',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfileComponent),
  },
  {
    path: 'admin',
    loadComponent: () => import('./pages/admin/admin').then((m) => m.AdminComponent),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
