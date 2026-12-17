import { Category } from '../models/blog.models';
import { toSpanishSentenceCase } from '../pipes/sentence-case.pipe';

export type SectionThemeKey =
  | 'terracota'
  | 'azul-innovacion'
  | 'verde-petroleo'
  | 'petroleo'
  | 'azul-ciencia'
  | 'verde-clinico'
  | 'verde-bosque'
  | 'azul-acero'
  | 'verde-salvia'
  | 'ocre-editorial'
  | 'borgona-clinico'
  | 'cobre-editorial'
  | 'pizarra-petroleo'
  | 'marino-editorial'
  | 'petroleo-verde'
  | 'especiales';

export interface SectionTheme {
  key: SectionThemeKey;
  isSpecial: boolean;
  titleColor: string;
  titleAccentColor: string;
  accentColor: string;
  softBg: string;
  softBorder: string;
  twoToneTitle: boolean;
}

export interface SplitSectionTitle {
  lead: string;
  accent: string;
}

const SECTION_THEMES: Record<SectionThemeKey, SectionTheme> = {
  terracota: {
    key: 'terracota',
    isSpecial: false,
    titleColor: 'var(--nm-terracota)',
    titleAccentColor: 'var(--nm-terracota)',
    accentColor: 'var(--nm-terracota)',
    softBg: 'var(--nm-terracota-soft)',
    softBorder: 'var(--nm-terracota-border)',
    twoToneTitle: false,
  },
  'azul-innovacion': {
    key: 'azul-innovacion',
    isSpecial: false,
    titleColor: 'var(--nm-azul-innovacion)',
    titleAccentColor: 'var(--nm-azul-innovacion)',
    accentColor: 'var(--nm-azul-innovacion)',
    softBg: 'var(--nm-azul-innovacion-soft)',
    softBorder: 'var(--nm-azul-innovacion-border)',
    twoToneTitle: false,
  },
  'verde-petroleo': {
    key: 'verde-petroleo',
    isSpecial: false,
    titleColor: 'var(--nm-verde-petroleo)',
    titleAccentColor: 'var(--nm-verde-petroleo)',
    accentColor: 'var(--nm-verde-petroleo)',
    softBg: 'var(--nm-verde-petroleo-soft)',
    softBorder: 'var(--nm-verde-petroleo-border)',
    twoToneTitle: false,
  },
  petroleo: {
    key: 'petroleo',
    isSpecial: false,
    titleColor: 'var(--nm-petroleo)',
    titleAccentColor: 'var(--nm-petroleo)',
    accentColor: 'var(--nm-petroleo)',
    softBg: 'var(--nm-petroleo-soft)',
    softBorder: 'var(--nm-petroleo-border)',
    twoToneTitle: false,
  },
  'azul-ciencia': {
    key: 'azul-ciencia',
    isSpecial: false,
    titleColor: 'var(--nm-azul-ciencia)',
    titleAccentColor: 'var(--nm-azul-ciencia)',
    accentColor: 'var(--nm-azul-ciencia)',
    softBg: 'var(--nm-azul-ciencia-soft)',
    softBorder: 'var(--nm-azul-ciencia-border)',
    twoToneTitle: false,
  },
  'verde-clinico': {
    key: 'verde-clinico',
    isSpecial: false,
    titleColor: 'var(--nm-verde-clinico)',
    titleAccentColor: 'var(--nm-verde-clinico)',
    accentColor: 'var(--nm-verde-clinico)',
    softBg: 'var(--nm-menta-suave)',
    softBorder: '#b7dbd0',
    twoToneTitle: false,
  },
  'verde-bosque': {
    key: 'verde-bosque',
    isSpecial: false,
    titleColor: 'var(--nm-verde-bosque)',
    titleAccentColor: 'var(--nm-verde-bosque)',
    accentColor: 'var(--nm-verde-bosque)',
    softBg: 'var(--nm-verde-bosque-soft)',
    softBorder: 'var(--nm-verde-bosque-border)',
    twoToneTitle: false,
  },
  'azul-acero': {
    key: 'azul-acero',
    isSpecial: false,
    titleColor: 'var(--nm-azul-acero)',
    titleAccentColor: 'var(--nm-azul-acero)',
    accentColor: 'var(--nm-azul-acero)',
    softBg: 'var(--nm-azul-acero-soft)',
    softBorder: 'var(--nm-azul-acero-border)',
    twoToneTitle: false,
  },
  'verde-salvia': {
    key: 'verde-salvia',
    isSpecial: false,
    titleColor: 'var(--nm-verde-salvia)',
    titleAccentColor: 'var(--nm-verde-salvia)',
    accentColor: 'var(--nm-verde-salvia)',
    softBg: 'var(--nm-verde-salvia-soft)',
    softBorder: 'var(--nm-verde-salvia-border)',
    twoToneTitle: false,
  },
  'ocre-editorial': {
    key: 'ocre-editorial',
    isSpecial: false,
    titleColor: 'var(--nm-ocre-editorial)',
    titleAccentColor: 'var(--nm-ocre-editorial)',
    accentColor: 'var(--nm-ocre-editorial)',
    softBg: 'var(--nm-ocre-editorial-soft)',
    softBorder: 'var(--nm-ocre-editorial-border)',
    twoToneTitle: false,
  },
  'borgona-clinico': {
    key: 'borgona-clinico',
    isSpecial: false,
    titleColor: 'var(--nm-borgona-clinico)',
    titleAccentColor: 'var(--nm-borgona-clinico)',
    accentColor: 'var(--nm-borgona-clinico)',
    softBg: 'var(--nm-borgona-clinico-soft)',
    softBorder: 'var(--nm-borgona-clinico-border)',
    twoToneTitle: false,
  },
  'cobre-editorial': {
    key: 'cobre-editorial',
    isSpecial: false,
    titleColor: 'var(--nm-cobre-editorial)',
    titleAccentColor: 'var(--nm-cobre-editorial)',
    accentColor: 'var(--nm-cobre-editorial)',
    softBg: 'var(--nm-cobre-editorial-soft)',
    softBorder: 'var(--nm-cobre-editorial-border)',
    twoToneTitle: false,
  },
  'pizarra-petroleo': {
    key: 'pizarra-petroleo',
    isSpecial: false,
    titleColor: 'var(--nm-pizarra-petroleo)',
    titleAccentColor: 'var(--nm-pizarra-petroleo)',
    accentColor: 'var(--nm-pizarra-petroleo)',
    softBg: 'var(--nm-pizarra-petroleo-soft)',
    softBorder: 'var(--nm-pizarra-petroleo-border)',
    twoToneTitle: false,
  },
  'marino-editorial': {
    key: 'marino-editorial',
    isSpecial: false,
    titleColor: 'var(--nm-marino-editorial)',
    titleAccentColor: 'var(--nm-marino-editorial)',
    accentColor: 'var(--nm-marino-editorial)',
    softBg: 'var(--nm-marino-editorial-soft)',
    softBorder: 'var(--nm-marino-editorial-border)',
    twoToneTitle: false,
  },
  'petroleo-verde': {
    key: 'petroleo-verde',
    isSpecial: false,
    titleColor: 'var(--nm-petroleo)',
    titleAccentColor: 'var(--nm-verde-clinico)',
    accentColor: 'var(--nm-verde-clinico)',
    softBg: 'var(--nm-menta-suave)',
    softBorder: '#c3dfd6',
    twoToneTitle: true,
  },
  especiales: {
    key: 'especiales',
    isSpecial: true,
    titleColor: 'var(--nm-petroleo)',
    titleAccentColor: 'var(--nm-verde-clinico)',
    accentColor: 'var(--nm-verde-clinico)',
    softBg: 'var(--nm-menta-suave)',
    softBorder: '#b7dbd0',
    twoToneTitle: true,
  },
};

