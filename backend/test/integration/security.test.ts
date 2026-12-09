import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { bearer, createApp, createUser, forgedToken, prisma, resetDb } from './helpers.js';
import type { UserRole } from '../../src/lib/roles.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await createApp();
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});
beforeEach(async () => {
  await resetDb();
});

describe('autenticação por token', () => {
  it('sem token → 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me' });
    expect(res.statusCode).toBe(401);
  });

  it('token lixo → 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer('abc.def.ghi') });
    expect(res.statusCode).toBe(401);
  });

  it('token assinado com outro segredo → 401', async () => {
    const { user } = await createUser('admin');
    const token = forgedToken({ sub: user.id, email: user.email, role: 'admin' });
    const res = await app.inject({ method: 'GET', url: '/users', headers: bearer(token) });
    expect(res.statusCode).toBe(401);
  });

  it('token com alg "none" → 401', async () => {
    const { user } = await createUser('aluno');
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: user.id, email: user.email, role: 'admin' }),
    ).toString('base64url');
    const res = await app.inject({
      method: 'GET',
      url: '/users',
      headers: bearer(`${header}.${payload}.`),
    });
    expect(res.statusCode).toBe(401);
  });

  it('token expirado → 401', async () => {
    const { user } = await createUser('admin');
    const token = jwt.sign(
      { sub: user.id, email: user.email, role: 'admin', exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.JWT_SECRET!,
    );
    const res = await app.inject({ method: 'GET', url: '/users', headers: bearer(token) });
    expect(res.statusCode).toBe(401);
  });

  it('token com role desconhecido → 401', async () => {
    const { user } = await createUser('aluno');
    const token = jwt.sign(
      { sub: user.id, email: user.email, role: 'superadmin' },
      process.env.JWT_SECRET!,
    );
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(token) });
    expect(res.statusCode).toBe(401);
  });
});

describe('controlo de acesso por perfil (RBAC)', () => {
  const adminOnly = [
    { method: 'GET' as const, url: '/users' },
    { method: 'POST' as const, url: '/users', payload: { email: 'x@teste.local', password: 'x', role: 'admin' } },
  ];

  for (const role of ['aluno', 'professor', 'editor'] as UserRole[]) {
    for (const r of adminOnly) {
      it(`${role} não acede a ${r.method} ${r.url}`, async () => {
        const { token } = await createUser(role);
        const res = await app.inject({ ...r, headers: bearer(token) });
        expect(res.statusCode).toBe(403);
      });
    }
  }

  for (const role of ['aluno', 'professor'] as UserRole[]) {
    it(`${role} não cria livros no CMS`, async () => {
      const { token } = await createUser(role);
      const res = await app.inject({
        method: 'POST',
        url: '/books',
        headers: bearer(token),
        payload: { title: 'Invasão' },
      });
      expect(res.statusCode).toBe(403);
    });
  }

  it('admin lista utilizadores sem expor hashes de senha', async () => {
    const { token } = await createUser('admin');
    await createUser('aluno');
    const res = await app.inject({ method: 'GET', url: '/users', headers: bearer(token) });
    expect(res.statusCode).toBe(200);
    expect(res.json().length).toBeGreaterThanOrEqual(2);
    expect(res.body).not.toMatch(/passwordHash|password_hash|\$2[aby]\$/);
  });

  it('aluno não consegue promover-se a admin via perfil', async () => {
    const { token, user } = await createUser('aluno');
    await app.inject({
      method: 'PATCH',
      url: '/auth/profile',
      headers: bearer(token),
      payload: { role: 'admin', name: 'Eu' },
    });
    await app.inject({
      method: 'PATCH',
      url: '/me/profile',
      headers: bearer(token),
      payload: { role: 'admin' },
    });
    const fresh = await prisma.user.findUnique({ where: { id: user.id } });
    expect(fresh?.role).toBe('aluno');
  });
});

describe('entradas maliciosas', () => {
  it('login com payload de SQL injection → 401, nunca 500', async () => {
    await createUser('admin');
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: "' OR 1=1 --", password: "' OR '1'='1" },
    });
    expect(res.statusCode).toBe(401);
  });

  it('login com tipos inesperados → 4xx, nunca 500', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: { $ne: null }, password: ['a'] },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
  });

  for (const url of [
    '/media/../../etc/passwd',
    '/media/books/..%2f..%2f..%2fetc%2fpasswd',
    '/media/naoexiste/ficheiro.png',
    '/media/books/%2e%2e/%2e%2e/package.json',
  ]) {
    it(`/media bloqueia path traversal: ${url}`, async () => {
      const res = await app.inject({ method: 'GET', url });
      expect([400, 403, 404]).toContain(res.statusCode);
      expect(res.body).not.toMatch(/root:|"dependencies"/);
    });
  }
});

describe('CORS', () => {
  it('origem permitida recebe Access-Control-Allow-Origin', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'http://allowed.test' },
    });
    expect(res.headers['access-control-allow-origin']).toBe('http://allowed.test');
  });

  it('origem desconhecida não recebe Access-Control-Allow-Origin', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://site-malicioso.example' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('papel de administrador (PATCH /users/:id)', () => {
  it('admin não pode remover o próprio acesso de administrador', async () => {
    const admin = await createUser('admin');
    await createUser('admin'); // existe outro admin: o bloqueio é por ser o próprio
    const res = await app.inject({
      method: 'PATCH',
      url: `/users/${admin.user.id}`,
      headers: bearer(admin.token),
      payload: { role: 'editor' },
    });
    expect(res.statusCode).toBe(400);
    const after = await prisma.user.findUnique({ where: { id: admin.user.id } });
    expect(after?.role).toBe('admin');
  });

  it('admin pode rebaixar outro admin quando continua a haver um', async () => {
    const admin = await createUser('admin');
    const other = await createUser('admin');
    const res = await app.inject({
      method: 'PATCH',
      url: `/users/${other.user.id}`,
      headers: bearer(admin.token),
      payload: { role: 'editor' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().role).toBe('editor');
  });

  it('não deixa o sistema sem nenhum administrador', async () => {
    // Token de admin cujo utilizador já não é admin na base (ex.: rebaixado noutra sessão).
    const caller = await createUser('admin');
    const lastAdmin = await createUser('admin');
    await prisma.user.update({ where: { id: caller.user.id }, data: { role: 'editor' } });
    const res = await app.inject({
      method: 'PATCH',
      url: `/users/${lastAdmin.user.id}`,
      headers: bearer(caller.token),
      payload: { role: 'aluno' },
    });
    expect(res.statusCode).toBe(400);
    const after = await prisma.user.findUnique({ where: { id: lastAdmin.user.id } });
    expect(after?.role).toBe('admin');
  });

  it('utilizador inexistente → 404', async () => {
    const admin = await createUser('admin');
    const res = await app.inject({
      method: 'PATCH',
      url: '/users/00000000-0000-0000-0000-000000000000',
      headers: bearer(admin.token),
      payload: { name: 'x' },
    });
    expect(res.statusCode).toBe(404);
  });
});
