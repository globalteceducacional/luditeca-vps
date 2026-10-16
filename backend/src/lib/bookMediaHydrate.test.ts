import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let storageDir = '';
let hydrateBookCardUrls: typeof import('./bookMediaHydrate.js').hydrateBookCardUrls;

beforeAll(async () => {
  storageDir = await mkdtemp(path.join(os.tmpdir(), 'luditeca-storage-'));
  // s3.ts lê o driver no import: configurar antes de carregar o módulo.
  process.env.STORAGE_DRIVER = 'local';
  process.env.LOCAL_STORAGE_DIR = storageDir;
  process.env.PUBLIC_MEDIA_BASE = '/media';
  const thumbDir = path.join(storageDir, 'covers', 'uid', 'library', '.thumbs');
  await mkdir(thumbDir, { recursive: true });
  await writeFile(path.join(thumbDir, 'com-thumb.png.thumb.png'), 'x');
  ({ hydrateBookCardUrls } = await import('./bookMediaHydrate.js'));
});

afterAll(async () => {
  await rm(storageDir, { recursive: true, force: true });
});

describe('hydrateBookCardUrls', () => {
  it('expõe cover_thumb_url quando a miniatura existe', async () => {
    const card: Record<string, unknown> = { coverImage: '/media/covers/uid/library/com-thumb.png' };
    await hydrateBookCardUrls(card, new Map());
    expect(card.cover_thumb_url).toBe('/media/covers/uid/library/.thumbs/com-thumb.png.thumb.png');
    expect(card.coverImage).toBe('/media/covers/uid/library/com-thumb.png');
  });

  it('aceita a chave pura que o CMS grava em cover_image (bucket covers)', async () => {
    const card: Record<string, unknown> = { cover_image: 'uid/library/com-thumb.png' };
    await hydrateBookCardUrls(card, new Map());
    expect(card.cover_thumb_url).toBe('/media/covers/uid/library/.thumbs/com-thumb.png.thumb.png');
  });

  it('devolve null sem miniatura ou com capa externa', async () => {
    const semThumb: Record<string, unknown> = { coverImage: '/media/covers/uid/library/sem.png' };
    const externa: Record<string, unknown> = { coverImage: 'https://exemplo.com/capa.png' };
    const cache = new Map<string, string>();
    await Promise.all([hydrateBookCardUrls(semThumb, cache), hydrateBookCardUrls(externa, cache)]);
    expect(semThumb.cover_thumb_url).toBeNull();
    expect(externa.cover_thumb_url).toBeNull();
  });
});
