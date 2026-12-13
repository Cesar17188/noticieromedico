import { Injectable, inject } from '@angular/core';
import { BlogService } from './blog.service';

export interface SuggestedImage {
  url: string;
  thumbUrl: string;
  title: string;
  source: 'wikimedia' | 'local';
  attribution?: string;
}

interface MedicalTopicRule {
  keywords: string[];
  englishQuery: string;
  localFallback: string;
  localTitle: string;
}

const MEDICAL_TOPICS: MedicalTopicRule[] = [
  {
    keywords: ['diabetes', 'glucemia', 'glucosa', 'insulina', 'hba1c', 'dt2', 'prediabetes', 'gip', 'glp'],
    englishQuery: 'diabetes blood glucose meter medical',
    localFallback: '/images/posts/diabetes-1.jpg',
    localTitle: 'Control glucémico y diabetes',
  },
  {
    keywords: ['endocrinologia', 'endocrino', 'tiroides', 'hormona', 'menopausia', 'menstrual', 'embarazo'],
    englishQuery: 'endocrinology medical consultation doctor',
    localFallback: '/images/posts/endocrinologia.jpg',
    localTitle: 'Endocrinología y salud hormonal',
  },
  {
    keywords: ['salud mental', 'psiquiatria', 'depresion', 'ansiedad', 'suicida', 'psicologia', 'antidepresivo', 'estres'],
    englishQuery: 'mental health psychology therapy counseling',
    localFallback: '/images/posts/salud-mental-adolescentes.jpg',
    localTitle: 'Salud mental y bienestar emocional',
  },
  {
    keywords: ['lavanda', 'fitoterapia', 'planta', 'aceite', 'natural'],
    englishQuery: 'lavender essential oil herbal medicine',
    localFallback: '/images/posts/aceite-lavanda.jpg',
    localTitle: 'Fitoterapia clínica',
  },
  {
    keywords: ['corazon', 'coronaria', 'cardiologia', 'cardiovascular', 'arterial', 'hipertension', 'presion', 'infarto'],
    englishQuery: 'cardiology heart stethoscope electrocardiogram',
    localFallback: '/images/posts/og-hero.jpg',
    localTitle: 'Cardiología y salud cardiovascular',
  },
  {
    keywords: ['cancer', 'oncologia', 'tumor', 'mama', 'colon', 'rectal', 'biomarcador', 'quimioterapia'],
    englishQuery: 'oncology cancer research microscope laboratory',
    localFallback: '/images/posts/diabetes-2.png',
    localTitle: 'Oncología e investigación clínica',
  },
  {
    keywords: ['genetica', 'genomica', 'adn', 'arn', 'biotecnologia', 'inteligencia artificial', 'ia', 'gen'],
    englishQuery: 'genetics DNA laboratory medical science',
    localFallback: '/images/posts/evaluacion-salud-mental.jpg',
    localTitle: 'Genética clínica e innovación biomédica',
  },
  {
    keywords: ['antibiotico', 'fagos', 'bacteria', 'virus', 'infeccion', 'infectologia', 'vacuna', 'covid', 'dengue', 'chagas'],
    englishQuery: 'microbiology bacteria laboratory vaccine research',
    localFallback: '/images/posts/og-hero.jpg',
    localTitle: 'Infectología y microbiología médica',
  },
  {
    keywords: ['hombro', 'dolor', 'traumatologia', 'articulacion', 'rodilla', 'espalda', 'fisioterapia', 'hueso', 'osteoporosis'],
    englishQuery: 'physical therapy shoulder pain orthopedics rehabilitation',
    localFallback: '/images/posts/dolor-hombro.jpg',
    localTitle: 'Rehabilitación y consulta musculoesquelética',
  },
  {
    keywords: ['higado', 'hepatitis', 'alcohol', 'hepatico', 'gastroenterologia', 'cirrosis'],
    englishQuery: 'liver medicine hospital clinical examination',
    localFallback: '/images/posts/hepatitis-alcoholica.webp',
    localTitle: 'Hepatología y atención clínica',
  },
  {
    keywords: ['nutricion', 'dieta', 'nitritos', 'obesidad', 'ejercicio', 'alimentacion'],
    englishQuery: 'healthy nutrition balanced diet medicine',
    localFallback: '/images/posts/diabetes-3.jpg',
    localTitle: 'Nutrición clínica y prevención',
  },
  {
    keywords: ['congreso', 'simposio', 'jornada', 'sociedad', 'gremial', 'ecuador', 'historia'],
    englishQuery: 'medical conference auditorium medicine',
    localFallback: '/images/posts/congreso-endocrino.png',
    localTitle: 'Agenda médica y congresos científicos',
  },
  {
    keywords: ['laboratorio', 'sangre', 'diagnostico', 'analisis', 'clinico', 'microscopio'],
    englishQuery: 'clinical laboratory blood test microscope',
    localFallback: '/images/posts/og-hero.jpg',
    localTitle: 'Laboratorio clínico y diagnóstico precoz',
  },
  {
    keywords: ['cerebro', 'neurologia', 'alzheimer', 'demencia', 'epilepsia', 'migraña', 'sueño'],
    englishQuery: 'brain MRI neurology medical scan',
    localFallback: '/images/posts/evaluacion-salud-mental.jpg',
    localTitle: 'Neurología y neurociencias',
  },
  {
    keywords: ['pulmon', 'asma', 'neumologia', 'respiratorio', 'bronquitis', 'neumonia'],
    englishQuery: 'pulmonology chest xray lungs respiratory medicine',
    localFallback: '/images/posts/og-hero.jpg',
    localTitle: 'Neumología y salud respiratoria',
  },
  {
    keywords: ['mujer', 'ginecologia', 'clitoris', 'obstetricia', 'maternidad'],
    englishQuery: 'women health gynecology medical care',
    localFallback: '/images/posts/aceite-lavanda.jpg',
    localTitle: 'Salud integral de la mujer',
  },
  {
    keywords: ['pediatria', 'nino', 'infantil', 'adolescente', 'neonatal'],
    englishQuery: 'pediatrics doctor child healthcare',
    localFallback: '/images/posts/salud-mental-adolescentes.jpg',
    localTitle: 'Pediatría y salud infanto-juvenil',
  },
  {
    keywords: ['farmacologia', 'fda', 'medicamento', 'tratamiento', 'terapia', 'farmaco'],
    englishQuery: 'pharmacology medicine pills clinical pharmacy',
    localFallback: '/images/posts/diabetes-1.jpg',
    localTitle: 'Farmacología clínica y terapéutica',
  },
];

