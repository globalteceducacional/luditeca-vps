import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { jsonSafe } from '../lib/serialize.js';
import { writeTechnicalLog } from '../lib/technicalLog.js';
import { requireAdmin, requireAuth } from '../plugins/auth.js';

/**
 * `YYYY-MM-DD` ou ISO. Com `endOfDay`, uma data sem hora vale até 23:59:59.999 (UTC).
 */
export function parseDateParam(raw: string | undefined, endOfDay = false): Date | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(s);
  const d = new Date(dateOnly ? `${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z` : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const DAY_MS = 24 * 3600 * 1000;

export async function registerTelemetryRoutes(app: FastifyInstance) {
  app.post(
    '/telemetry/client',
    { preHandler: requireAuth },
    async (request, reply) => {
      const body = request.body as Record<string, unknown>;
      const category = String(body.category || 'general')
        .replace(/[^\w.-]/g, '_')
        .slice(0, 64);
      const message = String(body.message || 'client event').slice(0, 500);
      const meta =
        body.meta && typeof body.meta === 'object' && !Array.isArray(body.meta)
          ? (body.meta as Record<string, unknown>)
          : {};

      await writeTechnicalLog({
        level: 'warn',
        category: `client:${category}`,
        message,
        metadata: {
          ...meta,
          ...(body.bookId != null ? { bookId: body.bookId } : {}),
        },
        requestId: request.luditecaRequestId,
        route: 'client',
        method: 'POST',
        statusCode: null,
        durationMs: null,
        userId: request.user?.id ?? null,
        request,
      });

      return reply.send({ ok: true });
    },
  );

  app.get(
    '/admin/technical-logs',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const q = request.query as Record<string, string | undefined>;
      const take = Math.min(100, Math.max(1, parseInt(String(q.limit || '50'), 10) || 50));
      const skip = Math.max(0, parseInt(String(q.offset || '0'), 10) || 0);
      const where: Prisma.TechnicalLogWhereInput = {};
      if (q.level?.trim()) {
        where.level = q.level.trim();
      }
      if (q.category?.trim()) {
        where.category = { contains: q.category.trim(), mode: 'insensitive' };
      }
      if (q.user_id?.trim()) {
        where.userId = q.user_id.trim();
      }
      const from = parseDateParam(q.from);
      const to = parseDateParam(q.to, true);
      if (from || to) {
        where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
      }

      const [rows, total] = await Promise.all([
        prisma.technicalLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          take,
          skip,
        }),
        prisma.technicalLog.count({ where }),
      ]);

      return reply.send(jsonSafe({ data: rows, total, take, skip }));
    },
  );

  /** Resumo para o topo da tela de telemetria: erros, rotas lentas, categorias. */
  app.get('/admin/technical-logs/summary', { preHandler: requireAdmin }, async (_request, reply) => {
    const now = Date.now();
    const since24h = new Date(now - DAY_MS);
    const since14d = new Date(now - 14 * DAY_MS);

    const [levels24h, byDay, slowRoutes, categories] = await Promise.all([
      prisma.technicalLog.groupBy({
        by: ['level'],
        where: { createdAt: { gte: since24h } },
        _count: { _all: true },
      }),
      prisma.$queryRaw<{ day: Date; errors: bigint; warns: bigint }[]>`
        SELECT date_trunc('day', created_at) AS day,
          count(*) FILTER (WHERE level = 'error') AS errors,
          count(*) FILTER (WHERE level = 'warn') AS warns
        FROM technical_logs
        WHERE created_at >= ${since14d}
        GROUP BY 1
        ORDER BY 1`,
      prisma.$queryRaw<{ route: string; method: string | null; avg_ms: number; max_ms: number; n: bigint }[]>`
        SELECT route, method, avg(duration_ms)::float AS avg_ms, max(duration_ms) AS max_ms, count(*) AS n
        FROM technical_logs
        WHERE created_at >= ${new Date(now - 7 * DAY_MS)}
          AND duration_ms IS NOT NULL AND route IS NOT NULL AND route <> 'client'
        GROUP BY route, method
        HAVING count(*) >= 1
        ORDER BY avg(duration_ms) DESC
        LIMIT 5`,
      prisma.technicalLog.groupBy({
        by: ['category'],
        _count: { _all: true },
        orderBy: { _count: { category: 'desc' } },
        take: 50,
      }),
    ]);

    const level = (name: string) => levels24h.find((l) => l.level === name)?._count._all ?? 0;
    const dayMap = new Map(
      byDay.map((r) => [new Date(r.day).toISOString().slice(0, 10), { errors: Number(r.errors), warns: Number(r.warns) }]),
    );
    const days = [];
    for (let i = 13; i >= 0; i -= 1) {
      const key = new Date(now - i * DAY_MS).toISOString().slice(0, 10);
      days.push({ day: key, ...(dayMap.get(key) ?? { errors: 0, warns: 0 }) });
    }

    return reply.send(
      jsonSafe({
        last_24h: { error: level('error'), warn: level('warn'), info: level('info') },
        by_day: days,
        slow_routes: slowRoutes.map((r) => ({
          route: r.route,
          method: r.method,
          avg_ms: Math.round(r.avg_ms),
          max_ms: r.max_ms,
          count: Number(r.n),
        })),
        categories: categories.map((c) => ({ category: c.category, count: c._count._all })),
      }),
    );
  });
}
