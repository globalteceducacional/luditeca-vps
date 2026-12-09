import { describe, expect, it } from 'vitest';
import { ADMIN_NAV, buildCmsSidebarGroups, buildCmsSidebarRoutes } from './argonRoutes';

const paths = (user) => buildCmsSidebarRoutes(user).map((r) => r.path);

describe('menu lateral do CMS', () => {
  it('admin vê o grupo Sistema (utilizadores, auditoria, telemetria)', () => {
    const groups = buildCmsSidebarGroups({ role: 'admin' }).map((g) => g.id);
    expect(groups).toContain('system');
    for (const item of ADMIN_NAV) expect(paths({ role: 'admin' })).toContain(item.path);
  });

  it.each(['editor', 'professor', 'aluno'])('%s não vê itens só de admin', (role) => {
    const groups = buildCmsSidebarGroups({ role }).map((g) => g.id);
    expect(groups).not.toContain('system');
    for (const item of ADMIN_NAV) expect(paths({ role })).not.toContain(item.path);
  });

  it('sem utilizador não mostra itens de admin', () => {
    for (const item of ADMIN_NAV) expect(paths(null)).not.toContain(item.path);
  });

  it('todos os itens têm caminho e nome', () => {
    for (const r of buildCmsSidebarRoutes({ role: 'admin' })) {
      expect(r.path).toMatch(/^\//);
      expect(r.name).toBeTruthy();
    }
  });
});
