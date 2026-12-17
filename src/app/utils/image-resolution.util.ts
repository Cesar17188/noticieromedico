export interface ImageOptimizationOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxBytesBeforeReencode?: number;
}

const DEFAULT_OPTS: Required<ImageOptimizationOptions> = {
  maxWidth: 1600,
  maxHeight: 1600,
  quality: 0.86,
  maxBytesBeforeReencode: 380 * 1024,
};

/**
 * Ajusta automáticamente la resolución y el peso de una imagen antes de subirla a Supabase:
 * - Respeta SVG y GIF (posibles animaciones) sin alterar.
 * - Redimensiona proporcionalmente imágenes mayores a 1600px con suavizado de alta calidad.
 * - Re-codifica imágenes pesadas a WebP (con respaldo JPEG) manteniendo nitidez editorial.
 */
export async function optimizeImageFileForUpload(
  file: File,
  options?: ImageOptimizationOptions,
): Promise<File> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('image/') || mime === 'image/svg+xml' || mime === 'image/gif') {
    return file;
  }

  const opts = { ...DEFAULT_OPTS, ...(options ?? {}) };

  try {
    const img = await loadHtmlImage(file);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) return file;

    const scale = Math.min(1, opts.maxWidth / naturalW, opts.maxHeight / naturalH);
    const needsResize = scale < 0.999;
    const needsReencode = file.size > opts.maxBytesBeforeReencode;

    if (!needsResize && !needsReencode) {
      return file;
    }

    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Preferir WebP (más ligero y con soporte de transparencia); respaldo JPEG/PNG si no soporta WebP
    const preferredMime = mime === 'image/png' ? 'image/webp' : 'image/webp';
    let blob = await canvasToBlob(canvas, preferredMime, opts.quality);
    let outMime = preferredMime;
    let outExt = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      outMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
      outExt = outMime === 'image/png' ? 'png' : 'jpg';
      blob = await canvasToBlob(canvas, outMime, opts.quality);
    }

    if (!blob) return file;

    // Si no hubo redimensionamiento y el archivo optimizado terminó siendo mayor, conservar original
    if (!needsResize && blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'imagen';
    return new File([blob], `${baseName}.${outExt}`, {
      type: outMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}