const SPANISH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'en', 'con', 'por',
  'para', 'sobre', 'entre', 'desde', 'hasta', 'hacia', 'sin', 'segun', 'como', 'que', 'cual',
  'quien', 'cuando', 'donde', 'mas', 'menos', 'muy', 'todo', 'toda', 'todos', 'todas', 'este',
  'esta', 'estos', 'estas', 'ese', 'esa', 'su', 'sus', 'al', 'lo', 'le', 'les', 'se', 'son',
  'es', 'fue', 'ser', 'puede', 'pueden', 'nuevo', 'nueva', 'nuevos', 'nuevas', 'parte', 'dia',
  'mundial', 'nacional', 'ecuador', 'noticiero', 'medico', 'salud', 'articulo', 'estudio',
]);

@Injectable({
  providedIn: 'root',
})
export class SuggestedImageService {
  private readonly blogService = inject(BlogService);

  /**
   * Busca imágenes médicas/científicas acordes al título (y categoría opcional)
   * usando Wikimedia Commons (libre de derechos y sin API key) + respaldo curado local.
   */
  async searchByTitle(
    title: string,
    categoryName = '',
    limit = 6,
  ): Promise<{ queryUsed: string; images: SuggestedImage[] }> {
    const { query, matchedRules } = this.buildMedicalSearchQuery(title, categoryName);
    const results: SuggestedImage[] = [];
    const seen = new Set<string>();

    // 1. Consulta en vivo a Wikimedia Commons (CORS habilitado con origin=*)
    try {
      const wikiImages = await this.fetchWikimediaImages(query, limit);
      for (const img of wikiImages) {
        if (!seen.has(img.url)) {
          seen.add(img.url);
          results.push(img);
        }
      }
    } catch {
      // Si no hay red o falla Wikimedia, caemos silenciosamente al catálogo local
    }

    // 2. Complementar siempre con sugerencias locales temáticas para garantizar disponibilidad inmediata
    for (const rule of matchedRules) {
      if (results.length >= limit) break;
      if (!seen.has(rule.localFallback)) {
        seen.add(rule.localFallback);
        results.push({
          url: rule.localFallback,
          thumbUrl: rule.localFallback,
          title: rule.localTitle,
          source: 'local',
        });
      }
    }

    if (results.length === 0) {
      results.push({
        url: '/images/posts/og-hero.jpg',
        thumbUrl: '/images/posts/og-hero.jpg',
        title: 'Noticiero Médico Ecuador',
        source: 'local',
      });
    }

    return { queryUsed: query, images: results.slice(0, limit) };
  }

