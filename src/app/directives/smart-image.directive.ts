import { Directive, ElementRef, HostListener, OnInit, inject, input } from '@angular/core';
import {
  applyPersonFramingToElement,
  detectPersonFraming,
} from '../utils/person-framing.util';

@Directive({
  selector: 'img[appSmartImage]',
  standalone: true,
})
export class SmartImageDirective implements OnInit {
  private readonly el = inject<ElementRef<HTMLImageElement>>(ElementRef);

  readonly smartCategory = input<string>('');
  readonly smartHint = input<string>('');
  readonly forcePerson = input<boolean>(false);

  ngOnInit(): void {
    const img = this.el.nativeElement;
    if (img.complete && img.naturalWidth > 0) {
      void this.evaluate();
    }
  }

  @HostListener('load')
  onLoad(): void {
    void this.evaluate();
  }

  private async evaluate(): Promise<void> {
    const img = this.el.nativeElement;
    const result = await detectPersonFraming(img, {
      category: this.smartCategory(),
      hint: this.smartHint(),
      forcePerson: this.forcePerson(),
    });
    applyPersonFramingToElement(img, result);
  }
}
