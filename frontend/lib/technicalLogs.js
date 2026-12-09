import { apiFetch } from './apiClient';

export async function fetchTechnicalLogs({ limit = 50, offset = 0, level, category, user_id, from, to } = {}) {
  const q = new URLSearchParams();
  q.set('limit', String(limit));
  q.set('offset', String(offset));
  if (level?.trim()) q.set('level', level.trim());
  if (category?.trim()) q.set('category', category.trim());
  if (user_id?.trim()) q.set('user_id', user_id.trim());
  if (from?.trim()) q.set('from', from.trim());
  if (to?.trim()) q.set('to', to.trim());
  const qs = q.toString();
  return apiFetch(`/admin/technical-logs?${qs}`);
}

/** Resumo do topo da tela: últimas 24h por nível, erros/avisos por dia (14 dias), rotas lentas, categorias. */
export async function fetchTechnicalLogsSummary() {
  return apiFetch('/admin/technical-logs/summary');
}
