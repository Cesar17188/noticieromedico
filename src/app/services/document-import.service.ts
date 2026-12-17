import { Injectable, inject } from '@angular/core';
import { Category } from '../models/blog.models';
import { stripHtml } from '../pipes/strip-html.pipe';
import { formatArticleContentHtml } from '../utils/article-format.util';
import { BlogService } from './blog.service';

export interface ParsedDocumentResult {
  fileName: string;
  rawBlocksHtml: string[];
  detectedSectionRaw: string;
  matchedCategory: Category | null;
  titleHtml: string;
  subtitleHtml: string;
  hasSubtitle: boolean;
  bodyHtml: string;
  excerpt: string;
  readingTimeMinutes: number;
  coverImageUrl: string | null;
  uploadedImagesCount: number;
  embeddedImagesCount: number;
  tablesCount: number;
  warnings: string[];
}

@Injectable({
  providedIn: 'root',
})
export class DocumentImportService {
  private readonly blogService = inject(BlogService);

  /**
   * Importa un archivo .docx (Word o Google Docs exportado como .docx), .html o .txt,
   * extrae y sube sus imágenes incrustadas a Supabase Storage ('blog-media')
   * y lo estructura automáticamente según el formato de Noticiero Médico:
   *  - Línea 1: Sección (Categoría)
   *  - Línea 2: Título Principal
   *  - Línea 3: Subtítulo (opcional)
   *  - Resto: Cuerpo del artículo
   */
  async importFile(
    file: File,
    categories: Category[],
    treatThirdLineAsSubtitle?: boolean,
  ): Promise<ParsedDocumentResult> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    let rawHtml = '';
    let uploadedImagesCount = 0;
    let imageSeq = 0;
    const warnings: string[] = [];

