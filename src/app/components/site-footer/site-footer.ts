import { Component, inject } from '@angular/core';
import { BlogService } from '../../services/blog.service';

@Component({
  selector: 'app-site-footer',
  standalone: true,
  templateUrl: './site-footer.html',
  styleUrl: './site-footer.scss',
})
export class SiteFooterComponent {
  protected readonly settings = inject(BlogService).siteSettings;
  protected readonly currentYear = new Date().getFullYear();
}
