import { afterEach, describe, expect, it } from 'vitest';
import { getFileUrl } from './mediaUrl';

const ORIGINAL = process.env.NEXT_PUBLIC_MEDIA_BASE_URL;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_MEDIA_BASE_URL;
  else process.env.NEXT_PUBLIC_MEDIA_BASE_URL = ORIGINAL;
});

describe('getFileUrl', () => {
  it('monta bucket + caminho sobre a base pública', () => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = 'https://luditeca.com/media/';
    expect(getFileUrl('covers', 'livro/capa.webp')).toBe(
      'https://luditeca.com/media/covers/livro/capa.webp',
    );
  });

  it('remove prefixos duplicados media/ e o próprio bucket', () => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = 'https://x.test/media';
    expect(getFileUrl('covers', '/media/media/covers/a.png')).toBe('https://x.test/media/covers/a.png');
  });

  it('codifica caracteres especiais em cada segmento', () => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = 'https://x.test/media';
    expect(getFileUrl('books', 'pasta com espaço/ç#?.png')).toBe(
      'https://x.test/media/books/pasta%20com%20espa%C3%A7o/%C3%A7%23%3F.png',
    );
  });

  it('sem caminho devolve só a base', () => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = 'https://x.test/media';
    expect(getFileUrl('books', '')).toBe('https://x.test/media');
  });
});
