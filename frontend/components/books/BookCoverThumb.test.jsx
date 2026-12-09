// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import BookCoverThumb, { coverCandidates } from './BookCoverThumb';
import { normalizeBook } from '../../lib/apiNormalize';

afterEach(cleanup);

/** Resposta real de `GET /books` (campos em camelCase + `cover_thumb_url`). */
const apiCard = {
  id: 7,
  title: 'Crítica Literária',
  coverImage: 'uid/library/capa.jpg',
  cover_thumb_url: 'https://luditeca.com/media/covers/uid/library/.thumbs/capa.jpg.thumb.png',
  bookType: 'animated',
};

describe('coverCandidates', () => {
  it('lê a capa vinda da API depois de normalizada (regressão: capas em branco)', () => {
    const book = normalizeBook(apiCard);
    expect(book.cover_image).toBe('uid/library/capa.jpg');
    expect(coverCandidates(book)).toEqual([
      apiCard.cover_thumb_url,
      expect.stringMatching(/\/covers\/uid\/library\/capa\.jpg$/),
    ]);
  });

  it('usa URL absoluta da capa tal como vem e não repete', () => {
    const url = 'https://cdn.example/capa.png';
    expect(coverCandidates({ cover_thumb_url: url, cover_image: url })).toEqual([url]);
  });

  it('devolve lista vazia sem capa', () => {
    expect(coverCandidates({ cover_image: '  ', cover_thumb_url: null })).toEqual([]);
  });
});

describe('BookCoverThumb', () => {
  it('passa da miniatura à capa e, se ambas falharem, mostra a inicial', () => {
    const book = normalizeBook(apiCard);
    const { container } = render(<BookCoverThumb book={book} />);

    let img = container.querySelector('img');
    expect(img.getAttribute('src')).toBe(apiCard.cover_thumb_url);

    fireEvent.error(img);
    img = container.querySelector('img');
    expect(img.getAttribute('src')).toMatch(/\/covers\/uid\/library\/capa\.jpg$/);

    fireEvent.error(img);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('C');
  });

  it('mostra a inicial quando o livro não tem capa', () => {
    const { container } = render(<BookCoverThumb book={{ title: 'água', book_type: 'digital' }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('Á');
  });
});
