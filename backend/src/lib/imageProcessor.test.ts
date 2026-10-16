import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { companionThumbnailKey, optimizeImageForDelivery } from './imageProcessor.js';

function solid(width: number, height: number, r: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r, g: 120, b: 200 } },
  });
}

/** Ruído para o PNG não comprimir a quase nada (como uma capa real). */
function noisyPng(width: number, height: number) {
  const raw = Buffer.alloc(width * height * 3);
  let seed = 42;
  for (let i = 0; i < raw.length; i++) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    raw[i] = seed >>> 24;
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function animatedGif(width: number, height: number, frames: number) {
  const parts = await Promise.all(
    Array.from({ length: frames }, (_, i) => solid(width, height, i * 40).png().toBuffer()),
  );
  return sharp(parts, { join: { animated: true } }).gif().toBuffer();
}

describe('companionThumbnailKey', () => {
  it('segue a convenção do upload', () => {
    expect(companionThumbnailKey('uid/library/capa.png')).toBe(
      'uid/library/.thumbs/capa.png.thumb.png',
    );
  });
});

describe('optimizeImageForDelivery', () => {
  it('converte GIF animado em WebP animado com largura máxima', async () => {
    const gif = await animatedGif(2400, 100, 3);
    const out = await optimizeImageForDelivery(gif, 'image/gif');
    expect(out.changed).toBe(true);
    expect(out.ext).toBe('.webp');
    expect(out.contentType).toBe('image/webp');
    const meta = await sharp(out.buffer, { animated: true }).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.pages).toBe(3);
    expect(meta.width).toBe(1920);
  });

  it('redimensiona PNG grande mantendo o formato quando pedido', async () => {
    const png = await noisyPng(2800, 600);
    const out = await optimizeImageForDelivery(png, 'image/png', {
      keepFormat: true,
      maxWidth: 1280,
    });
    expect(out.changed).toBe(true);
    expect(out.ext).toBe('.png');
    expect(out.buffer.length).toBeLessThan(png.length);
    expect((await sharp(out.buffer).metadata()).width).toBe(1280);
  });

  it('deixa intactas imagens pequenas dentro do limite', async () => {
    const png = await solid(200, 100, 10).png().toBuffer();
    const out = await optimizeImageForDelivery(png, 'image/png');
    expect(out.changed).toBe(false);
    expect(out.buffer).toBe(png);
  });

  it('não mexe em tipos que não são imagem', async () => {
    const buf = Buffer.from('%PDF-1.4');
    const out = await optimizeImageForDelivery(buf, 'application/pdf');
    expect(out.changed).toBe(false);
  });
});
