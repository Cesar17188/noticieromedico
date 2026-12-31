import { normalizeHtmlSentenceCase } from '../pipes/sentence-case.pipe';

const AUTHOR_PREFIX_RE =
  /^(?:por\s*[:\-–—]?\s*|autor(?:a|es)?\s*[:\-–—]\s*|escrito\s+por\s*[:\-–—]?\s*|redacci[oó]n\s+noticiero\s+m[eé]dico|comit[eé]\s+editorial|dr\.?\s+|dra\.?\s+|phd\.?\s+|msc\.?\s+|mgtr\.?\s+|lic\.?\s+|md\.?\s+)/i;

const AFFILIATION_HINT_RE =
  /\b(sociedad|hospital|cl[ií]nica|universidad|facultad|instituto|colegio|federaci[oó]n|asociaci[oó]n|servicio\s+de|departamento\s+de|ex\s*-?\s*presidente|expresidente|presidente|director|jefe|coordinador|m[eé]dic[oa]|especialista|endocrin[oó]log|cardi[oó]log|neur[oó]log|onc[oó]log|pediatra|cirujan|docente|investigador|profesor|ecuador|quito|guayaquil|cuenca)\b/i;

const REFERENCES_HEADING_RE =
  /^(?:referencias(?:\s+bibliogr[aá]ficas)?|bibliograf[ií]a|fuentes(?:\s+consultadas)?|fuente|citas(?:\s+bibliogr[aá]ficas)?|lecturas\s+recomendadas|references)\s*[:.]?$/i;

const CITATION_TEXT_RE =
  /(?:\bdoi\s*:|\bhttps?:\/\/doi\.org|\bpmid\s*:|\bet\s+al\.|\(\s*(?:19|20)\d{2}\s*\)|;\s*\d+\s*\(\d+\)\s*:\s*\d+|\b(?:lancet|nejm|jama|bmj|nat\s+med|nature|diabetes\s+care|circulation|eur\s+heart\s+j)\b)/i;

const AUTHOR_TITLE_TAG_SET = new Set(['H1', 'H2', 'H3', 'H4']);

