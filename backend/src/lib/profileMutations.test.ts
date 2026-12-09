import { describe, expect, it } from 'vitest';
import {
  markBookCompleted,
  mergeClientProgress,
  parseBookIdParam,
  parseNonNegativeInt,
  removeBookProgress,
  setBookProgress,
} from './profileMutations.js';

describe('mergeClientProgress', () => {
  it('preserva __xp_meta do servidor e ignora chaves internas do cliente', () => {
    const server = {
      '1': { page: 2, step: 0 },
      __xp_meta: { pages_awarded: { '1': [0, 1, 2] } },
    };
    const client = {
      '1': { page: 5, step: 0 },
      '7': { page: 1, step: 0 },
      __xp_meta: { pages_awarded: {} },
    };
    expect(mergeClientProgress(server, client)).toEqual({
      '1': { page: 5, step: 0 },
      '7': { page: 1, step: 0 },
      __xp_meta: { pages_awarded: { '1': [0, 1, 2] } },
    });
  });

  it('aceita valores inválidos sem rebentar', () => {
    expect(mergeClientProgress(null, 'x')).toEqual({});
    expect(mergeClientProgress([], { '3': { page: 1 } })).toEqual({ '3': { page: 1 } });
  });
});

describe('setBookProgress / removeBookProgress', () => {
  it('altera só o livro pedido e mantém o resto', () => {
    const before = { '1': { page: 1, step: 0 }, __xp_meta: { a: 1 } };
    const after = setBookProgress(before, '2', 3, 1);
    expect(after).toEqual({
      '1': { page: 1, step: 0 },
      '2': { page: 3, step: 1 },
      __xp_meta: { a: 1 },
    });
    expect(before).not.toHaveProperty('2');
    expect(removeBookProgress(after, '1')).toEqual({
      '2': { page: 3, step: 1 },
      __xp_meta: { a: 1 },
    });
  });
});

describe('markBookCompleted', () => {
  it('soma só na primeira conclusão', () => {
    const first = markBookCompleted([], 0, 10);
    expect(first).toEqual({ history: [10], booksRead: 1, newlyCompleted: true });
    const again = markBookCompleted(first.history, first.booksRead, 10);
    expect(again).toEqual({ history: [10], booksRead: 1, newlyCompleted: false });
  });

  it('reconhece IDs gravados como texto', () => {
    expect(markBookCompleted(['10'], 1, 10).newlyCompleted).toBe(false);
  });
});

describe('parsers', () => {
  it('parseNonNegativeInt', () => {
    expect(parseNonNegativeInt(3.7)).toBe(3);
    expect(parseNonNegativeInt('4')).toBe(4);
    expect(parseNonNegativeInt(-1)).toBeNull();
    expect(parseNonNegativeInt('abc')).toBeNull();
  });

  it('parseBookIdParam', () => {
    expect(parseBookIdParam('42')).toBe(42n);
    expect(parseBookIdParam('4a')).toBeNull();
    expect(parseBookIdParam('')).toBeNull();
    expect(parseBookIdParam('-1')).toBeNull();
  });
});
