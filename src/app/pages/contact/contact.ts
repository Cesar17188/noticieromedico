import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { BlogService } from '../../services/blog.service';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './contact.html',
  styleUrl: './contact.scss',
})
export class ContactComponent implements OnInit {
  private readonly blogService = inject(BlogService);
  private readonly titleService = inject(Title);

  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly subject = signal('');
  protected readonly message = signal('');
  protected readonly sending = signal(false);
  protected readonly feedback = signal<{ ok: boolean; message: string } | null>(null);

  ngOnInit(): void {
    this.titleService.setTitle('Contacto | Noticiero Médico Ecuador');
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
