import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FONT_OPTIONS } from '../../models/blog.models';
import { BlogService } from '../../services/blog.service';
import {
  formatArticleContentHtml,
  normalizeHeadingElement,
  stripConflictingInlineTypography,
  styleAuthorElement,
} from '../../utils/article-format.util';

const MAX_HISTORY = 100;

@Component({
  selector: 'app-rich-text-editor',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './rich-text-editor.html',
  styleUrl: './rich-text-editor.scss',
})
export class RichTextEditorComponent implements AfterViewInit, OnDestroy {
  private readonly blogService = inject(BlogService);

  readonly value = input<string>('');
  readonly mode = input<'full' | 'compact'>('full');
  readonly placeholder = input<string>('');
  readonly minHeight = input<string>('320px');
  readonly titleFont = input<string>('');
  readonly bodyFont = input<string>('');
  readonly titleSize = input<number>(40);
  readonly bodySize = input<number>(18);
  readonly baseWeight = input<string>('');
  readonly baseStyle = input<string>('');

  readonly valueChange = output<string>();

  protected readonly editorEl = viewChild<ElementRef<HTMLDivElement>>('editorSurface');

  protected readonly fontOptions = FONT_OPTIONS;
  protected readonly inlineSizes = [
    '12px',
    '14px',
    '16px',
    '18px',
    '20px',
    '22px',
    '24px',
    '28px',
    '32px',
    '36px',
    '40px',
    '48px',
    '56px',
  ];

  protected readonly lineHeightOptions = [
    { label: '1.0 (Sin espacio extra)', value: '1' },
    { label: '1.15 (Ajustado)', value: '1.15' },
    { label: '1.35 (Compacto)', value: '1.35' },
    { label: '1.5 (Normal)', value: '1.5' },
    { label: '1.75 (Amplio)', value: '1.75' },
    { label: '2.0 (Doble)', value: '2' },
    { label: '2.5 (Muy amplio)', value: '2.5' },
    { label: 'Quitar interlineado', value: 'reset' },
  ];

  protected readonly paragraphSpacingOptions = [
    { label: '0px (Quitar espacio)', value: '0px' },
    { label: '6px (Pequeño)', value: '6px' },
    { label: '12px (Medio)', value: '12px' },
    { label: '20px (Amplio)', value: '20px' },
    { label: '32px (Grande)', value: '32px' },
    { label: 'Restaurar defecto', value: 'reset' },
  ];

  protected readonly htmlMode = signal(false);
  protected readonly rawHtml = signal('');
  protected readonly canUndo = signal(false);
  protected readonly canRedo = signal(false);

  // Estado activo detectado en el cursor / texto seleccionado
  protected readonly activeBlock = signal('p');
  protected readonly activeFont = signal('');
  protected readonly activeFontLabel = signal('');
  protected readonly activeFontSize = signal('');
  protected readonly activeBold = signal(false);
  protected readonly activeItalic = signal(false);
  protected readonly activeUnderline = signal(false);
  protected readonly activeStrike = signal(false);
  protected readonly activeSuperscript = signal(false);
  protected readonly activeSubscript = signal(false);
  protected readonly activeAlign = signal<'left' | 'center' | 'right' | 'justify'>('left');
  protected readonly activeUnorderedList = signal(false);
  protected readonly activeOrderedList = signal(false);
  protected readonly activeTextColor = signal('#181818');
  protected readonly activeBgColor = signal('#fff3a8');
  protected readonly activeHasBgColor = signal(false);
  protected readonly activeLineHeight = signal('');
  protected readonly activeParagraphSpacing = signal('');
  protected readonly activeFirstLineIndent = signal(false);
  protected readonly activeIndentPx = signal(0);
  protected readonly hasFocusSelection = signal(false);

  protected readonly availableSizes = computed(() => {
    const current = this.activeFontSize();
    if (!current || this.inlineSizes.includes(current)) {
      return this.inlineSizes;
    }
    const merged = [...this.inlineSizes, current];
    return merged.sort((a, b) => parseFloat(a) - parseFloat(b));
  });

  protected readonly activeStylesSummary = computed(() => {
    const tags: string[] = [];
    if (this.activeBold()) tags.push('Negrita');
    if (this.activeItalic()) tags.push('Cursiva');
    if (this.activeUnderline()) tags.push('Subrayado');
    if (this.activeStrike()) tags.push('Tachado');
    if (this.activeSuperscript()) tags.push('Superíndice');
    if (this.activeSubscript()) tags.push('Subíndice');
    return tags.length > 0 ? tags.join(', ') : 'Normal';
  });

