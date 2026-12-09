import { ROLES } from './roles';

/**
 * Rotas da sidebar CMS. Ícones monocromáticos; a cor fica só no item ativo (CSS).
 */
export const CMS_NAV = [
  { path: '/admin', name: 'Painel', icon: 'ni ni-chart-pie-35' },
  { path: '/books', name: 'Livros', icon: 'ni ni-book-bookmark' },
  { path: '/admin/libras', name: 'Libras', icon: 'ni ni-hat-3' },
  { path: '/admin/activities', name: 'Atividades', icon: 'ni ni-controller' },
  { path: '/admin/puzzle', name: 'Quebra-cabeça', icon: 'ni ni-app' },
  { path: '/admin/coloring', name: 'Pinturas', icon: 'ni ni-palette' },
];

/**
 * Grupos da sidebar. «Perfil» e «Sair» ficam no menu do avatar e «Ver no app»
 * é um botão no topo (ver `LuditecaAdminNavbar`).
 */
export const CMS_SIDEBAR_GROUPS = [
  {
    id: 'content',
    label: 'Conteúdo',
    items: CMS_NAV,
  },
  {
    id: 'catalog',
    label: 'Catálogo',
    items: 'CMS_METADATA_NAV',
  },
  {
    id: 'system',
    label: 'Administração',
    items: 'ADMIN_NAV',
    adminOnly: true,
  },
];

/** Metadados do catálogo — qualquer editor CMS (admin ou editor). */
export const CMS_METADATA_NAV = [
  { path: '/authors', name: 'Autores', icon: 'ni ni-single-02' },
  { path: '/categories', name: 'Categorias', icon: 'ni ni-tag' },
];

/** Apenas administrador (usuários, auditoria, telemetria). */
export const ADMIN_NAV = [
  { path: '/admin/users', name: 'Usuários', icon: 'ni ni-circle-08' },
  { path: '/admin/audit', name: 'Trilha de ações', icon: 'ni ni-archive-2' },
  { path: '/admin/telemetry', name: 'Telemetria', icon: 'ni ni-chart-bar-32' },
];

/** Link para a área infantil (preview); usado pela sidebar de alunos/professores. */
export const APP_PREVIEW_NAV = [{ path: '/app', name: 'App (preview)', icon: 'ni ni-button-play' }];

const NAV_MAP = {
  CMS_METADATA_NAV,
  ADMIN_NAV,
};

/**
 * Sidebar agrupada conforme papel do usuário.
 * @param {{ role?: string } | null} user
 * @returns {{ id: string, label: string, items: typeof CMS_NAV }[]}
 */
export function buildCmsSidebarGroups(user) {
  const isAdmin = user?.role === ROLES.admin;

  return CMS_SIDEBAR_GROUPS.filter((group) => !group.adminOnly || isAdmin).map((group) => ({
    id: group.id,
    label: group.label,
    items: typeof group.items === 'string' ? NAV_MAP[group.items] || [] : group.items,
  }));
}

/** Lista plana (retrocompatível). */
export function buildCmsSidebarRoutes(user) {
  return buildCmsSidebarGroups(user).flatMap((g) => g.items);
}