// Paleta rotativa para secciones nuevas creadas desde el administrador
const CUSTOM_SECTION_POOL: SectionThemeKey[] = [
  'azul-ciencia',
  'verde-bosque',
  'ocre-editorial',
  'borgona-clinico',
  'azul-acero',
  'verde-salvia',
  'cobre-editorial',
  'pizarra-petroleo',
  'marino-editorial',
  'verde-clinico',
];

function normalizeLookup(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stableHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Asigna un color editorial único y diferenciado a cada sección dentro de la gama oficial
 * del Editorial Health System (Petróleo, Verde petróleo, Verde clínico, Azul innovación,
 * Terracota y tonos derivados sobrios de alto contraste):
 * - Perfiles -> Terracota (#B24E39)
 * - Coleccionable -> Azul innovación (#235B88)
 * - Editorial -> Verde petróleo (#0E4D52)
 * - Gremiales -> Petróleo (#123747)
 * - Ciencia y Tecnología -> Azul ciencia (#244C8F)
 * - Consulta Externa -> Verde clínico (#086B69)
 * - Noticias -> Verde bosque (#1E6B52)
 * - Actualidad -> Azul acero (#2C5E73)
 * - Salud Mental -> Verde salvia (#3B6E5C)
 * - Agenda -> Ocre editorial (#8C5A2B)
 * - Endocrinología -> Borgoña clínico (#7D3549)
 * - Obesidad -> Cobre editorial (#9A4B2E)
 * - Publicaciones -> Pizarra petróleo (#364F6B)
 * - Noticiero Médico 2020 -> Marino editorial (#1B3B5A)
 * - Especiales -> Recuadro Menta suave con Petróleo y Verde clínico
 * - Nuevas secciones creadas en /admin -> Color único asignado determinísticamente de la misma gama
 */
export function resolveSectionTheme(
  category?: Partial<Pick<Category, 'name' | 'slug' | 'is_special' | 'home_layout'>> | null,
): SectionTheme {
  if (!category) {
    return SECTION_THEMES['petroleo-verde'];
  }

  const slugNorm = normalizeLookup(category.slug);
  const nameNorm = normalizeLookup(category.name);
  const combined = `${slugNorm} ${nameNorm}`.trim();

  if (
    category.is_special ||
    category.home_layout === 'special' ||
    slugNorm === 'especiales' ||
    nameNorm === 'especiales'
  ) {
    return SECTION_THEMES.especiales;
  }

  if (/\bperfiles?\b/.test(combined)) return SECTION_THEMES.terracota;
  if (/\bcoleccionables?\b/.test(combined)) return SECTION_THEMES['azul-innovacion'];
  if (/\beditoriales?\b/.test(combined)) return SECTION_THEMES['verde-petroleo'];
  if (/\bgremiales?\b/.test(combined)) return SECTION_THEMES.petroleo;
  if (/\bciencia\b|\btecnologia\b/.test(combined)) return SECTION_THEMES['azul-ciencia'];
  if (/\bconsulta\s+externa\b/.test(combined)) return SECTION_THEMES['verde-clinico'];
  if (/\bnoticias\b/.test(combined)) return SECTION_THEMES['verde-bosque'];
  if (/\bactualidad\b/.test(combined)) return SECTION_THEMES['azul-acero'];
  if (/\bsalud\s+mental\b/.test(combined)) return SECTION_THEMES['verde-salvia'];
  if (/\bagenda\b/.test(combined)) return SECTION_THEMES['ocre-editorial'];
  if (/\bendocrinologia\b/.test(combined)) return SECTION_THEMES['borgona-clinico'];
  if (/\bobesidad\b/.test(combined)) return SECTION_THEMES['cobre-editorial'];
  if (/\bpublicaciones\b/.test(combined)) return SECTION_THEMES['pizarra-petroleo'];
  if (/\b2020\b/.test(combined)) return SECTION_THEMES['marino-editorial'];

  // Enlaces institucionales / inicio sin categoría de blog
  if (
    !combined ||
    /\b(inicio|ediciones\s+anteriores|quienes\s+somos|contacto)\b/.test(combined)
  ) {
    return SECTION_THEMES['petroleo-verde'];
  }

  // Cualquier sección nueva creada por el administrador recibe su propio tono de la gama
  const idx = stableHash(slugNorm || nameNorm) % CUSTOM_SECTION_POOL.length;
  return SECTION_THEMES[CUSTOM_SECTION_POOL[idx]];
}

/**
 * Devuelve variables CSS inline para aplicar la paleta de la sección en contenedores y encabezados.
 */
export function buildSectionThemeVars(
  category?: Partial<Pick<Category, 'name' | 'slug' | 'is_special' | 'home_layout'>> | null,
): Record<string, string> {
  const theme = resolveSectionTheme(category);
  return {
    '--sec-title': theme.titleColor,
    '--sec-title-accent': theme.titleAccentColor,
    '--sec-accent': theme.accentColor,
    '--sec-soft-bg': theme.softBg,
    '--sec-soft-border': theme.softBorder,
  };
}

/**
 * Devuelve exactamente el título configurado para la sección en el administrador
 * ("Secciones de la portada y entradas destacadas"), normalizado a Caja Mixta.
 */
export function resolveSectionDisplayTitle(
  category?: Partial<Pick<Category, 'name' | 'slug' | 'is_special' | 'home_layout' | 'section_subtitle'>> | null,
): string {
  if (!category) return '';
  return toSpanishSentenceCase(category.name ?? '');
}

/**
 * Divide un título multi-palabra en parte principal y palabra(s) de acento
 * para replicar la composición tipográfica de "Noticiero Médico" (Petróleo + Verde clínico).
 */
export function splitSectionTitle(title: string, twoTone: boolean): SplitSectionTitle {
  const clean = title.trim();
  if (!clean || !twoTone) {
    return { lead: clean, accent: '' };
  }

  const words = clean.split(/\s+/);
  if (words.length <= 1) {
    return { lead: clean, accent: '' };
  }

  if (words.length === 2) {
    return { lead: words[0], accent: words[1] };
  }

  const penultimate = words[words.length - 2];
  if (/^\d{1,2}$/.test(penultimate)) {
    return {
      lead: words.slice(0, -2).join(' '),
      accent: words.slice(-2).join(' '),
    };
  }

  return {
    lead: words.slice(0, -1).join(' '),
    accent: words[words.length - 1],
  };
}
