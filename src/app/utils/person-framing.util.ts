const PERSON_CATEGORY_RE = /\bperfiles?\b/i;

const PERSON_TEXT_HINT_RE =
  /\b(dr\.?|dra\.?|doctor|doctora|m[eé]dic[oa]s?|paciente|pacientes|perfil|perfiles|entrevista|presidente|expresidente|ex\s*-?\s*presidente|director|directora|homenaje|in\s+memoriam|retrato|ponente|conferencista|autor|autora|especialista|profesor|profesora|investigador|investigadora|enfermer[oa]|cirujan[oa]|biograf[ií]a|promoci[oó]n\s+m[eé]dica|decano|decana|ministro|ministra|académic[oa]|academico)\b/i;

export interface PersonFramingResult {
  isPerson: boolean;
  focalX: number; // porcentaje 0..100
  focalY: number; // porcentaje 0..100
}

/**
 * Detecta si una imagen contiene personas o es un retrato editorial usando:
 * 1) Marcado explícito (data-person / clase / sección Perfiles),
 * 2) API nativa FaceDetector del navegador cuando está disponible (para centrar exactamente el rostro),
 * 3) Heurística editorial de texto (alt/título) y proporción vertical/cuadrada.
 */
export async function detectPersonFraming(
  img: HTMLImageElement,
  options?: { category?: string; hint?: string; forcePerson?: boolean },
): Promise<PersonFramingResult> {
  const naturalW = img.naturalWidth || img.width || 0;
  const naturalH = img.naturalHeight || img.height || 0;

  // 1. Intentar detección real de rostro (Chrome/Edge con FaceDetector) para punto focal exacto
  if (
    typeof window !== 'undefined' &&
    'FaceDetector' in window &&
    naturalW > 0 &&
    naturalH > 0
  ) {
    try {
      const DetectorCtor = (window as unknown as { FaceDetector: new (opts?: unknown) => { detect: (el: HTMLImageElement) => Promise<{ boundingBox: DOMRectReadOnly }[]> } }).FaceDetector;
      const detector = new DetectorCtor({ fastMode: true, maxDetectedFaces: 3 });
      const faces = await detector.detect(img);
      if (Array.isArray(faces) && faces.length > 0) {
        // Seleccionar el rostro principal (mayor área)
        const primary = [...faces].sort(
          (a, b) =>
            b.boundingBox.width * b.boundingBox.height -
            a.boundingBox.width * a.boundingBox.height,
        )[0];
        const box = primary.boundingBox;
        const cx = Math.max(10, Math.min(90, ((box.x + box.width * 0.5) / naturalW) * 100));
        // Ligeramente hacia el tercio superior del rostro para dar aire sobre la cabeza
        const cy = Math.max(8, Math.min(75, ((box.y + box.height * 0.35) / naturalH) * 100));
        return { isPerson: true, focalX: Math.round(cx), focalY: Math.round(cy) };
      }
    } catch {
      // Silencioso si el navegador bloquea CORS o FaceDetector no está habilitado
    }
  }

  // 2. Marcado explícito o sección Perfiles
  const explicitPerson =
    Boolean(options?.forcePerson) ||
    img.dataset['person'] === 'true' ||
    img.classList.contains('nm-person-photo') ||
    img.classList.contains('nm-person-closeup') ||
    Boolean(options?.category && PERSON_CATEGORY_RE.test(options.category));

  if (explicitPerson) {
    return { isPerson: true, focalX: 50, focalY: 15 };
  }

  // 3. Proporción vertical / casi cuadrada (retratos de médicos o entrevistas)
  const isPortraitOrSquare = naturalW > 0 && naturalH > 0 && naturalH >= naturalW * 0.82;
  const combinedText = `${options?.hint ?? ''} ${img.alt ?? ''}`.trim();
  const textSuggestsPerson = Boolean(combinedText && PERSON_TEXT_HINT_RE.test(combinedText));

  if (isPortraitOrSquare || textSuggestsPerson) {
    return {
      isPerson: true,
      focalX: 50,
      focalY: isPortraitOrSquare ? 15 : 18,
    };
  }

  return { isPerson: false, focalX: 50, focalY: 22 };
}

/**
 * Aplica clases y variables CSS de punto focal (--focal-x / --focal-y) a una imagen
 * y su contenedor multimedia para mostrar personas en primer plano en relación 1:1.
 */
export function applyPersonFramingToElement(
  img: HTMLImageElement,
  result: PersonFramingResult,
): void {
  const wrapper = img.closest(
    'figure, .hero-lead-media, .secondary-hero-media, .stitch-card-media, .featured-lead-media, .featured-large-media, .compact-archive-media, .recent-thumb-wrap, .editorial-media, .hero-img-wrap',
  );

  if (result.isPerson) {
    img.classList.add('nm-person-closeup');
    img.style.setProperty('--focal-x', `${result.focalX}%`);
    img.style.setProperty('--focal-y', `${result.focalY}%`);
    if (wrapper) {
      wrapper.classList.add('has-person-closeup');
    }
  } else {
    img.classList.remove('nm-person-closeup');
    img.style.removeProperty('--focal-x');
    img.style.removeProperty('--focal-y');
    if (wrapper) {
      wrapper.classList.remove('has-person-closeup');
    }
  }
}

/**
 * Escanea todas las imágenes dentro de un contenedor .nm-prose (HTML dinámico de un artículo)
 * y aplica automáticamente el encuadre 1:1 en primer plano a las que contengan personas.
 */
export function enhanceProsePersonImages(
  container: HTMLElement | null | undefined,
  categoryHint?: string,
): void {
  if (!container) return;
  const imgs = Array.from(container.querySelectorAll('img')).filter(
    (img) => !img.closest('table'),
  );

  for (const img of imgs) {
    const figcaptionText = img.closest('figure')?.querySelector('figcaption')?.textContent ?? '';
    const evaluate = () => {
      void detectPersonFraming(img, {
        category: categoryHint,
        hint: `${img.alt || ''} ${figcaptionText}`,
      }).then((res) => applyPersonFramingToElement(img, res));
    };

    if (img.complete && img.naturalWidth > 0) {
      evaluate();
    } else {
      img.addEventListener('load', evaluate, { once: true });
    }
  }
}
