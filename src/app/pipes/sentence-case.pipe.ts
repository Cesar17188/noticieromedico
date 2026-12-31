import { Pipe, PipeTransform } from '@angular/core';

const PRESERVED_ACRONYMS = new Set([
  'OMS', 'OPS', 'MSP', 'IESS', 'ISSFA', 'ISSPOL', 'FDA', 'EMA', 'CDC', 'NIH',
  'ADA', 'AHA', 'ACC', 'ESC', 'NICE', 'IA', 'ADN', 'ARN', 'VIH', 'SIDA', 'VPH',
  'VHB', 'VHC', 'UCI', 'UCIN', 'EPOC', 'ELA', 'TEA', 'TDAH', 'IMC', 'HTA',
  'DM1', 'DM2', 'DT1', 'DT2', 'COVID', 'SARS', 'PCR', 'ELISA', 'TAC', 'RMN',
  'ECG', 'EKG', 'EEG', 'GLP', 'GIP', 'SGLT2', 'LDL', 'HDL', 'TSH', 'PSA',
  'CEA', 'HPV', 'WHO', 'ONU', 'UNICEF', 'UNESCO', 'UCE', 'PUCE', 'USFQ',
  'UDLA', 'ESPOL', 'SOLCA', 'INEC', 'ARCSA', 'FME', 'SEE', 'SEC', 'CONASA',
  'USA', 'UE', 'NEJM', 'SOE', 'SEEN', 'ACV', 'IAM', 'ERC',
  'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
  'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
  'XXI', 'XXII', 'XXIII', 'XXIV', 'XXV',
]);

const SPECIAL_TOKENS: Record<string, string> = {
  hba1c: 'HbA1c',
  'covid-19': 'COVID-19',
  'sars-cov-2': 'SARS-CoV-2',
  'glp-1': 'GLP-1',
  'ee.uu.': 'EE.UU.',
};

// Conectores, artículos y preposiciones que van en minúscula dentro de Caja Mixta en español
// (salvo si abren el título o siguen a ':', '.', '?', '!', '¿', '¡', '—' o salto de línea)
const SPANISH_MINOR_WORDS = new Set([
  'a', 'al', 'ante', 'bajo', 'como', 'con', 'contra', 'de', 'del', 'desde',
  'durante', 'e', 'el', 'en', 'entre', 'hacia', 'hasta', 'la', 'las', 'le',
  'les', 'lo', 'los', 'mediante', 'ni', 'o', 'para', 'pero', 'por', 'que',
  'se', 'segun', 'según', 'sin', 'sobre', 'su', 'sus', 'tras', 'u', 'un',
  'una', 'unas', 'unos', 'vs', 'y',
]);

function capitalizeFirstChar(word: string): string {
  if (!word) return word;
  return word.charAt(0).toLocaleUpperCase('es') + word.slice(1);
}

function formatMixedCaseWord(word: string, forceCapitalize: boolean): string {
  const lower = word.toLocaleLowerCase('es');
  if (SPECIAL_TOKENS[lower]) {
    return SPECIAL_TOKENS[lower];
  }

  // Palabras con guion (ej. "COVID-19", "médico-quirúrgico", "GLP-1")
  if (word.includes('-')) {
    return word
      .split('-')
      .map((part, idx) => formatMixedCaseWord(part, forceCapitalize || idx === 0))
      .join('-');
  }

  const upper = word.toLocaleUpperCase('es');
  if (PRESERVED_ACRONYMS.has(upper)) {
    return upper;
  }

  if (!forceCapitalize && SPANISH_MINOR_WORDS.has(lower)) {
    return lower;
  }

  return capitalizeFirstChar(lower);
}

function applySpanishMixedCase(text: string, state: { forceNextCap: boolean }): string {
  // Recorremos tokens de palabras y separadores preservando puntuación y espacios exactos
  return text.replace(
    /([A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+(?:-[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+)*)|([^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+)/g,
    (match, word: string | undefined, sep: string | undefined) => {
      if (word) {
        const formatted = formatMixedCaseWord(word, state.forceNextCap);
        state.forceNextCap = false;
        return formatted;
      }
      if (sep) {
        if (/[:.?!¿¡—–\n]/.test(sep)) {
          state.forceNextCap = true;
        }
        return sep;
      }
      return match;
    },
  );
}

function applyInitialCapitalOnly(text: string, state: { capitalized: boolean }): string {
  const lower = text.toLocaleLowerCase('es');
  if (state.capitalized) return lower;
  return lower.replace(/[a-záéíóúüñ]/i, (ch) => {
    state.capitalized = true;
    return ch.toLocaleUpperCase('es');
  });
}

/**
 * Aplica formato de Caja Mixta editorial en español (ej. "Ciencia y Tecnología",
 * "Consulta Externa") para nombres de secciones.
 */
export function toSpanishMixedCase(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return applySpanishMixedCase(trimmed, { forceNextCap: true });
}

/**
 * Aplica formato de oración estricto para títulos de entradas:
 * solo la primera letra al inicio en mayúscula y todas las demás en minúscula.
 */
export function toSpanishSentenceCase(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return applyInitialCapitalOnly(trimmed, { capitalized: false });
}

/**
 * Normaliza un fragmento HTML de título dejando solo la primera letra al inicio en mayúscula
 * y el resto en minúscula, conservando todas las etiquetas inline (<strong>, <em>, <span>, <sup>, <br>).
 */
export function normalizeHtmlSentenceCase(html: string | null | undefined): string {
  if (!html) return '';
  if (!/<[a-z][\s\S]*>/i.test(html)) {
    return toSpanishSentenceCase(html);
  }
  if (typeof DOMParser === 'undefined') {
    return html;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return html;

  const state = { capitalized: false };
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const raw = node.nodeValue || '';
    if (raw.length > 0) {
      node.nodeValue = applyInitialCapitalOnly(raw, state);
    }
    node = walker.nextNode();
  }

  return root.innerHTML;
}

/**
 * Normaliza encabezados (h1–h4) dentro del cuerpo HTML de un artículo a Caja Mixta
 * sin alterar los párrafos, enlaces ni tablas.
 */
export function normalizeArticleHeadingsSentenceCase(html: string | null | undefined): string {
  if (!html || !/<h[1-4]\b/i.test(html) || typeof DOMParser === 'undefined') {
    return html ?? '';
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return html;

  root.querySelectorAll('h1, h2, h3, h4').forEach((heading) => {
    heading.innerHTML = normalizeHtmlSentenceCase(heading.innerHTML);
  });

  return root.innerHTML;
}

@Pipe({
  name: 'sentenceCase',
  standalone: true,
})
export class SentenceCasePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return toSpanishSentenceCase(value);
  }
}
