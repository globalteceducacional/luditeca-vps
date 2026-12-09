const UNITS = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/**
 * «há 2 dias», «há 5 minutos», «agora mesmo» (pt-BR).
 * @param {string|Date|null|undefined} value
 * @param {Date} [now]
 */
export function formatRelativeTime(value, now = new Date()) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return 'agora mesmo';
  const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'always' });
  for (const [unit, secs] of UNITS) {
    if (abs >= secs) return rtf.format(Math.round(diffSec / secs), unit);
  }
  return 'agora mesmo';
}

/** «editado há 2 dias por Ana» */
export function describeLastEdit(lastEdit, now) {
  if (!lastEdit?.at) return '';
  const when = formatRelativeTime(lastEdit.at, now);
  return lastEdit.by ? `editado ${when} por ${lastEdit.by}` : `editado ${when}`;
}
