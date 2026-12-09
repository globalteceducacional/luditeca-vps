import { useEffect, useMemo, useState } from 'react';
import { getFileUrl } from '../../lib/mediaUrl';

/** Cor do marcador sem capa, por tipo de livro. */
const TYPE_COLORS = {
  animated: '#6366f1',
  interactive: '#0ea5e9',
  digital: '#f59e0b',
};

/** URL absoluta de uma capa guardada como chave (`uid/library/x.jpg`) ou URL completa. */
export function resolveCoverUrl(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return null;
  if (/^(https?:|data:|blob:)/i.test(s)) return s;
  return getFileUrl('covers', s);
}

/**
 * Lista ordenada de URLs a tentar: miniatura (leve) e depois a capa original.
 * Exportada para testes.
 */
export function coverCandidates(book) {
  const list = [book?.cover_thumb_url, resolveCoverUrl(book?.cover_image)]
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean);
  return [...new Set(list)];
}

/**
 * Capa do card de livro. Usa `<img>` (e não `background-image`) para saber quando
 * o arquivo falha: passa à URL seguinte e, sem nenhuma, mostra a inicial do título.
 */
export default function BookCoverThumb({ book, height = 160 }) {
  const candidates = useMemo(
    () => coverCandidates(book),
    [book?.cover_thumb_url, book?.cover_image], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [candidates]);

  const src = candidates[index];
  const title = String(book?.title || '').trim();

  if (!src) {
    const initial = (title.match(/[\p{L}\p{N}]/u)?.[0] || '?').toUpperCase();
    return (
      <div
        className="luditeca-book-cover luditeca-book-cover--empty"
        style={{ height, backgroundColor: TYPE_COLORS[book?.book_type] || '#64748b' }}
        role="img"
        aria-label={title ? `Sem capa: ${title}` : 'Sem capa'}
      >
        <span aria-hidden="true">{initial}</span>
      </div>
    );
  }

  return (
    <div className="luditeca-book-cover" style={{ height }}>
      <img
        key={src}
        src={src}
        alt={title ? `Capa de ${title}` : 'Capa do livro'}
        loading="lazy"
        decoding="async"
        onError={() => setIndex((i) => i + 1)}
      />
    </div>
  );
}