function getCleanText(el: Element): string {
  return (el.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isEmptyBlock(el: Element): boolean {
  if (el.querySelector('img, figure, table, iframe, video, hr')) return false;
  return getCleanText(el).length === 0;
}

/**
 * Elimina estilos inline ruidosos (font-family, font-size, color, background-color, line-height)
 * en un elemento y sus descendientes, preservando negritas, cursivas, superíndices y enlaces.
 */
export function stripConflictingInlineTypography(
  container: HTMLElement,
  options?: { keepColor?: boolean; preserveUserTypography?: boolean },
): void {
  const preserveUser = options?.preserveUserTypography ?? false;
  const cleanNode = (el: HTMLElement) => {
    const isUserStyled = preserveUser && el.hasAttribute('data-rte-typo');
    if (!isUserStyled) {
      el.style.fontFamily = '';
      el.style.fontSize = '';
    }
    el.style.backgroundColor = '';
    el.style.background = '';
    el.style.lineHeight = '';
    if (!options?.keepColor) {
      el.style.color = '';
    }
    if (!el.getAttribute('style')?.trim()) {
      el.removeAttribute('style');
    }
  };

  cleanNode(container);
  container.querySelectorAll('*').forEach((child) => {
    cleanNode(child as HTMLElement);
  });
}

/**
 * Normaliza un encabezado interno (H1–H4): aplica formato editorial y limpia estilos
 * pegados ruidosos, preservando cualquier fuente o tamaño asignado manualmente en el editor.
 */
export function normalizeHeadingElement(
  heading: HTMLElement,
  options?: { preserveUserTypography?: boolean },
): void {
  stripConflictingInlineTypography(heading, {
    preserveUserTypography: options?.preserveUserTypography ?? false,
  });
  heading.innerHTML = normalizeHtmlSentenceCase(heading.innerHTML);
}

/**
 * Aplica el formato estándar de firma de autor a un bloque en el editor o al renderizar.
 */
export function styleAuthorElement(
  el: HTMLElement,
  kind: 'author' | 'affiliation',
  options?: { preserveUserTypography?: boolean },
): void {
  stripConflictingInlineTypography(el, {
    preserveUserTypography: options?.preserveUserTypography ?? false,
  });
  el.classList.remove('nm-article-author', 'nm-author-affiliation');
  el.classList.add(kind === 'author' ? 'nm-article-author' : 'nm-author-affiliation');
}

function looksLikeAuthorParagraph(el: HTMLElement): boolean {
  if (el.tagName !== 'P' || el.querySelector('img, figure, table')) return false;
  if (el.classList.contains('nm-article-author')) return true;

  const text = getCleanText(el);
  if (!text || text.length < 4 || text.length > 130) return false;
  if (/[?!]$/.test(text)) return false;

  if (AUTHOR_PREFIX_RE.test(text)) {
    return true;
  }

  // Párrafo corto en negrita al inicio con pinta de nombre propio (ej. "Víctor Manuel Pacheco")
  const words = text.split(/\s+/);
  const strongText = getCleanText(el.querySelector('strong, b') ?? document.createElement('span'));
  const mostlyBold = strongText.length >= text.length * 0.8;
  if (
    mostlyBold &&
    words.length >= 2 &&
    words.length <= 6 &&
    !/[.:;]/.test(text) &&
    words.every((w) => /^[A-ZÁÉÍÓÚÜÑ]/.test(w) || /^(de|del|la|las|los|y)$/i.test(w))
  ) {
    return true;
  }

  return false;
}

function looksLikeAuthorAffiliation(el: HTMLElement): boolean {
  if (el.tagName !== 'P' || el.querySelector('img, figure, table')) return false;
  if (el.classList.contains('nm-author-affiliation')) return true;

  const text = getCleanText(el);
  if (!text || text.length < 6 || text.length > 210) return false;
  return AFFILIATION_HINT_RE.test(text);
}

function looksLikeCitationList(el: HTMLElement): boolean {
  if (el.tagName !== 'OL' && el.tagName !== 'UL') return false;
  const items = Array.from(el.querySelectorAll(':scope > li'));
  if (items.length === 0) return false;
  let citationMatches = 0;
  for (const li of items) {
    const txt = getCleanText(li);
    if (CITATION_TEXT_RE.test(txt)) {
      citationMatches++;
    }
  }
  return citationMatches >= Math.max(1, Math.ceil(items.length * 0.5));
}

function looksLikeReferenceParagraph(el: HTMLElement): boolean {
  if (el.tagName !== 'P') return false;
  const txt = getCleanText(el);
  if (!txt) return false;
  return /^\d+[\.\)]\s+/.test(txt) || CITATION_TEXT_RE.test(txt) || /^https?:\/\//i.test(txt);
}

/**
 * Pule automáticamente el HTML interno de un artículo de Noticiero Médico:
 * 1. Reduce espacios innecesarios eliminando párrafos vacíos tras títulos/encabezados y duplicados.
 * 2. Estandariza la tipografía y Caja Mixta de encabezados (H1–H4) y líneas de autor/afiliación.
 * 3. Detecta y aplica formato compacto en letra gris pequeña (.nm-references) a las referencias.
 */
const BLOCK_CHILD_SELECTOR = 'p, div, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, table, figure, hr';
const WORD_CLASS_RE = /^Mso/i;
const WORD_FONT_RE = /\b(times\s+new\s+roman|calibri|cambria|arial|tahoma|verdana)\b/i;

function isWordLegacyElement(el: HTMLElement): boolean {
  if (el.hasAttribute('data-rte-typo')) return false;
  if (Array.from(el.classList).some((c) => WORD_CLASS_RE.test(c))) return true;
  if (el.hasAttribute('lang')) return true;
  const rawStyle = el.getAttribute('style') || '';
  if (/mso-/i.test(rawStyle)) return true;
  if (/\bfont-size\s*:\s*[\d.]+\s*pt\b/i.test(rawStyle)) return true;
  if (el.style.fontFamily && WORD_FONT_RE.test(el.style.fontFamily)) return true;
  return false;
}

function cleanWordAndLegacyMarkup(root: HTMLElement): void {
  // 1. Desenvolver <span> inválidos que contienen elementos de bloque (<p>, <h2>, <ul>, etc.)
  let unwrapped = true;
  while (unwrapped) {
    unwrapped = false;
    const spans = Array.from(root.querySelectorAll('span')) as HTMLElement[];
    for (const span of spans) {
      if (!span.isConnected) continue;
      if (span.querySelector(BLOCK_CHILD_SELECTOR)) {
        const parent = span.parentNode;
        if (!parent) continue;
        while (span.firstChild) {
          parent.insertBefore(span.firstChild, span);
        }
        span.remove();
        unwrapped = true;
      }
    }
  }

  // 2. Limpiar clases y estilos heredados de Microsoft Word (MsoNoSpacing, MsoNormal, Times New Roman, 12pt, line-height: 1)
  // Primero marcamos todos los nodos Word y sus descendientes antes de quitar las clases Mso*
  const allEls = Array.from(root.querySelectorAll('*')) as HTMLElement[];
  const msoNodes = new Set<HTMLElement>();
  for (const el of allEls) {
    if (Array.from(el.classList).some((c) => WORD_CLASS_RE.test(c))) {
      msoNodes.add(el);
      el.querySelectorAll('*').forEach((desc) => msoNodes.add(desc as HTMLElement));
    }
  }

  for (const el of allEls) {
    if (el.hasAttribute('data-rte-typo')) continue;
    const isMsoTree = msoNodes.has(el);
    const isWordNode = isMsoTree || isWordLegacyElement(el);

    if (!isWordNode) continue;

    for (const cls of Array.from(el.classList)) {
      if (WORD_CLASS_RE.test(cls)) {
        el.classList.remove(cls);
      }
    }
    if (!el.getAttribute('class')?.trim()) {
      el.removeAttribute('class');
    }
    if (el.hasAttribute('lang')) {
      el.removeAttribute('lang');
    }

    el.style.fontFamily = '';
    el.style.fontSize = '';
    el.style.lineHeight = '';
    el.style.backgroundColor = '';
    el.style.background = '';
    if (isMsoTree) {
      el.style.textAlign = '';
      el.style.margin = '';
      el.style.marginTop = '';
      el.style.marginBottom = '';
      el.style.color = '';
    }

    if (!el.getAttribute('style')?.trim()) {
      el.removeAttribute('style');
    }
  }

  // 3. Eliminar <span> vacíos o sin atributos redundantes (sin tocar los marcados con data-rte-typo)
  const spansAfter = Array.from(root.querySelectorAll('span')) as HTMLElement[];
  for (const span of spansAfter) {
    if (!span.isConnected || span.hasAttribute('data-rte-typo')) continue;
    if (span.attributes.length === 0) {
      const parent = span.parentNode;
      if (!parent) continue;
      while (span.firstChild) {
        parent.insertBefore(span.firstChild, span);
      }
      span.remove();
    }
  }

  // 4. Eliminar bloques vacíos (párrafos vacíos con solo <br>/<b>/<span> de Word)
  Array.from(root.children).forEach((child) => {
    const el = child as HTMLElement;
    if (isEmptyBlock(el)) {
      el.remove();
    }
  });
}

export function formatArticleContentHtml(
  html: string | null | undefined,
  options?: { normalizeBodyTypography?: boolean; clearAllInlineTypography?: boolean },
): string {
  if (!html || !html.trim()) return html ?? '';
  if (typeof DOMParser === 'undefined') return html;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return html;

  // 0a. Limpiar siempre envoltorios inválidos (<span> alrededor de <p>) y formato heredado de Word (Mso*)
  cleanWordAndLegacyMarkup(root);

  // 0b. Si se solicita normalizar la tipografía del cuerpo (ej. al pulsar "Pulir formato",
  // al pegar desde Word/Wix o al aplicar la tipografía global de la entrada), eliminamos
  // estilos inline heredados de font-family/font-size y etiquetas <font> obsoletas para que
  // el texto adopte la fuente y tamaño seleccionados (preservando data-rte-typo salvo clearAll).
  if (options?.normalizeBodyTypography || options?.clearAllInlineTypography) {
    const clearAll = Boolean(options.clearAllInlineTypography);
    root.querySelectorAll('font').forEach((fontEl) => {
      const span = doc.createElement('span');
      const color = fontEl.getAttribute('color');
      if (color) span.style.color = color;
      while (fontEl.firstChild) {
        span.appendChild(fontEl.firstChild);
      }
      fontEl.replaceWith(span);
    });

    root.querySelectorAll('*').forEach((node) => {
      const el = node as HTMLElement;
      if (clearAll) {
        el.removeAttribute('data-rte-typo');
        el.removeAttribute('data-user-typo');
      } else if (el.hasAttribute('data-rte-typo')) {
        return;
      }
      if (el.style.fontFamily) el.style.fontFamily = '';
      if (el.style.fontSize) el.style.fontSize = '';
      if (!el.getAttribute('style')?.trim()) {
        el.removeAttribute('style');
      }
    });
  }

  // 1. Limpiar párrafos vacíos espaciadores después de encabezados y vacíos consecutivos
  const topChildren = Array.from(root.children) as HTMLElement[];
  for (let i = 0; i < topChildren.length; i++) {
    const el = topChildren[i];
    if (!isEmptyBlock(el)) continue;

    const prev = el.previousElementSibling;
    const next = el.nextElementSibling;
    const afterHeading = Boolean(prev && AUTHOR_TITLE_TAG_SET.has(prev.tagName));
    const beforeHeading = Boolean(next && AUTHOR_TITLE_TAG_SET.has(next.tagName));
    const prevEmpty = Boolean(prev && isEmptyBlock(prev));

    if (afterHeading || beforeHeading || prevEmpty || !prev || !next) {
      el.remove();
    }
  }

  // 2. Normalizar encabezados internos (respetando fuente/tamaño personalizados con data-rte-typo)
  root.querySelectorAll('h1, h2, h3, h4').forEach((node) => {
    const heading = node as HTMLElement;
    if (heading.closest('.nm-references')) return;
    normalizeHeadingElement(heading, { preserveUserTypography: true });
  });

  // 3. Detectar y formatear automáticamente líneas de autor y afiliación en la apertura del artículo
  const childrenAfterClean = Array.from(root.children) as HTMLElement[];
  let scannedTextBlocks = 0;
  for (let i = 0; i < childrenAfterClean.length && scannedTextBlocks < 5; i++) {
    const el = childrenAfterClean[i];
    if (el.tagName === 'FIGURE' || el.querySelector('img')) continue;
    if (AUTHOR_TITLE_TAG_SET.has(el.tagName)) continue;

    scannedTextBlocks++;
    if (looksLikeAuthorParagraph(el)) {
      styleAuthorElement(el, 'author', { preserveUserTypography: true });
      // Revisar hasta 2 líneas inmediatas de afiliación / cargo / institución
      let nextIdx = i + 1;
      let affCount = 0;
      while (nextIdx < childrenAfterClean.length && affCount < 2) {
        const nextEl = childrenAfterClean[nextIdx];
        if (looksLikeAuthorAffiliation(nextEl)) {
          styleAuthorElement(nextEl, 'affiliation', { preserveUserTypography: true });
          affCount++;
          nextIdx++;
        } else {
          break;
        }
      }
      break;
    }

    // Si el primer bloque ya es un párrafo narrativo largo, no es firma de autor
    if (getCleanText(el).length > 180) {
      break;
    }
  }

  // 4. Detectar y envolver referencias en .nm-references (letra gris más pequeña y junta)
  const existingRefBlocks = Array.from(root.querySelectorAll('.nm-references')) as HTMLElement[];
  for (const refBlock of existingRefBlocks) {
    stripConflictingInlineTypography(refBlock, { preserveUserTypography: true });
  }

  if (existingRefBlocks.length === 0) {
    const finalChildren = Array.from(root.children) as HTMLElement[];
    let refStartIndex = -1;

    // 4a. Buscar encabezado o párrafo explícito tipo "Referencias", "Bibliografía", "Fuentes"
    for (let i = Math.floor(finalChildren.length * 0.35); i < finalChildren.length; i++) {
      const el = finalChildren[i];
      if (!['P', 'H2', 'H3', 'H4', 'DIV'].includes(el.tagName)) continue;
      const text = getCleanText(el);
      if (REFERENCES_HEADING_RE.test(text)) {
        refStartIndex = i;
        break;
      }
    }

    // 4b. Si no hay encabezado explícito, revisar si la última lista es una lista de citas bibliográficas
    if (refStartIndex === -1 && finalChildren.length > 0) {
      const lastIdx = finalChildren.length - 1;
      const lastEl = finalChildren[lastIdx];
      if (looksLikeCitationList(lastEl)) {
        refStartIndex = lastIdx;
      } else if (looksLikeReferenceParagraph(lastEl)) {
        let start = lastIdx;
        while (start > 0 && looksLikeReferenceParagraph(finalChildren[start - 1])) {
          start--;
        }
        if (lastIdx - start >= 1) {
          refStartIndex = start;
        }
      }
    }

    if (refStartIndex !== -1) {
      const wrapper = doc.createElement('div');
      wrapper.className = 'nm-references';

      const tailNodes = finalChildren.slice(refStartIndex);
      const firstNode = tailNodes[0];
      firstNode.before(wrapper);

      tailNodes.forEach((node, idx) => {
        if (idx === 0 && REFERENCES_HEADING_RE.test(getCleanText(node))) {
          node.classList.add('nm-references-heading');
        }
        stripConflictingInlineTypography(node, { preserveUserTypography: true });
        wrapper.appendChild(node);
      });
    }
  }

  return root.innerHTML;
}