  // Popover de tabla
  protected readonly tablePopoverOpen = signal(false);
  protected readonly tableRows = signal(3);
  protected readonly tableCols = signal(3);
  protected readonly tableWithHeader = signal(true);

  // Popover de enlace
  protected readonly linkPopoverOpen = signal(false);
  protected readonly linkUrl = signal('https://');
  protected readonly linkLabel = signal('');

  // Popover de imagen
  protected readonly imagePopoverOpen = signal(false);
  protected readonly imageUrl = signal('');
  protected readonly imageCaption = signal('');
  protected readonly imageHasPerson = signal(false);
  protected readonly uploadingImg = signal(false);

  private savedRange: Range | null = null;
  private lastEmitted = '';
  private history: string[] = [];
  private historyIndex = -1;
  private typingTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly onDocumentSelectionChange = (): void => {
    if (this.htmlMode()) return;
    const surface = this.editorEl()?.nativeElement;
    if (!surface) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const anchor = sel.anchorNode;
    if (!anchor || !surface.contains(anchor)) return;
    this.savedRange = sel.getRangeAt(0).cloneRange();
    this.inspectActiveFormatting();
  };

  constructor() {
    effect(() => {
      const incoming = this.value() ?? '';
      if (incoming === this.lastEmitted) return;
      this.lastEmitted = incoming;
      this.rawHtml.set(incoming);
      this.resetHistory(incoming);
      const surface = this.editorEl()?.nativeElement;
      if (surface && !this.htmlMode() && surface.innerHTML !== incoming) {
        surface.innerHTML = incoming;
      }
    });
  }

  ngAfterViewInit(): void {
    const surface = this.editorEl()?.nativeElement;
    const initial = this.value() || (this.mode() === 'compact' ? '' : '<p></p>');
    if (surface) {
      surface.innerHTML = initial;
    }
    this.rawHtml.set(initial);
    this.lastEmitted = initial;
    if (this.history.length === 0) {
      this.resetHistory(initial);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('selectionchange', this.onDocumentSelectionChange);
    }
  }

  ngOnDestroy(): void {
    this.clearTypingTimer();
    if (typeof document !== 'undefined') {
      document.removeEventListener('selectionchange', this.onDocumentSelectionChange);
    }
  }

  protected get editorStyle(): Record<string, string> {
    const styles: Record<string, string> = {
      '--post-title-font': this.titleFont() || 'var(--nm-font-display)',
      '--post-body-font': this.bodyFont() || 'var(--nm-font-sans)',
      '--post-title-size': `${this.titleSize() || 40}px`,
      '--post-body-size': `${this.bodySize() || 18}px`,
      minHeight: this.minHeight(),
    };
    if (this.mode() === 'compact') {
      if (this.bodyFont()) styles['fontFamily'] = this.bodyFont();
      if (this.bodySize()) styles['fontSize'] = `${this.bodySize()}px`;
      if (this.baseWeight()) styles['fontWeight'] = this.baseWeight();
      if (this.baseStyle()) styles['fontStyle'] = this.baseStyle();
    }
    return styles;
  }

  /* ========================================================================
   * DETECCIÓN EN VIVO DE VARIABLES DE FUENTE DE LA SELECCIÓN ACTUAL
   * ======================================================================== */

  protected inspectActiveFormatting(): void {
    const surface = this.editorEl()?.nativeElement;
    if (!surface || this.htmlMode()) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!surface.contains(range.commonAncestorContainer)) return;

    // Determinar el elemento más específico en la selección (palabra, letra o símbolo)
    const targetEl = this.resolveSelectionElement(range, surface);
    if (!targetEl) return;

    this.hasFocusSelection.set(true);

    const computedStyle = window.getComputedStyle(targetEl);

    // 1. Fuente (font-family)
    const matchedFont = this.matchFontOption(computedStyle.fontFamily);
    this.activeFont.set(matchedFont?.value ?? '');
    this.activeFontLabel.set(
      matchedFont?.label.split(' (')[0] ??
        computedStyle.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim() ??
        '',
    );

    // 2. Tamaño de fuente (px)
    const px = Math.round(parseFloat(computedStyle.fontSize));
    this.activeFontSize.set(Number.isFinite(px) && px > 0 ? `${px}px` : '');

