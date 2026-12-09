import { describe, expect, it } from 'vitest';
import { describeLastEdit, formatRelativeTime } from './relativeTime';

const NOW = new Date('2026-12-09T12:00:00Z');

describe('formatRelativeTime', () => {
  it('menos de um minuto vira «agora mesmo»', () => {
    expect(formatRelativeTime('2026-12-09T11:59:30Z', NOW)).toBe('agora mesmo');
  });

  it('usa a maior unidade cabível', () => {
    expect(formatRelativeTime('2026-12-09T11:55:00Z', NOW)).toBe('há 5 minutos');
    expect(formatRelativeTime('2026-12-07T12:00:00Z', NOW)).toBe('há 2 dias');
  });

  it('ignora datas inválidas', () => {
    expect(formatRelativeTime('xx', NOW)).toBe('');
    expect(formatRelativeTime(null, NOW)).toBe('');
  });
});

describe('describeLastEdit', () => {
  it('inclui o autor quando existe', () => {
    expect(describeLastEdit({ at: '2026-12-07T12:00:00Z', by: 'Ana' }, NOW)).toBe('editado há 2 dias por Ana');
    expect(describeLastEdit({ at: '2026-12-07T12:00:00Z', by: null }, NOW)).toBe('editado há 2 dias');
    expect(describeLastEdit(null, NOW)).toBe('');
  });
});
