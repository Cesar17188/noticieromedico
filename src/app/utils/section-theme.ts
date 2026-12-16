import { Category } from '../models/blog.models';
import { toSpanishSentenceCase } from '../pipes/sentence-case.pipe';

export type SectionThemeKey =
  | 'terracota'
  | 'azul-innovacion'
  | 'verde-petroleo'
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

function normalizeLookup(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resuelve el tema cromático oficial de una sección de Noticiero Médico:
 * - Perfiles -> Terracota (#B24E39)
 * - Coleccionable -> Azul innovación (#235B88)
 * - Editorial -> Verde petróleo (#0E4D52)
 * - Especiales -> Recuadro del índex en Menta suave con Petróleo y Verde clínico
 * - Resto -> Petróleo (#123747) y Verde clínico (#086B69)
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

  if (/\bperfiles?\b/.test(combined)) {
    return SECTION_THEMES.terracota;
  }

  if (/\bcoleccionables?\b/.test(combined)) {
    return SECTION_THEMES['azul-innovacion'];
  }

  if (/\beditoriales?\b/.test(combined)) {
    return SECTION_THEMES['verde-petroleo'];
  }

  return SECTION_THEMES['petroleo-verde'];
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

  // Si la penúltima palabra es un número breve (ej. "Evidencia en 3 Minutos"), agruparlo en el acento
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
