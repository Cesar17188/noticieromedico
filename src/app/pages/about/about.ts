import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_CANONICAL_ORIGIN, SeoService } from '../../services/seo.service';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './about.html',
  styleUrl: './about.scss',
})
export class AboutComponent implements OnInit {
  private readonly seo = inject(SeoService);

  ngOnInit(): void {
    const title = 'Quiénes Somos | Noticiero Médico Ecuador';
    const description =
      'Conoce la historia, misión editorial y trayectoria de Noticiero Médico Ecuador, primera revista ecuatoriana dedicada a la salud y ciencia médica.';
    const url = this.seo.buildCanonicalUrl('/quienes-somos');

    this.seo.setPageMeta({
      title,
      description,
      path: '/quienes-somos',
      jsonLd: [
        this.seo.buildOrganizationRef(),
        this.seo.buildWebSiteRef(),
        {
          '@type': 'AboutPage',
          '@id': `${url}#webpage`,
          url,
          name: title,
          description,
          inLanguage: 'es-EC',
          mainEntity: { '@id': `${SITE_CANONICAL_ORIGIN}/#organization` },
          isPartOf: { '@id': `${SITE_CANONICAL_ORIGIN}/#website` },
        },
        this.seo.buildBreadcrumbSchema([
          { name: 'Portada', path: '/' },
          { name: 'Quiénes Somos', path: '/quienes-somos' },
        ]),
      ],
    });
  }
}
