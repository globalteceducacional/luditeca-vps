import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { bearer, createApp, createUser, prisma, resetDb } from './helpers.js';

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

async function seedCatalog() {
  const ana = await prisma.author.create({ data: { name: 'Ana' } });
  const bia = await prisma.author.create({ data: { name: 'Bia' } });
  await prisma.book.createMany({
    data: [
      { title: 'Abacate', workflowStatus: 'draft', authorId: ana.id, bookType: 'animated', pages: [{ page_type: 'reading' }, { page_type: 'quiz' }] },
      { title: 'Banana', workflowStatus: 'published', authorId: ana.id, bookType: 'animated' },
      { title: 'Caju', workflowStatus: 'published', authorId: bia.id, bookType: 'digital' },
      { title: 'Damasco', workflowStatus: 'archived' },
    ],
  });
  return { ana, bia };
}

describe('GET /books/search (lista do CMS)', () => {
  it('filtra por status, devolve contagens por status e o total', async () => {
    const { token } = await createUser('editor');
    await seedCatalog();
    const res = await app.inject({ method: 'GET', url: '/books/search?status=published&limit=10', headers: bearer(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBe(2);
    expect(body.data.map((b: { title: string }) => b.title).sort()).toEqual(['Banana', 'Caju']);
    // As contagens dos chips ignoram o filtro de status.
    expect(body.status_counts).toMatchObject({ all: 4, draft: 1, review: 0, published: 2, archived: 1 });
  });

  it('ordena por título, filtra por autor e conta páginas sem quiz', async () => {
    const { token } = await createUser('editor');
    const { ana } = await seedCatalog();
    const res = await app.inject({
      method: 'GET',
      url: `/books/search?author_id=${ana.id}&sort=title_desc`,
      headers: bearer(token),
    });
    const body = res.json();
    expect(body.data.map((b: { title: string }) => b.title)).toEqual(['Banana', 'Abacate']);
    const abacate = body.data.find((b: { title: string }) => b.title === 'Abacate');
    expect(abacate.page_count).toBe(1);
  });

  it('não é acessível a alunos', async () => {
    const { token } = await createUser('aluno');
    const res = await app.inject({ method: 'GET', url: '/books/search', headers: bearer(token) });
    expect([401, 403]).toContain(res.statusCode);
  });
});

describe('GET /authors', () => {
  it('devolve book_count de cada autor', async () => {
    const { token } = await createUser('editor');
    await seedCatalog();
    const res = await app.inject({ method: 'GET', url: '/authors', headers: bearer(token) });
    expect(res.statusCode).toBe(200);
    const counts = Object.fromEntries(res.json().map((a: { name: string; book_count: number }) => [a.name, a.book_count]));
    expect(counts).toEqual({ Ana: 2, Bia: 1 });
  });
});

describe('GET /admin/dashboard', () => {
  it('editor vê livros e conteúdo, mas não usuários nem telemetria', async () => {
    const { token } = await createUser('editor');
    await seedCatalog();
    const res = await app.inject({ method: 'GET', url: '/admin/dashboard', headers: bearer(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.books).toMatchObject({ all: 4, published: 2 });
    expect(body.users).toBeUndefined();
    expect(body.telemetry).toBeUndefined();
  });

  it('admin vê também usuários e erros das últimas 24h', async () => {
    const { token } = await createUser('admin');
    await createUser('aluno');
    await prisma.technicalLog.create({ data: { level: 'error', category: 'http', message: 'falhou' } });
    const res = await app.inject({ method: 'GET', url: '/admin/dashboard', headers: bearer(token) });
    const body = res.json();
    expect(body.users.total).toBe(2);
    expect(body.telemetry.errors_24h).toBe(1);
  });

  it('recusa professor', async () => {
    const { token } = await createUser('professor');
    const res = await app.inject({ method: 'GET', url: '/admin/dashboard', headers: bearer(token) });
    expect(res.statusCode).toBe(403);
  });
});

describe('GET /admin/technical-logs/summary', () => {
  it('resume por nível, dia, rota lenta e categoria', async () => {
    const { token } = await createUser('admin');
    await prisma.technicalLog.createMany({
      data: [
        { level: 'error', category: 'http', message: 'a', route: '/books', method: 'GET', durationMs: 900 },
        { level: 'warn', category: 'http', message: 'b', route: '/books', method: 'GET', durationMs: 100 },
        { level: 'info', category: 'client:video', message: 'c' },
        { level: 'error', category: 'http', message: 'antigo', createdAt: new Date(Date.now() - 3 * 86400000) },
      ],
    });
    const res = await app.inject({ method: 'GET', url: '/admin/technical-logs/summary', headers: bearer(token) });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.last_24h).toEqual({ error: 1, warn: 1, info: 1 });
    expect(body.by_day).toHaveLength(14);
    expect(body.by_day.reduce((n: number, d: { errors: number }) => n + d.errors, 0)).toBe(2);
    expect(body.slow_routes[0]).toMatchObject({ route: '/books', avg_ms: 500 });
    expect(body.categories[0]).toMatchObject({ category: 'http', count: 3 });
  });

  it('filtro de data na lista de logs', async () => {
    const { token } = await createUser('admin');
    await prisma.technicalLog.createMany({
      data: [
        { level: 'error', category: 'http', message: 'hoje' },
        { level: 'error', category: 'http', message: 'antigo', createdAt: new Date('2020-01-01T12:00:00Z') },
      ],
    });
    const res = await app.inject({
      method: 'GET',
      url: '/admin/technical-logs?from=2020-01-01&to=2020-01-01',
      headers: bearer(token),
    });
    expect(res.json().data.map((r: { message: string }) => r.message)).toEqual(['antigo']);
  });

  it('é só para admin', async () => {
    const { token } = await createUser('editor');
    const res = await app.inject({ method: 'GET', url: '/admin/technical-logs/summary', headers: bearer(token) });
    expect(res.statusCode).toBe(403);
  });
});
