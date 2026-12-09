import { describe, expect, it } from 'vitest';
import { ADMIN_ONLY, APP_ROLES, CMS_ROLES, ROLES, isRole } from './roles';

describe('isRole', () => {
  it('aceita só papéis da lista', () => {
    expect(isRole({ role: 'admin' }, CMS_ROLES)).toBe(true);
    expect(isRole({ role: 'editor' }, CMS_ROLES)).toBe(true);
    expect(isRole({ role: 'aluno' }, CMS_ROLES)).toBe(false);
    expect(isRole({ role: 'professor' }, CMS_ROLES)).toBe(false);
  });

  it('recusa utilizador ausente ou sem papel', () => {
    expect(isRole(null, CMS_ROLES)).toBe(false);
    expect(isRole(undefined, APP_ROLES)).toBe(false);
    expect(isRole({}, APP_ROLES)).toBe(false);
    expect(isRole({ role: '' }, APP_ROLES)).toBe(false);
  });

  it('não confunde papéis parecidos', () => {
    expect(isRole({ role: 'Admin' }, ADMIN_ONLY)).toBe(false);
    expect(isRole({ role: 'superadmin' }, ADMIN_ONLY)).toBe(false);
  });

  it('só o admin é ADMIN_ONLY', () => {
    expect(ADMIN_ONLY).toEqual([ROLES.admin]);
  });
});