  /**
   * Opcionalmente copia una imagen externa seleccionada al bucket 'blog-media' de Supabase
   * para conservarla de forma permanente en el propio almacenamiento del portal.
   */
  async mirrorExternalImageToStorage(imageUrl: string): Promise<string> {
    if (!imageUrl || imageUrl.startsWith('/') || !this.blogService.isUsingSupabase) {
      return imageUrl;
    }
    try {
      const res = await fetch(imageUrl);
      if (!res.ok) return imageUrl;
      const blob = await res.blob();
      const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const file = new File([blob], `suggested-${Date.now()}.${ext}`, {
        type: blob.type || 'image/jpeg',
      });
      const uploaded = await this.blogService.uploadImage(file);
      return uploaded.url || imageUrl;
    } catch {
      return imageUrl;
    }
  }

  private normalize(text: string): string {
    return (text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private buildMedicalSearchQuery(
    title: string,
    categoryName: string,
  ): { query: string; matchedRules: MedicalTopicRule[] } {
    const combined = this.normalize(`${title} ${categoryName}`);
    const matchedRules: MedicalTopicRule[] = [];

    for (const rule of MEDICAL_TOPICS) {
      if (rule.keywords.some((kw) => combined.includes(this.normalize(kw)))) {
        matchedRules.push(rule);
      }
    }

    if (matchedRules.length > 0) {
      return { query: matchedRules[0].englishQuery, matchedRules };
    }

    // Extraer palabras clave significativas del título + contexto médico
    const tokens = this.normalize(title)
      .split(' ')
      .filter((w) => w.length >= 4 && !SPANISH_STOPWORDS.has(w))
      .slice(0, 3);

    const query =
      tokens.length > 0 ? `${tokens.join(' ')} medicine medical` : 'medical doctor science hospital';
    return { query, matchedRules };
  }

  private async fetchWikimediaImages(query: string, limit: number): Promise<SuggestedImage[]> {
    const searchQuery = `${query} filetype:bitmap`;
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      origin: '*',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: searchQuery,
      gsrlimit: String(Math.max(10, limit * 2)),
      prop: 'imageinfo',
      iiprop: 'url|mime|size|extmetadata',
      iiurlwidth: '1200',
    });

    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
    if (!res.ok) return [];
    const json = await res.json();
    const pages = Object.values(json?.query?.pages ?? {}) as any[];

    const images: SuggestedImage[] = [];
    for (const page of pages) {
      const info = page?.imageinfo?.[0];
      if (!info) continue;
      const mime: string = info.mime || '';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) continue;
      const width = Number(info.width) || 0;
      const height = Number(info.height) || 0;
      if (width < 420 || height < 240) continue;

      const finalUrl: string = info.thumburl || info.url;
      if (!finalUrl) continue;

      const rawTitle = String(page.title || '')
        .replace(/^File:/i, '')
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim();

      const artistRaw = info.extmetadata?.Artist?.value || '';
      const artistClean = artistRaw.replace(/<[^>]+>/g, '').trim();
      const license = info.extmetadata?.LicenseShortName?.value || '';
      const attribution = [artistClean, license].filter(Boolean).join(' · ') || 'Wikimedia Commons';

      images.push({
        url: finalUrl,
        thumbUrl: finalUrl,
        title: rawTitle || 'Imagen médica sugerida',
        source: 'wikimedia',
        attribution: attribution.slice(0, 120),
      });

      if (images.length >= limit) break;
    }

    return images;
  }
}