    // 3. Negrita, cursiva, subrayado, tachado, superíndice, subíndice
    const weightNum = parseInt(computedStyle.fontWeight, 10);
    const isBold =
      this.safeQueryState('bold') ||
      computedStyle.fontWeight === 'bold' ||
      (Number.isFinite(weightNum) && weightNum >= 600);
    this.activeBold.set(isBold);

    const isItalic = this.safeQueryState('italic') || computedStyle.fontStyle === 'italic';
    this.activeItalic.set(isItalic);

    const deco = this.collectTextDecoration(targetEl, surface);
    this.activeUnderline.set(this.safeQueryState('underline') || deco.includes('underline'));
    this.activeStrike.set(this.safeQueryState('strikeThrough') || deco.includes('line-through'));

    this.activeSuperscript.set(
      this.safeQueryState('superscript') || Boolean(targetEl.closest('sup')),
    );
    this.activeSubscript.set(this.safeQueryState('subscript') || Boolean(targetEl.closest('sub')));

    // 4. Colores (texto y resaltado)
    this.activeTextColor.set(this.rgbToHex(computedStyle.color) ?? '#181818');
    const bg = this.findNearestBackgroundColor(targetEl, surface);
    if (bg) {
      this.activeBgColor.set(bg);
      this.activeHasBgColor.set(true);
    } else {
      this.activeBgColor.set('#fff3a8');
      this.activeHasBgColor.set(false);
    }

    // 5. Bloque, alineación, listas, interlineado, espacio de párrafo y sangría
    const blockEl = this.findNearestBlock(targetEl, surface) ?? surface;
    const tag = blockEl.tagName.toLowerCase();
    if (blockEl.closest('.nm-references')) {
      this.activeBlock.set('references');
    } else if (blockEl.classList.contains('nm-article-author')) {
      this.activeBlock.set('author');
    } else if (blockEl.classList.contains('nm-author-affiliation')) {
      this.activeBlock.set('author-meta');
    } else {
      this.activeBlock.set(['p', 'h2', 'h3', 'h4', 'blockquote'].includes(tag) ? tag : 'p');
    }

    const blockStyle = window.getComputedStyle(blockEl);
    const align = blockStyle.textAlign;
    if (align === 'center') this.activeAlign.set('center');
    else if (align === 'right' || align === 'end') this.activeAlign.set('right');
    else if (align === 'justify') this.activeAlign.set('justify');
    else this.activeAlign.set('left');

    this.activeUnorderedList.set(
      this.safeQueryState('insertUnorderedList') || Boolean(targetEl.closest('ul')),
    );
    this.activeOrderedList.set(
      this.safeQueryState('insertOrderedList') || Boolean(targetEl.closest('ol')),
    );

    // Interlineado
    const inlineLh = blockEl.style.lineHeight;
    if (inlineLh) {
      this.activeLineHeight.set(inlineLh);
    } else {
      const lhPx = parseFloat(blockStyle.lineHeight);
      const fsPx = parseFloat(blockStyle.fontSize);
      if (Number.isFinite(lhPx) && Number.isFinite(fsPx) && fsPx > 0) {
        const ratio = lhPx / fsPx;
        const nearest = this.lineHeightOptions.find(
          (o) => o.value !== 'reset' && Math.abs(parseFloat(o.value) - ratio) < 0.08,
        );
        this.activeLineHeight.set(nearest?.value ?? '');
      } else {
        this.activeLineHeight.set('');
      }
    }

    // Espacio entre párrafos
    const inlineMb = blockEl.style.marginBottom;
    this.activeParagraphSpacing.set(
      this.paragraphSpacingOptions.some((o) => o.value === inlineMb) ? inlineMb : '',
    );

