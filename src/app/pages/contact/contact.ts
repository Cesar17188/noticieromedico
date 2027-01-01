import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BlogService } from '../../services/blog.service';
import { SITE_CANONICAL_ORIGIN, SeoService } from '../../services/seo.service';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './contact.html',
  styleUrl: './contact.scss',
})
export class ContactComponent implements OnInit {
  private readonly blogService = inject(BlogService);
  private readonly seo = inject(SeoService);

  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly subject = signal('');
  protected readonly message = signal('');
  protected readonly sending = signal(false);
  protected readonly feedback = signal<{ ok: boolean; message: string } | null>(null);

  ngOnInit(): void {
    const title = 'Contacto | Noticiero Médico Ecuador';
    const description =
      'Comunícate con el equipo editorial de Noticiero Médico Ecuador para enviar aportes científicos, notas de prensa o consultas institucionales.';
    const url = this.seo.buildCanonicalUrl('/contacto');

    this.seo.setPageMeta({
      title,
      description,
      path: '/contacto',
      jsonLd: [
        this.seo.buildOrganizationRef(),
        this.seo.buildWebSiteRef(),
        {
          '@type': 'ContactPage',
          '@id': `${url}#webpage`,
          url,
          name: title,
          description,
          inLanguage: 'es-EC',
          isPartOf: { '@id': `${SITE_CANONICAL_ORIGIN}/#website` },
          mainEntity: {
            '@type': 'ContactPoint',
            contactType: 'editorial',
            email: 'noticieromedico@gmail.com',
            areaServed: 'EC',
            availableLanguage: ['Spanish'],
          },
        },
        this.seo.buildBreadcrumbSchema([
          { name: 'Portada', path: '/' },
          { name: 'Contacto', path: '/contacto' },
        ]),
      ],
    });
  }

  protected async onSubmit(): Promise<void> {
    if (!this.name().trim() || !this.email().trim() || !this.message().trim()) return;
    this.sending.set(true);
    try {
      const res = await this.blogService.sendContactMessage({
        name: this.name(),
        email: this.email(),
        subject: this.subject(),
        message: this.message(),
      });
      this.feedback.set(res);
      if (res.ok) {
        this.name.set('');
        this.email.set('');
        this.subject.set('');
        this.message.set('');
      }
    } finally {
      this.sending.set(false);
    }
  }
}
