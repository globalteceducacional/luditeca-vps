import { describe, expect, it } from 'vitest';
import { sanitizeNumericFields } from './sanitizeNumeric';

describe('sanitizeNumericFields', () => {
  it('troca string vazia por null nos campos numéricos', () => {
    expect(sanitizeNumericFields({ author_id: '', category_id: '', title: '' })).toEqual({
      author_id: null,
      category_id: null,
      title: '',
    });
  });

  it('percorre objetos e listas aninhados', () => {
    const out = sanitizeNumericFields({ pages: [{ x: '', y: 5, elements: [{ width: '' }] }] });
    expect(out.pages[0]).toEqual({ x: null, y: 5, elements: [{ width: null }] });
  });

  it('aceita campos extra e não altera o original', () => {
    const input = { custom: '', x: 0 };
    const out = sanitizeNumericFields(input, ['custom']);
    expect(out).toEqual({ custom: null, x: 0 });
    expect(input.custom).toBe('');
  });

  it('devolve valores não-objeto sem mexer', () => {
    expect(sanitizeNumericFields(null)).toBeNull();
    expect(sanitizeNumericFields('abc')).toBe('abc');
  });
});
