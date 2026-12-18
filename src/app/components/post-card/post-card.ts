import { DecimalPipe } from '@angular/common';
import { Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SmartImageDirective } from '../../directives/smart-image.directive';
import { BlogPost } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';
import { SentenceCasePipe } from '../../pipes/sentence-case.pipe';
import { StripHtmlPipe } from '../../pipes/strip-html.pipe';
import { BlogService } from '../../services/blog.service';
import { resolveSectionDisplayTitle, resolveSectionTheme } from '../../utils/section-theme';

export type PostCardVariant = 'overlay' | 'editorial' | 'recent' | 'featured';

@Component({
  selector: 'app-post-card',
  standalone: true,
  imports: [RouterLink, DecimalPipe, EsDatePipe, StripHtmlPipe, SentenceCasePipe, SmartImageDirective],
  templateUrl: './post-card.html',
  styleUrl: './post-card.scss',
})
export class PostCardComponent {
  private readonly blogService = inject(BlogService);

  readonly post = input.required<BlogPost>();
  readonly variant = input<PostCardVariant>('editorial');

  protected readonly localLikes = signal<number | null>(null);

  protected get categoryAccentColor(): string {
    return resolveSectionTheme(this.post().category).accentColor;
  }

  protected get categorySoftBg(): string {
    return resolveSectionTheme(this.post().category).softBg;
  }

  protected get categoryDisplayLabel(): string {
    return resolveSectionDisplayTitle(this.post().category);
  }

  protected get likesCount(): number {
    return this.localLikes() ?? this.post().likes_count;
  }

  protected get isLiked(): boolean {
    return this.blogService.isLiked(this.post().id);
  }

  protected async onToggleLike(event: Event): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const res = await this.blogService.toggleLike(this.post());
    this.localLikes.set(res.likesCount);
  }
}
