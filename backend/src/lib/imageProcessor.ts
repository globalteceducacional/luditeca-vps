/**
 * Processamento de imagem com Sharp.
 *
 * Responsabilidades:
 *  - Gerar thumbnail PNG de imagens estáticas e do 1.º frame de GIFs animados.
 *  - Reduzir mídia para entrega ao app (largura máxima, recompressão, GIF → WebP animado).
 *  - Converter uploads para WebP de forma opcional.
 *  - Retornar metadados básicos (largura, altura, formato) sem alterar o original.
 */
import sharp from 'sharp';

export interface ThumbnailOptions {
  /** Largura máxima do thumbnail em px. Default: 400 */
  width?: number;
  /** Altura máxima do thumbnail em px. Default: 300 */
  height?: number;
  /** Compressão PNG (0-9). Default: 9 */
  compressionLevel?: number;
}

export interface ImageMeta {
  width: number;
  height: number;
  format: string;
  size: number;
}

/**
 * Retorna `true` se o buffer/mimetype representa um formato de imagem suportado pelo Sharp.
 * Áudio, vídeo e PDFs retornam `false`.
 */
export function isSupportedImageType(contentType: string): boolean {
  const ct = contentType.toLowerCase();
  return (
    ct.startsWith('image/') &&
    !ct.includes('svg') // SVG é suportado mas não é raster; não geramos thumb
  );
}

/**
 * Gera um thumbnail PNG a partir do buffer original.
 * Para GIFs animados, extrai apenas o primeiro frame (Sharp abre GIF automaticamente no 1.º frame).
 * Retorna `null` se o formato não for suportado ou ocorrer erro.
 */
export async function generateThumbnail(
  inputBuf: Buffer,
  contentType: string,
  opts: ThumbnailOptions = {},
): Promise<Buffer | null> {
  if (!isSupportedImageType(contentType)) return null;
  const { width = 400, height = 300, compressionLevel = 9 } = opts;
  try {
    const sharpInst = sharp(inputBuf, { animated: false }); // animated:false → 1.º frame de GIF
    const buf = await sharpInst
      .resize(width, height, { fit: 'inside', withoutEnlargement: true })
      // Paleta: miniatura de foto em PNG truecolor ficava maior que a capa JPEG original.
      .png({ compressionLevel, palette: true, quality: 80 })
      .toBuffer();
    return buf;
  } catch {
    return null;
  }
}

/**
 * Extrai metadados da imagem (dimensões, formato).
 * Retorna `null` se falhar.
 */
export async function getImageMeta(inputBuf: Buffer): Promise<ImageMeta | null> {
  try {
    const meta = await sharp(inputBuf).metadata();
    return {
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      format: meta.format ?? 'unknown',
      size: inputBuf.length,
    };
  } catch {
    return null;
  }
}

/** Mesma convenção do upload: `dir/.thumbs/{basename}.thumb.png`. */
export function companionThumbnailKey(mediaKey: string): string {
  const norm = String(mediaKey || '').replace(/\\/g, '/');
  const slash = norm.lastIndexOf('/');
  const dir = slash >= 0 ? norm.slice(0, slash) : '.';
  const base = slash >= 0 ? norm.slice(slash + 1) : norm;
  return `${dir}/.thumbs/${base}.thumb.png`;
}

/** Largura máxima servida ao app (slides 16:9 em 1080p). */
export const MAX_DELIVERY_WIDTH = 1920;
/** Largura máxima para capas: o app nunca as mostra acima disto. */
export const MAX_COVER_WIDTH = 1280;

export interface OptimizeOptions {
  /** Default: {@link MAX_DELIVERY_WIDTH}. */
  maxWidth?: number;
  /**
   * `false` (default): converte para WebP (animado se a origem for animada).
   * `true`: mantém o formato original (para reescrever ficheiros já referenciados).
   */
  keepFormat?: boolean;
  /** Imagens estáticas abaixo deste tamanho e dentro da largura ficam intactas. Default: 300 KB. */
  minBytes?: number;
}

export interface OptimizedImage {
  buffer: Buffer;
  contentType: string;
  /** Extensão com ponto, em minúsculas (ex.: `.webp`). */
  ext: string;
  changed: boolean;
}

const EXT_BY_FORMAT: Record<string, { ext: string; contentType: string }> = {
  png: { ext: '.png', contentType: 'image/png' },
  jpeg: { ext: '.jpg', contentType: 'image/jpeg' },
  webp: { ext: '.webp', contentType: 'image/webp' },
  gif: { ext: '.gif', contentType: 'image/gif' },
};

/**
 * Reduz imagens para entrega ao app: limita a largura e recomprime.
 * GIFs animados (import de PPTX chega a 40 MB por slide) viram WebP animado.
 * Nunca lança: em caso de erro ou se o resultado não for menor, devolve o original.
 */
export async function optimizeImageForDelivery(
  input: Buffer,
  contentType: string,
  opts: OptimizeOptions = {},
): Promise<OptimizedImage> {
  const { maxWidth = MAX_DELIVERY_WIDTH, keepFormat = false, minBytes = 300 * 1024 } = opts;
  const unchanged = (format?: string): OptimizedImage => {
    const known = format ? EXT_BY_FORMAT[format] : undefined;
    return {
      buffer: input,
      contentType: known?.contentType ?? contentType,
      ext: known?.ext ?? '',
      changed: false,
    };
  };
  if (!isSupportedImageType(contentType)) return unchanged();

  try {
    // GIFs de slide passam facilmente do limite de pixels default (todas as frames contam).
    const meta = await sharp(input, { animated: true, limitInputPixels: false }).metadata();
    const format = meta.format ?? '';
    if (!EXT_BY_FORMAT[format]) return unchanged();
    const width = meta.width ?? 0;
    const animated = (meta.pages ?? 1) > 1;
    const tooWide = width > maxWidth;
    if (!animated && !tooWide && input.length < minBytes) return unchanged(format);

    let pipeline = sharp(input, { animated, limitInputPixels: false });
    if (tooWide) pipeline = pipeline.resize({ width: maxWidth, withoutEnlargement: true });

    let target = keepFormat ? format : 'webp';
    if (target === 'png') {
      pipeline = pipeline.png({ palette: true, quality: 90, compressionLevel: 9 });
    } else if (target === 'jpeg') {
      pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true });
    } else if (target === 'gif') {
      pipeline = pipeline.gif();
    } else {
      target = 'webp';
      // q70/effort 4: slide-006.gif 40 MB → 9,5 MB em ~23 s; effort maior quase não ganha.
      pipeline = pipeline.webp({ quality: animated ? 70 : 80, effort: 4 });
    }

    const buffer = await pipeline.toBuffer();
    if (buffer.length >= input.length && !tooWide) return unchanged(format);
    return { buffer, ...EXT_BY_FORMAT[target], changed: true };
  } catch {
    return unchanged();
  }
}

/**
 * Converte a imagem para WebP.
 * Retorna `null` se não for suportado ou falhar.
 */
export async function convertToWebP(inputBuf: Buffer, quality = 82): Promise<Buffer | null> {
  try {
    return await sharp(inputBuf).webp({ quality }).toBuffer();
  } catch {
    return null;
  }
}