    if (ext === 'docx') {
      const arrayBuffer = await file.arrayBuffer();
      // Carga perezosa para no penalizar el bundle inicial del sitio público
      const mammothModule: any = await import('mammoth/mammoth.browser');
      const mammoth = mammothModule.default ?? mammothModule;

      const result = await mammoth.convertToHtml(
        { arrayBuffer },
        {
          styleMap: [
            "p[style-name='Title'] => h1:fresh",
            "p[style-name='Subtitle'] => h2.doc-subtitle:fresh",
            "p[style-name='Quote'] => blockquote:fresh",
            "p[style-name='Intense Quote'] => blockquote:fresh",
          ],
          convertImage: mammoth.images.imgElement(async (image: any) => {
            const seq = ++imageSeq;
            const base64: string = await image.read('base64');
            const contentType: string = image.contentType || 'image/jpeg';
            const imgExt = contentType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
            const byteStr = atob(base64);
            const bytes = new Uint8Array(byteStr.length);
            for (let i = 0; i < byteStr.length; i++) {
              bytes[i] = byteStr.charCodeAt(i);
            }
            const imgFile = new File([bytes], `doc-img-${Date.now()}-${seq}.${imgExt}`, {
              type: contentType,
            });

            const altAttr: Record<string, string> = {};
            if (typeof image.altText === 'string' && image.altText.trim()) {
              altAttr['alt'] = image.altText.trim();
            }

            const uploaded = await this.blogService.uploadImage(imgFile);
            if (uploaded.url) {
              uploadedImagesCount++;
              return { src: uploaded.url, ...altAttr };
            }
            return { src: `data:${contentType};base64,${base64}`, ...altAttr };
          }),
        },
      );

      rawHtml = result.value || '';
      if (Array.isArray(result.messages)) {
        for (const msg of result.messages) {
          if (msg?.type === 'warning' && msg.message) {
            warnings.push(msg.message);
          }
        }
      }
    } else if (ext === 'html' || ext === 'htm') {
      const text = await file.text();
      const bodyMatch = text.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      const htmlFragment = bodyMatch ? bodyMatch[1] : text;
      const uploadedHtml = await this.uploadEmbeddedDataUriImages(htmlFragment);
      rawHtml = uploadedHtml.html;
      uploadedImagesCount += uploadedHtml.uploadedCount;
    } else if (ext === 'txt' || ext === 'md') {
      const text = await file.text();
      rawHtml = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `<p>${this.escapeHtml(line)}</p>`)
        .join('\n');
    } else {
      throw new Error(
        'Formato no compatible. Sube un documento .docx (Word o Google Docs → Descargar → Microsoft Word .docx), .html o .txt.',
      );
    }

    const blocks = this.extractTopLevelBlocks(rawHtml);
    return this.buildStructuredResult(
      file.name,
      blocks,
      categories,
      uploadedImagesCount,
      warnings,
      treatThirdLineAsSubtitle,
    );
  }

  /**
   * Re-estructura bloques ya cargados (por ejemplo, al activar/desactivar
   * si la línea 3 debe usarse como subtítulo sin volver a subir el archivo).
   */
  reparseBlocks(
    prev: ParsedDocumentResult,
    categories: Category[],
    treatThirdLineAsSubtitle: boolean,
  ): ParsedDocumentResult {
    return this.buildStructuredResult(
      prev.fileName,
      prev.rawBlocksHtml,
      categories,
      prev.uploadedImagesCount,
      prev.warnings,
      treatThirdLineAsSubtitle,
    );
  }

  private buildStructuredResult(
    fileName: string,
    blocks: string[],
    categories: Category[],
    uploadedImagesCount: number,
    warnings: string[],
    forceSubtitle?: boolean,
  ): ParsedDocumentResult {
    const nonEmpty = blocks.filter((b) => this.hasMeaningfulContent(b));

    // Si el documento empieza con imágenes antes del texto (p.ej. encabezado o foto inicial),
    // no las confundimos con la Sección ni el Título: las conservamos al inicio del cuerpo.
    let firstTextIdx = nonEmpty.findIndex((b) => !this.isImageOnlyBlock(b));
    if (firstTextIdx === -1) firstTextIdx = 0;
    const leadingImageBlocks = nonEmpty.slice(0, firstTextIdx);
    const remaining = nonEmpty.slice(firstTextIdx);

    // Línea 1 -> Sección / Categoría
    const line1Raw = remaining[0] ? stripHtml(remaining[0]) : '';
    const cleanedSection = line1Raw
      .replace(/^(secci[oó]n|categor[ií]a|tema)\s*[:\-–—]?\s*/i, '')
      .trim();
    const matchedCategory = this.matchCategory(cleanedSection, categories);

    // Línea 2 -> Título Principal (conserva formato inline como negrita, cursiva, superíndice)
    // Si entre Sección y Título hubiera una imagen suelta, la preservamos en el cuerpo.
    let titleIdx = 1;
    const preTitleImages: string[] = [];
    while (titleIdx < remaining.length && this.isImageOnlyBlock(remaining[titleIdx])) {
      preTitleImages.push(remaining[titleIdx]);
      titleIdx++;
    }
    const titleHtml = remaining[titleIdx] ? this.extractInnerHtml(remaining[titleIdx]) : '';

    // Línea 3 -> Subtítulo (opcional)
    const subtitleCandidateIdx = titleIdx + 1;
    const candidate3 = remaining[subtitleCandidateIdx] ?? '';
    const autoLooksLikeSubtitle = this.looksLikeSubtitle(
      candidate3,
      remaining.length - titleIdx + 1,
    );
    const useThirdAsSubtitle =
      typeof forceSubtitle === 'boolean'
        ? forceSubtitle && Boolean(candidate3) && !this.isImageOnlyBlock(candidate3)
        : autoLooksLikeSubtitle;

    const subtitleHtml = useThirdAsSubtitle ? this.extractInnerHtml(candidate3) : '';
    const bodyStartIndex = useThirdAsSubtitle ? subtitleCandidateIdx + 1 : subtitleCandidateIdx;
    const bodyBlocks = [
      ...leadingImageBlocks,
      ...preTitleImages,
      ...remaining.slice(bodyStartIndex),
    ];
    const formatted = this.cleanBodyHtml(bodyBlocks.join('\n'));
    const bodyHtml = formatted.html;

    // Extracto y tiempo de lectura
    const plainBody = stripHtml(bodyHtml);
    const words = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : 0;
    const readingTimeMinutes = Math.max(1, Math.round(words / 210));
    const excerptSource = plainBody || stripHtml(subtitleHtml) || stripHtml(titleHtml);
    const excerpt =
      excerptSource.length > 260
        ? `${excerptSource.slice(0, 257).replace(/\s+\S*$/, '')}...`
        : excerptSource;

    // Primera imagen incrustada (conservando todas las imágenes en su ubicación original en bodyHtml)
    const coverImageUrl =
      this.extractFirstImageSrc(bodyHtml) || this.extractFirstImageSrc(nonEmpty.join('\n'));

    return {
      fileName,
      rawBlocksHtml: nonEmpty,
      detectedSectionRaw: cleanedSection,
      matchedCategory,
      titleHtml,
      subtitleHtml,
      hasSubtitle: useThirdAsSubtitle,
      bodyHtml: bodyHtml || '<p></p>',
      excerpt,
      readingTimeMinutes,
      coverImageUrl,
      uploadedImagesCount,
      embeddedImagesCount: formatted.imagesCount,
      tablesCount: formatted.tablesCount,
      warnings,
    };
  }

  private extractTopLevelBlocks(html: string): string[] {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return [];

    const blocks: string[] = [];
    for (const child of Array.from(root.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = child.textContent?.trim();
        if (txt) blocks.push(`<p>${this.escapeHtml(txt)}</p>`);
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;

      // Si un párrafo contiene múltiples líneas separadas por <br> al inicio del documento
      // (muy común en Word/Docs usando Shift+Enter), dividir las primeras líneas para detectar Sección/Título/Subtítulo.
      if (
        blocks.length < 3 &&
        (el.tagName === 'P' || el.tagName === 'DIV') &&
        el.innerHTML.match(/<br\s*\/?>/i) &&
        !el.querySelector('img, table, ul, ol')
      ) {
        const parts = el.innerHTML
          .split(/<br\s*\/?>/i)
          .map((p) => p.trim())
          .filter((p) => stripHtml(p).length > 0);
        for (const p of parts) {
          blocks.push(`<p>${p}</p>`);
        }
        continue;
      }

      blocks.push(el.outerHTML);
    }

    return blocks;
  }

  private hasMeaningfulContent(blockHtml: string): boolean {
    if (/<(img|table|hr|iframe|video)/i.test(blockHtml)) return true;
    return stripHtml(blockHtml).length > 0;
  }

  private looksLikeSubtitle(blockHtml: string, totalBlocks: number): boolean {
    if (!blockHtml || totalBlocks < 4) return false;
    if (/<(img|table|ul|ol|blockquote)/i.test(blockHtml)) return false;
    const text = stripHtml(blockHtml);
    if (!text) return false;
    // Si tiene clase/encabezado de subtítulo o es una frase breve (< 230 caracteres)
    if (/<h[2-6]/i.test(blockHtml)) return true;
    return text.length <= 230;
  }

  private extractInnerHtml(blockHtml: string): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(blockHtml, 'text/html');
    const first = doc.body.firstElementChild;
    return first ? first.innerHTML.trim() : blockHtml.trim();
  }

  private isImageOnlyBlock(blockHtml: string): boolean {
    if (!/<img\b/i.test(blockHtml)) return false;
    if (/<(table|ul|ol)/i.test(blockHtml)) return false;
    return stripHtml(blockHtml).length === 0;
  }

  private cleanBodyHtml(html: string): { html: string; imagesCount: number; tablesCount: number } {
    if (!html) return { html: '', imagesCount: 0, tablesCount: 0 };
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return { html, imagesCount: 0, tablesCount: 0 };

    // 1. Preservar TODAS las imágenes en su ubicación exacta dentro del documento
    //    (sin alterar imágenes ubicadas dentro de celdas de tabla).
    const paragraphs = Array.from(root.querySelectorAll('p')).filter(
      (p) => !p.closest('table, figure'),
    );
    for (const p of paragraphs) {
      const imgs = Array.from(p.querySelectorAll('img'));
      if (imgs.length === 0) continue;

      const textOnly = stripHtml(p.innerHTML);

      // Caso A: Párrafo con una sola imagen sin texto -> <figure class="nm-doc-figure"> en el mismo lugar
      if (imgs.length === 1 && textOnly === '') {
        p.replaceWith(this.createFigureFromImg(doc, imgs[0]));
        continue;
      }

      // Caso B: Párrafo con múltiples imágenes consecutivas sin texto -> fila editorial o figuras en orden exacto
      if (imgs.length > 1 && textOnly === '') {
        const replacement = this.createMultiImageGroup(doc, imgs);
        p.replaceWith(replacement);
        continue;
      }

      // Caso C: Párrafo mixto (texto + una o más imágenes en línea o con Shift+Enter)
      // Dividimos el párrafo en su orden exacto para que cada imagen quede justo donde fue colocada.
      const splitNodes = this.splitMixedParagraphPreservingOrder(doc, p);
      if (splitNodes.length > 0) {
        const frag = doc.createDocumentFragment();
        for (const node of splitNodes) {
          frag.appendChild(node);
        }
        p.replaceWith(frag);
      }
    }

    // Asegurar atributo alt limpio y clase en imágenes sueltas que no estén en figure ni en table
    root.querySelectorAll('img').forEach((img) => {
      if (!img.getAttribute('alt')) {
        img.setAttribute('alt', 'Imagen ilustrativa del artículo');
      }
      img.setAttribute('loading', 'lazy');
      img.removeAttribute('width');
      img.removeAttribute('height');
    });

    // 2. Formatear todas las tablas con estilo clínico/hospitalario sobrio y responsive
    const tables = Array.from(root.querySelectorAll('table'));
    for (const table of tables) {
      this.formatClinicalTable(doc, table);
    }

    // 3. Asegurar enlaces externos seguros
    root.querySelectorAll('a').forEach((a) => {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });

    const polishedHtml = formatArticleContentHtml(root.innerHTML.trim());

    return {
      html: polishedHtml,
      imagesCount: root.querySelectorAll('img').length,
      tablesCount: tables.length,
    };
  }

  private createFigureFromImg(doc: Document, img: HTMLImageElement, captionHtml?: string): HTMLElement {
    const fig = doc.createElement('figure');
    fig.className = 'nm-doc-figure';
    const cloned = img.cloneNode(true) as HTMLImageElement;
    cloned.removeAttribute('width');
    cloned.removeAttribute('height');
    cloned.removeAttribute('style');
    if (!cloned.getAttribute('alt')) {
      cloned.setAttribute('alt', captionHtml ? stripHtml(captionHtml) : 'Imagen del artículo');
    }
    cloned.setAttribute('loading', 'lazy');
    fig.appendChild(cloned);
    if (captionHtml && stripHtml(captionHtml).length > 0) {
      const cap = doc.createElement('figcaption');
      cap.innerHTML = captionHtml;
      fig.appendChild(cap);
    }
    return fig;
  }

  private createMultiImageGroup(doc: Document, imgs: HTMLImageElement[]): HTMLElement {
    if (imgs.length === 2) {
      const row = doc.createElement('div');
      row.className = 'nm-figure-row';
      for (const img of imgs) {
        row.appendChild(this.createFigureFromImg(doc, img));
      }
      return row;
    }
    const stack = doc.createElement('div');
    stack.className = 'nm-figure-stack';
    for (const img of imgs) {
      stack.appendChild(this.createFigureFromImg(doc, img));
    }
    return stack;
  }

  private splitMixedParagraphPreservingOrder(doc: Document, p: HTMLParagraphElement): HTMLElement[] {
    const output: HTMLElement[] = [];
    let currentP = doc.createElement('p');

    const flushCurrentP = () => {
      // Quitar <br> sobrantes al inicio o al final del fragmento de texto
      while (currentP.firstChild?.nodeName === 'BR') {
        currentP.firstChild.remove();
      }
      while (currentP.lastChild?.nodeName === 'BR') {
        currentP.lastChild.remove();
      }
      if (stripHtml(currentP.innerHTML).length > 0) {
        output.push(currentP);
      }
      currentP = doc.createElement('p');
    };

    const walk = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === 'IMG') {
        flushCurrentP();
        output.push(this.createFigureFromImg(doc, node as HTMLImageElement));
        return;
      }

      if (
        node.nodeType === Node.ELEMENT_NODE &&
        (node as HTMLElement).querySelector &&
        (node as HTMLElement).querySelector('img')
      ) {
        // Si un contenedor inline (ej. <span>, <a>, <strong>) envuelve una imagen, recorrer sus hijos en orden
        for (const child of Array.from(node.childNodes)) {
          walk(child);
        }
        return;
      }

      currentP.appendChild(node.cloneNode(true));
    };

    for (const child of Array.from(p.childNodes)) {
      walk(child);
    }
    flushCurrentP();

    return output;
  }

  /**
   * Normaliza tablas provenientes de Word o Google Docs para aplicar un formato clínico,
   * sobrio y legible: limpia estilos invasivos, promueve la primera fila a <thead>/<th>
   * si no existía encabezado, elimina filas vacías y añade contenedor responsive.
   */
  private formatClinicalTable(doc: Document, table: HTMLTableElement): void {
    // Limpiar atributos visuales heredados de Word/Docs
    for (const attr of ['border', 'cellpadding', 'cellspacing', 'bgcolor', 'width', 'height', 'align', 'style']) {
      table.removeAttribute(attr);
    }
    table.classList.add('nm-clinical-table');

    // Eliminar filas completamente vacías (comunes como espaciadores en Word)
    const allRows = Array.from(table.querySelectorAll('tr'));
    for (const tr of allRows) {
      const cells = Array.from(tr.children) as HTMLElement[];
      const hasContent = cells.some(
        (c) => stripHtml(c.innerHTML).length > 0 || c.querySelector('img') !== null,
      );
      if (!hasContent) {
        tr.remove();
      }
    }

    const remainingRows = Array.from(table.querySelectorAll('tr'));
    if (remainingRows.length === 0) return;

    // Si no tiene <thead> y hay al menos 2 filas, promover la 1.ª fila a encabezado clínico <thead>/<th>
    let thead = table.querySelector('thead');
    let tbody = table.querySelector('tbody');

    if (!thead && remainingRows.length >= 2) {
      const firstRow = remainingRows[0];
      const firstCells = Array.from(firstRow.children) as HTMLElement[];
      const firstRowHasText = firstCells.some((c) => stripHtml(c.innerHTML).length > 0);

      if (firstRowHasText) {
        thead = doc.createElement('thead');
        const headerTr = doc.createElement('tr');
        for (const cell of firstCells) {
          const th = doc.createElement('th');
          this.copySemanticCellAttrs(cell, th);
          th.innerHTML = this.cleanCellInnerHtml(doc, cell);
          headerTr.appendChild(th);
        }
        thead.appendChild(headerTr);
        firstRow.remove();
        table.prepend(thead);
      }
    }

    // Asegurar que las filas de datos estén dentro de <tbody>
    if (!tbody) {
      tbody = doc.createElement('tbody');
      const looseRows = Array.from(table.children).filter(
        (el) => el.tagName === 'TR',
      );
      for (const tr of looseRows) {
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
    }

    // Limpiar estilos ruidosos en todas las filas y celdas conservando colspan/rowspan y alineación
    table.querySelectorAll('tr').forEach((tr) => {
      for (const attr of ['bgcolor', 'height', 'style', 'class']) {
        tr.removeAttribute(attr);
      }
    });

    table.querySelectorAll('th, td').forEach((cell) => {
      const el = cell as HTMLElement;
      const preservedAlign = this.extractSemanticTextAlign(el);
      const colspan = el.getAttribute('colspan');
      const rowspan = el.getAttribute('rowspan');

      for (const attr of ['bgcolor', 'width', 'height', 'valign', 'align', 'style', 'class']) {
        el.removeAttribute(attr);
      }
      if (colspan && colspan !== '1') el.setAttribute('colspan', colspan);
      if (rowspan && rowspan !== '1') el.setAttribute('rowspan', rowspan);
      if (preservedAlign) {
        el.style.textAlign = preservedAlign;
      }

      el.innerHTML = this.cleanCellInnerHtml(doc, el);
    });

    // Envolver la tabla en un contenedor con desplazamiento horizontal limpio si aún no lo tiene
    const parent = table.parentElement;
    if (!parent || !parent.classList.contains('nm-table-scroll')) {
      const wrapper = doc.createElement('div');
      wrapper.className = 'nm-table-scroll';
      table.replaceWith(wrapper);
      wrapper.appendChild(table);
    }
  }

  private copySemanticCellAttrs(source: HTMLElement, target: HTMLElement): void {
    const colspan = source.getAttribute('colspan');
    const rowspan = source.getAttribute('rowspan');
    const align = this.extractSemanticTextAlign(source);
    if (colspan && colspan !== '1') target.setAttribute('colspan', colspan);
    if (rowspan && rowspan !== '1') target.setAttribute('rowspan', rowspan);
    if (align) target.style.textAlign = align;
  }

  private extractSemanticTextAlign(el: HTMLElement): string | null {
    const styleAlign = el.style?.textAlign?.toLowerCase();
    const attrAlign = el.getAttribute('align')?.toLowerCase();
    const candidate = styleAlign || attrAlign || '';
    if (candidate === 'center' || candidate === 'right') {
      return candidate;
    }
    return null;
  }

  private cleanCellInnerHtml(doc: Document, cell: HTMLElement): string {
    const clone = cell.cloneNode(true) as HTMLElement;
    // Eliminar atributos de estilo/fuente ruidosos en nodos hijos importados desde Word/Docs HTML
    clone.querySelectorAll('p, span, div').forEach((node) => {
      const el = node as HTMLElement;
      el.removeAttribute('class');
      if (el.getAttribute('style')) {
        el.removeAttribute('style');
      }
    });

    // Si la celda contiene únicamente un solo <p> (comportamiento estándar de mammoth), desempaquetarlo
    const elementChildren = Array.from(clone.children);
    const hasOnlyTextOrWhitespaceOutside = Array.from(clone.childNodes).every(
      (n) => n.nodeType === Node.ELEMENT_NODE || !(n.textContent || '').trim(),
    );
    if (
      elementChildren.length === 1 &&
      elementChildren[0].tagName === 'P' &&
      hasOnlyTextOrWhitespaceOutside
    ) {
      return elementChildren[0].innerHTML.trim();
    }

    // Limpiar párrafos vacíos al final de celdas
    const emptyPs = Array.from(clone.querySelectorAll('p')).filter(
      (p) => stripHtml(p.innerHTML) === '' && !p.querySelector('img'),
    );
    for (const ep of emptyPs) ep.remove();

    return clone.innerHTML.trim();
  }

  private async uploadEmbeddedDataUriImages(
    html: string,
  ): Promise<{ html: string; uploadedCount: number }> {
    const regex = /<img([^>]+)src=["'](data:(image\/[a-zA-Z0-9.+-]+);base64,([^"']+))["']([^>]*)>/gi;
    const matches = Array.from(html.matchAll(regex));
    if (matches.length === 0) {
      return { html, uploadedCount: 0 };
    }

    let updated = html;
    let uploadedCount = 0;
    let seq = 0;

    for (const m of matches) {
      const fullMatch = m[0];
      const beforeSrc = m[1];
      const contentType = m[3];
      const base64 = m[4];
      const afterSrc = m[5];
      try {
        const imgExt = contentType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
        const byteStr = atob(base64);
        const bytes = new Uint8Array(byteStr.length);
        for (let i = 0; i < byteStr.length; i++) {
          bytes[i] = byteStr.charCodeAt(i);
        }
        const imgFile = new File([bytes], `doc-html-img-${Date.now()}-${++seq}.${imgExt}`, {
          type: contentType,
        });
        const uploaded = await this.blogService.uploadImage(imgFile);
        if (uploaded.url) {
          uploadedCount++;
          updated = updated.replace(fullMatch, `<img${beforeSrc}src="${uploaded.url}"${afterSrc}>`);
        }
      } catch {
        // Mantener data URI original si falla la subida
      }
    }

    return { html: updated, uploadedCount };
  }

  private extractFirstImageSrc(html: string): string | null {
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    return match ? match[1] : null;
  }

  private matchCategory(rawSection: string, categories: Category[]): Category | null {
    if (!rawSection || categories.length === 0) return null;
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const target = norm(rawSection);
    if (!target) return null;

    // 1. Coincidencia exacta por nombre o slug
    const exact = categories.find(
      (c) => norm(c.name) === target || norm(c.slug.replace(/-/g, ' ')) === target,
    );
    if (exact) return exact;

    // 2. Coincidencia parcial (contiene o está contenido)
    const partial = categories.find((c) => {
      const cname = norm(c.name);
      return cname.includes(target) || target.includes(cname);
    });
    if (partial) return partial;

    return null;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
