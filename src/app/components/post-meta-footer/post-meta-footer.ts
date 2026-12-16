import { DecimalPipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { BlogPost } from '../../models/blog.models';
import { EsDatePipe } from '../../pipes/es-date.pipe';

@Component({
  selector: 'app-post-meta-footer',
  standalone: true,
  imports: [DecimalPipe, EsDatePipe],
  template: `
    <div
      class="post-meta-footer"
      [class.is-inverted]="inverted()"
      [class.is-compact]="compact()"
      [class.with-divider]="divider()"
    >
      <div class="meta-primary-group">
        <time [attr.datetime]="post().published_at">
          {{ post().published_at | esDate: 'short' }}
        </time>
        <span class="meta-sep" aria-hidden="true">&middot;</span>
        <span [attr.title]="post().reading_time_minutes + ' minutos de lectura'">
          {{ post().reading_time_minutes }} min{{ compact() ? '' : ' de lectura' }}
        </span>
      </div>

      <div class="meta-metrics-group">
        <span
          class="meta-metric"
          [attr.title]="post().views_count + ' visualizaciones'"
          [attr.aria-label]="post().views_count + ' visualizaciones'"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <span>{{ post().views_count | number }}</span>
        </span>

        <span
          class="meta-metric"
          [attr.title]="post().likes_count + ' me gusta'"
          [attr.aria-label]="post().likes_count + ' me gusta'"
        >
          <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
          <span>{{ post().likes_count | number }}</span>
        </span>

        <span
          class="meta-metric"
          [attr.title]="post().comments_count + ' comentarios'"
          [attr.aria-label]="post().comments_count + ' comentarios'"
        >
          <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>{{ post().comments_count | number }}</span>
        </span>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
    }

    .post-meta-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px 12px;
      font-family: var(--nm-font-sans);
      font-size: 12px;
      font-weight: 600;
      line-height: 16px;
      color: var(--nm-text-muted);
      font-variant-numeric: tabular-nums;
    }

    .post-meta-footer.with-divider {
      padding-top: 10px;
      border-top: 1px solid var(--nm-border);
    }

    .post-meta-footer.is-compact {
      font-size: 11.5px;
      gap: 5px 10px;
    }

    .post-meta-footer.is-inverted {
      color: var(--nm-menta-suave);
    }

    .post-meta-footer.is-inverted.with-divider {
      border-top-color: rgba(220, 239, 232, 0.28);
    }

    .meta-primary-group {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 5px;
    }

    .meta-sep {
      opacity: 0.7;
    }

    .meta-metrics-group {
      display: inline-flex;
      align-items: center;
      gap: 11px;
    }

    .meta-metric {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }

    .meta-metric svg {
      flex-shrink: 0;
      opacity: 0.85;
    }
  `,
})
export class PostMetaFooterComponent {
  readonly post = input.required<BlogPost>();
  readonly compact = input<boolean>(false);
  readonly inverted = input<boolean>(false);
  readonly divider = input<boolean>(false);
}
