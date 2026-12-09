import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { PASSWORD, bearer, createApp, createUser, prisma, resetDb } from './helpers.js';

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

describe('health', () => {
  it('responde 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
  });
});

describe('POST /auth/login', () => {
  it('exige email e senha', async () => {
    const res = await app.inject({ method: 'POST', url: '/auth/login', payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it('recusa senha errada com 401', async () => {
    const { email } = await createUser('aluno');
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'errada' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('recusa email inexistente com a mesma mensagem (não revela se a conta existe)', async () => {
    const { email } = await createUser('aluno');
    const wrongPass = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'errada' },
    });
    const noUser = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'ninguem@teste.local', password: 'errada' },
    });
    expect(noUser.statusCode).toBe(401);
    expect(noUser.json().error).toBe(wrongPass.json().error);
  });

  it('devolve token e não expõe o hash da senha', async () => {
    const { email } = await createUser('professor');
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: email.toUpperCase(), password: PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(typeof body.access_token).toBe('string');
    expect(body.user.role).toBe('professor');
    expect(res.body).not.toMatch(/passwordHash|password_hash|\$2[aby]\$/);
  });
});

describe('POST /auth/register', () => {
  it('fica desativado por omissão', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: 'novo@teste.local', password: PASSWORD },
    });
    expect(res.statusCode).toBe(403);
  });

  it('quando ativo, cria sempre aluno (nunca editor/admin)', async () => {
    process.env.ENABLE_PUBLIC_REGISTER = 'true';
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'novo@teste.local', password: PASSWORD, role: 'admin' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.role).toBe('aluno');
      const dup = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: 'novo@teste.local', password: PASSWORD },
      });
      expect(dup.statusCode).toBe(409);
    } finally {
      delete process.env.ENABLE_PUBLIC_REGISTER;
    }
  });
});

describe('GET /auth/me', () => {
  it('devolve o utilizador autenticado', async () => {
    const { token, email } = await createUser('editor');
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: bearer(token) });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain(email);
  });
});

describe('DELETE /me (excluir conta)', () => {
  it('exige a senha', async () => {
    const { token } = await createUser('aluno');
    const res = await app.inject({ method: 'DELETE', url: '/me', headers: bearer(token), payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it('recusa senha errada e mantém a conta', async () => {
    const { token, user } = await createUser('aluno');
    const res = await app.inject({
      method: 'DELETE',
      url: '/me',
      headers: bearer(token),
      payload: { password: 'errada' },
    });
    expect(res.statusCode).toBe(400);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
  });

  it('não deixa admin/editor apagarem a própria conta pelo app', async () => {
    const { token } = await createUser('admin');
    const res = await app.inject({
      method: 'DELETE',
      url: '/me',
      headers: bearer(token),
      payload: { password: PASSWORD },
    });
    expect(res.statusCode).toBe(403);
  });

  it('apaga a conta do aluno e o login deixa de funcionar', async () => {
    const { token, user, email } = await createUser('aluno');
    const res = await app.inject({
      method: 'DELETE',
      url: '/me',
      headers: bearer(token),
      payload: { password: PASSWORD },
    });
    expect(res.statusCode).toBe(200);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.profile.findUnique({ where: { userId: user.id } })).toBeNull();
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: PASSWORD },
    });
    expect(login.statusCode).toBe(401);
  });
});