    // Sangría
    const padLeft = parseInt(blockEl.style.paddingLeft || '0', 10) || 0;
    this.activeIndentPx.set(padLeft);
    const textIndent = parseFloat(blockStyle.textIndent || '0');
    this.activeFirstLineIndent.set(Number.isFinite(textIndent) && textIndent > 1);
  }

  private resolveSelectionElement(range: Range, surface: HTMLElement): HTMLElement | null {
    let node: Node | null = range.startContainer;

    // Si hay texto seleccionado y el inicio cae en un contenedor de elementos, bajar al hijo seleccionado
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      const child = el.childNodes[range.startOffset] ?? el.childNodes[range.startOffset - 1];
      if (child) node = child;
    }

    // Si el inicio está justo al final de un nodo de texto y la selección continúa al siguiente nodo
    if (!range.collapsed && node.nodeType === Node.TEXT_NODE) {
      const textLen = node.textContent?.length ?? 0;
      if (range.startOffset >= textLen && node.nextSibling) {
        node = node.nextSibling;
      }
    }

    let el =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as HTMLElement)
        : (node.parentElement as HTMLElement | null);

    while (el && el !== surface && el.tagName === 'BR') {
      el = el.parentElement;
    }

    return el && surface.contains(el) ? el : surface;
  }

  private findNearestBlock(el: HTMLElement, surface: HTMLElement): HTMLElement | null {
    const blockTags = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE']);
    let curr: HTMLElement | null = el;
    while (curr && curr !== surface) {
      if (blockTags.has(curr.tagName)) return curr;
      curr = curr.parentElement;
    }
    return null;
  }

  private collectTextDecoration(el: HTMLElement, surface: HTMLElement): string {
    let deco = '';
    let curr: HTMLElement | null = el;
    while (curr && curr !== surface.parentElement) {
      deco += ' ' + window.getComputedStyle(curr).textDecorationLine;
      if (curr.tagName === 'U') deco += ' underline';
      if (curr.tagName === 'S' || curr.tagName === 'STRIKE') deco += ' line-through';
      curr = curr.parentElement;
    }
    return deco;
  }

  private findNearestBackgroundColor(el: HTMLElement, surface: HTMLElement): string | null {
    let curr: HTMLElement | null = el;
    while (curr && curr !== surface) {
      const bg = window.getComputedStyle(curr).backgroundColor;
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
        const hex = this.rgbToHex(bg);
        if (hex && hex.toLowerCase() !== '#ffffff') {
          return hex;
        }
      }
      curr = curr.parentElement;
    }
    return null;
  }

  private matchFontOption(computedFamily: string) {
    const firstFamily = computedFamily
      .split(',')[0]
      ?.replace(/['"]/g, '')
      .trim()
      .toLowerCase();
    if (!firstFamily) return undefined;
    return this.fontOptions.find((opt) => {
      const optPrimary = opt.value
        .split(',')[0]
        ?.replace(/['"]/g, '')
        .trim()
        .toLowerCase();
      return optPrimary === firstFamily || opt.value.toLowerCase().includes(firstFamily);
    });
  }

  private rgbToHex(color: string): string | null {
    const match = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (!match) return null;
    const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
  }

  private safeQueryState(command: string): boolean {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  }

  /* ========================================================================
   * HISTORIAL DESHACER / REHACER (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z)
   * ======================================================================== */

  private resetHistory(initialHtml: string): void {
    this.clearTypingTimer();
    this.history = [initialHtml];
    this.historyIndex = 0;
    this.syncUndoRedoSignals();
  }

  private pushHistory(html: string): void {
    this.clearTypingTimer();
    if (this.history[this.historyIndex] === html) {
      this.syncUndoRedoSignals();
      return;
    }
    if (this.historyIndex < this.history.length - 1) {
      this.history = this.history.slice(0, this.historyIndex + 1);
    }
    this.history.push(html);
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
    }
    this.historyIndex = this.history.length - 1;
    this.syncUndoRedoSignals();
  }

  private scheduleTypingHistory(html: string): void {
    this.clearTypingTimer();
    this.typingTimer = setTimeout(() => {
      this.typingTimer = null;
      this.pushHistory(html);
    }, 350);
  }

  private flushPendingHistory(): void {
    if (this.typingTimer) {
      this.clearTypingTimer();
      this.pushHistory(this.rawHtml());
    }
  }

  private clearTypingTimer(): void {
    if (this.typingTimer) {
      clearTimeout(this.typingTimer);
      this.typingTimer = null;
    }
  }

  private syncUndoRedoSignals(): void {
    this.canUndo.set(this.historyIndex > 0 || this.typingTimer !== null);
    this.canRedo.set(this.historyIndex < this.history.length - 1);
  }

  protected undo(): void {
    this.flushPendingHistory();
    if (this.historyIndex <= 0) return;
    this.historyIndex -= 1;
    this.applyHistorySnapshot(this.history[this.historyIndex]);
  }

  protected redo(): void {
    this.clearTypingTimer();
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex += 1;
    this.applyHistorySnapshot(this.history[this.historyIndex]);
  }

  private applyHistorySnapshot(html: string): void {
    this.rawHtml.set(html);
    this.lastEmitted = html;
    const surface = this.editorEl()?.nativeElement;
    if (surface && !this.htmlMode()) {
      surface.innerHTML = html;
      this.placeCaretAtEnd(surface);
      this.inspectActiveFormatting();
    }
    this.syncUndoRedoSignals();
    this.valueChange.emit(html);
  }

  private placeCaretAtEnd(el: HTMLElement): void {
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
    this.savedRange = range.cloneRange();
  }

  /* ========================================================================
   * SELECCIÓN Y TECLADO
   * ======================================================================== */

  protected saveSelection(): void {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      this.savedRange = sel.getRangeAt(0).cloneRange();
      this.inspectActiveFormatting();
    }
  }

  private restoreSelection(): void {
    const surface = this.editorEl()?.nativeElement;
    if (surface) surface.focus();
    if (this.savedRange) {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(this.savedRange);
      }
    }
  }

  protected onSurfaceKeydown(event: KeyboardEvent): void {
    const isMod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (isMod && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undo();
      return;
    }
    if (isMod && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault();
      this.redo();
      return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey) {
        this.adjustIndent(-28);
      } else {
        this.adjustIndent(28);
      }
      return;
    }

    if (this.mode() === 'compact' && event.key === 'Enter') {
      event.preventDefault();
      this.insertLineBreak();
    }
  }

  protected onCodeKeydown(event: KeyboardEvent): void {
    const isMod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (isMod && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.undo();
      return;
    }
    if (isMod && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault();
      this.redo();
    }
  }

  protected insertLineBreak(): void {
    if (this.htmlMode()) return;
    this.flushPendingHistory();
    this.restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    range.deleteContents();
    const br = document.createElement('br');
    range.insertNode(br);

    const nextNode = br.nextSibling;
    if (!nextNode) {
      const zwsp = document.createTextNode('\u200B');
      br.after(zwsp);
      range.setStart(zwsp, 1);
    } else {
      range.setStartAfter(br);
    }
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    this.saveSelection();
    this.emitCurrentSurface(true);
  }

  protected onSurfaceInput(): void {
    this.emitCurrentSurface(false);
    this.inspectActiveFormatting();
  }

  protected onSurfacePaste(): void {
    if (this.mode() !== 'full' || this.htmlMode()) return;
    // Tras pegar desde Word/Docs/web, normalizamos encabezados, autores, espacios y referencias
    setTimeout(() => {
      const surface = this.editorEl()?.nativeElement;
      if (!surface) return;
      const formatted = formatArticleContentHtml(surface.innerHTML);
      if (formatted !== surface.innerHTML) {
        surface.innerHTML = formatted;
      }
      this.emitCurrentSurface(true);
      this.inspectActiveFormatting();
    }, 0);
  }

  protected autoFormatArticle(): void {
    if (this.mode() !== 'full' || this.htmlMode()) return;
    const surface = this.editorEl()?.nativeElement;
    if (!surface) return;
    this.flushPendingHistory();
    const formatted = formatArticleContentHtml(surface.innerHTML);
    surface.innerHTML = formatted;
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  private emitCurrentSurface(recordImmediately: boolean): void {
    const surface = this.editorEl()?.nativeElement;
    if (!surface) return;
    const html = surface.innerHTML.replace(/\u200B/g, '');
    this.rawHtml.set(html);
    this.lastEmitted = html;
    if (recordImmediately) {
      this.pushHistory(html);
    } else {
      this.scheduleTypingHistory(html);
      this.syncUndoRedoSignals();
    }
    this.valueChange.emit(html);
  }

  protected onRawHtmlChange(html: string): void {
    this.rawHtml.set(html);
    this.lastEmitted = html;
    this.scheduleTypingHistory(html);
    this.syncUndoRedoSignals();
    this.valueChange.emit(html);
  }

  protected toggleHtmlMode(): void {
    this.flushPendingHistory();
    const nextMode = !this.htmlMode();
    this.closePopovers();
    this.htmlMode.set(nextMode);
    if (!nextMode) {
      setTimeout(() => {
        const surface = this.editorEl()?.nativeElement;
        if (surface) {
          surface.innerHTML = this.rawHtml();
        }
      });
    }
  }

  protected exec(command: string, value?: string): void {
    if (this.htmlMode()) return;
    this.flushPendingHistory();
    this.restoreSelection();
    document.execCommand(command, false, value);
    this.saveSelection();
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  protected applyBlockTag(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const tag = select.value;
    if (!tag || this.htmlMode()) return;
    this.flushPendingHistory();
    this.restoreSelection();

    if (tag === 'author' || tag === 'author-meta') {
      const blocks = this.getSelectedBlocks();
      const kind = tag === 'author' ? 'author' : 'affiliation';
      for (const block of blocks) {
        if (block.tagName !== 'P') {
          const p = document.createElement('p');
          p.innerHTML = block.innerHTML;
          block.replaceWith(p);
          styleAuthorElement(p, kind);
        } else {
          styleAuthorElement(block, kind);
        }
      }
      this.saveSelection();
      this.emitCurrentSurface(true);
      this.inspectActiveFormatting();
      return;
    }

    if (tag === 'references') {
      this.applyReferencesBlock();
      return;
    }

    document.execCommand('formatBlock', false, `<${tag}>`);

    const blocks = this.getSelectedBlocks();
    for (const block of blocks) {
      block.classList.remove('nm-article-author', 'nm-author-affiliation');
      if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
        normalizeHeadingElement(block);
      }
    }

    this.saveSelection();
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  private applyReferencesBlock(): void {
    const surface = this.editorEl()?.nativeElement;
    if (!surface) return;

    const blocks = this.getSelectedBlocks();
    if (blocks.length === 0) return;

    // Si todos los bloques seleccionados ya están dentro de .nm-references, solo limpiamos estilos
    const existingWrapper = blocks[0].closest('.nm-references') as HTMLElement | null;
    if (existingWrapper && surface.contains(existingWrapper)) {
      stripConflictingInlineTypography(existingWrapper);
      this.saveSelection();
      this.emitCurrentSurface(true);
      this.inspectActiveFormatting();
      return;
    }

    // Subir hasta los nodos directos hijos de la superficie (para envolver <ol>/<ul> completos si aplica)
    const topNodes: HTMLElement[] = [];
    for (const block of blocks) {
      let node: HTMLElement = block;
      while (node.parentElement && node.parentElement !== surface) {
        node = node.parentElement;
      }
      if (node.parentElement === surface && !topNodes.includes(node)) {
        topNodes.push(node);
      }
    }
    if (topNodes.length === 0) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'nm-references';
    topNodes[0].before(wrapper);
    for (const node of topNodes) {
      stripConflictingInlineTypography(node);
      wrapper.appendChild(node);
    }

    this.saveSelection();
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  protected applyInlineFontFamily(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const family = select.value;
    if (!family || this.htmlMode()) return;
    this.wrapSelectionWithStyle({ fontFamily: family });
    this.inspectActiveFormatting();
  }

  protected applyInlineFontSize(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const size = select.value;
    if (!size || this.htmlMode()) return;
    this.wrapSelectionWithStyle({ fontSize: size });
    this.inspectActiveFormatting();
  }

  protected applyTextColor(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.exec('foreColor', input.value);
  }

  protected applyHighlightColor(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.exec('hiliteColor', input.value);
  }

  /* ========== INTERLINEADO, ESPACIO ENTRE PÁRRAFOS Y SANGRÍA ========== */

  protected applyLineHeight(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const value = select.value;
    if (!value || this.htmlMode()) return;

    this.flushPendingHistory();
    const blocks = this.getSelectedBlocks();
    if (blocks.length > 0) {
      for (const block of blocks) {
        block.style.lineHeight = value === 'reset' ? '' : value;
      }
      this.saveSelection();
      this.emitCurrentSurface(true);
    } else if (value !== 'reset') {
      this.wrapSelectionWithStyle({ lineHeight: value, display: 'inline-block' });
    }
    this.inspectActiveFormatting();
  }

  protected applyParagraphSpacing(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const value = select.value;
    if (!value || this.htmlMode()) return;

    this.flushPendingHistory();
    const blocks = this.getSelectedBlocks();
    for (const block of blocks) {
      block.style.marginBottom = value === 'reset' ? '' : value;
      if (value === '0px') {
        block.style.marginTop = '0px';
      } else if (value === 'reset') {
        block.style.marginTop = '';
      }
    }
    this.saveSelection();
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  protected adjustIndent(deltaPx: number): void {
    if (this.htmlMode()) return;
    this.flushPendingHistory();
    const blocks = this.getSelectedBlocks();
    for (const block of blocks) {
      const current = parseInt(block.style.paddingLeft || '0', 10) || 0;
      const next = Math.max(0, Math.min(224, current + deltaPx));
      block.style.paddingLeft = next > 0 ? `${next}px` : '';
      if (next === 0 && deltaPx < 0) {
        block.style.marginLeft = '';
        block.style.textIndent = '';
      }
    }
    this.saveSelection();
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  protected toggleFirstLineIndent(): void {
    if (this.htmlMode()) return;
    this.flushPendingHistory();
    const blocks = this.getSelectedBlocks();
    for (const block of blocks) {
      const hasIndent = Boolean(block.style.textIndent && block.style.textIndent !== '0px');
      block.style.textIndent = hasIndent ? '' : '2em';
    }
    this.saveSelection();
    this.emitCurrentSurface(true);
    this.inspectActiveFormatting();
  }

  private getSelectedBlocks(): HTMLElement[] {
    this.restoreSelection();
    const surface = this.editorEl()?.nativeElement;
    if (!surface) return [];

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return [];

    const blockTags = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE']);
    const findBlock = (node: Node | null): HTMLElement | null => {
      let curr: Node | null = node;
      while (curr && curr !== surface) {
        if (curr.nodeType === Node.ELEMENT_NODE && blockTags.has((curr as HTMLElement).tagName)) {
          return curr as HTMLElement;
        }
        curr = curr.parentNode;
      }
      return null;
    };

    const range = sel.getRangeAt(0);
    const results: HTMLElement[] = [];

    const candidates = Array.from(
      surface.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, blockquote'),
    ) as HTMLElement[];
    for (const el of candidates) {
      if (range.intersectsNode(el)) {
        if (!results.some((existing) => existing.contains(el))) {
          results.push(el);
        }
      }
    }

    if (results.length > 0) return results;

    const single = findBlock(range.startContainer);
    if (single) return [single];

    if (surface.childNodes.length > 0) {
      const wrapper = document.createElement('div');
      while (surface.firstChild) {
        wrapper.appendChild(surface.firstChild);
      }
      surface.appendChild(wrapper);
      const newRange = document.createRange();
      newRange.selectNodeContents(wrapper);
      newRange.collapse(false);
      sel.removeAllRanges();
      sel.addRange(newRange);
      return [wrapper];
    }

    return [];
  }

  private wrapSelectionWithStyle(styles: Partial<CSSStyleDeclaration>): void {
    this.flushPendingHistory();
    this.restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    const span = document.createElement('span');
    Object.assign(span.style, styles);

    if (range.collapsed) {
      span.innerHTML = '&#8203;';
      range.insertNode(span);
      const newRange = document.createRange();
      newRange.setStart(span, 1);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    } else {
      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
      const newRange = document.createRange();
      newRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }

    this.saveSelection();
    this.emitCurrentSurface(true);
  }

  /* ========== TABLAS ========== */

  protected toggleTablePopover(): void {
    this.saveSelection();
    const next = !this.tablePopoverOpen();
    this.closePopovers();
    this.tablePopoverOpen.set(next);
  }

  protected insertTable(): void {
    this.flushPendingHistory();
    const rows = Math.max(1, Math.min(20, Number(this.tableRows()) || 3));
    const cols = Math.max(1, Math.min(10, Number(this.tableCols()) || 3));
    const withHeader = this.tableWithHeader();

    let html = '<div class="nm-table-scroll"><table class="nm-clinical-table">';
    if (withHeader) {
      html += '<thead><tr>';
      for (let c = 1; c <= cols; c++) {
        html += `<th>Columna ${c}</th>`;
      }
      html += '</tr></thead>';
    }
    html += '<tbody>';
    const bodyRows = withHeader ? Math.max(1, rows - 1) : rows;
    for (let r = 1; r <= bodyRows; r++) {
      html += '<tr>';
      for (let c = 1; c <= cols; c++) {
        html += `<td>Dato ${r}.${c}</td>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table></div><p><br></p>';

    this.restoreSelection();
    document.execCommand('insertHTML', false, html);
    this.tablePopoverOpen.set(false);
    this.emitCurrentSurface(true);
  }

  protected addTableRow(): void {
    this.flushPendingHistory();
    const cell = this.getActiveTableCell();
    if (!cell) return;
    const row = cell.parentElement as HTMLTableRowElement | null;
    const section = row?.parentElement;
    if (!row || !section) return;
    const colCount = row.cells.length;
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i++) {
      const td = document.createElement('td');
      td.textContent = 'Nuevo dato';
      newRow.appendChild(td);
    }
    if (section.tagName === 'THEAD') {
      const tbody = section.parentElement?.querySelector('tbody');
      tbody?.prepend(newRow);
    } else {
      row.after(newRow);
    }
    this.emitCurrentSurface(true);
  }

  protected addTableColumn(): void {
    this.flushPendingHistory();
    const cell = this.getActiveTableCell();
    const table = cell?.closest('table');
    if (!table) return;
    table.querySelectorAll('tr').forEach((tr) => {
      const isHeader = tr.parentElement?.tagName === 'THEAD' || tr.querySelector('th') !== null;
      const newCell = document.createElement(isHeader ? 'th' : 'td');
      newCell.textContent = isHeader ? 'Nueva col.' : 'Dato';
      tr.appendChild(newCell);
    });
    this.emitCurrentSurface(true);
  }

  protected removeActiveTable(): void {
    this.flushPendingHistory();
    const cell = this.getActiveTableCell();
    const table = cell?.closest('table');
    if (!table) return;
    const wrapper = table.closest('.nm-table-scroll');
    if (wrapper) {
      wrapper.remove();
    } else {
      table.remove();
    }
    this.emitCurrentSurface(true);
  }

  private getActiveTableCell(): HTMLTableCellElement | null {
    this.restoreSelection();
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    if (!anchor) return null;
    const el = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
    return (el?.closest('td, th') as HTMLTableCellElement | null) ?? null;
  }

  /* ========== ENLACES ========== */

  protected toggleLinkPopover(): void {
    this.saveSelection();
    const sel = window.getSelection();
    this.linkLabel.set(sel?.toString() || '');
    this.linkUrl.set('https://');
    const next = !this.linkPopoverOpen();
    this.closePopovers();
    this.linkPopoverOpen.set(next);
  }

  protected insertLink(): void {
    const url = this.linkUrl().trim();
    if (!url) return;
    this.flushPendingHistory();
    const text = this.linkLabel().trim() || url;
    this.restoreSelection();
    const safeHref = url.replace(/"/g, '&quot;');
    document.execCommand(
      'insertHTML',
      false,
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${text}</a>`,
    );
    this.linkPopoverOpen.set(false);
    this.emitCurrentSurface(true);
  }

  /* ========== IMÁGENES EN CUERPO ========== */

  protected toggleImagePopover(): void {
    this.saveSelection();
    const next = !this.imagePopoverOpen();
    this.closePopovers();
    this.imagePopoverOpen.set(next);
  }

  protected async onInlineImageFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.uploadingImg.set(true);
    try {
      const res = await this.blogService.uploadImage(file);
      if (res.url) {
        this.imageUrl.set(res.url);
      }
    } finally {
      this.uploadingImg.set(false);
      input.value = '';
    }
  }

  protected insertImage(): void {
    const src = this.imageUrl().trim();
    if (!src) return;
    this.flushPendingHistory();
    const caption = this.imageCaption().trim();
    const isPerson = this.imageHasPerson();
    const figClass = isPerson ? ' class="has-person-closeup"' : '';
    const imgAttrs = isPerson ? ' class="nm-person-closeup" data-person="true"' : '';
    const altText = caption || (isPerson ? 'Retrato del artículo' : 'Imagen del artículo');
    const figureHtml = caption
      ? `<figure${figClass}><img src="${src}" alt="${altText}"${imgAttrs} /><figcaption>${caption}</figcaption></figure><p><br></p>`
      : `<figure${figClass}><img src="${src}" alt="${altText}"${imgAttrs} /></figure><p><br></p>`;

    this.restoreSelection();
    document.execCommand('insertHTML', false, figureHtml);
    this.imageUrl.set('');
    this.imageCaption.set('');
    this.imageHasPerson.set(false);
    this.imagePopoverOpen.set(false);
    this.emitCurrentSurface(true);
  }

  protected closePopovers(): void {
    this.tablePopoverOpen.set(false);
    this.linkPopoverOpen.set(false);
    this.imagePopoverOpen.set(false);
  }
}
