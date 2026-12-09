import type { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma.js';
import { jsonSafe } from '../lib/serialize.js';
import { countBooksByStatus } from '../lib/bookListing.js';
import { requireCmsEditor } from '../plugins/auth.js';

const DAY_MS = 24 * 3600 * 1000;
/** Rascunho/revisão sem edição há mais do que isto aparece como «parado». */
export const STALE_DRAFT_DAYS = 30;

type StaleRow = {
  id: bigint;
  title: string;
  workflow_status: string;
  book_type: string | null;
  last_activity: Date;
};

/**
 * Painel inicial do CMS (`/admin`): números de conteúdo para editores e,
 * para administradores, usuários novos e erros recentes da telemetria.
 */
export async function registerDashboardRoutes(app: FastifyInstance) {
  app.get('/admin/dashboard', { preHandler: requireCmsEditor }, async (request, reply) => {
    const now = Date.now();
    const staleBefore = new Date(now - STALE_DRAFT_DAYS * DAY_MS);
    const isAdmin = request.user?.role === 'admin';

    const [bookCounts, staleRows, staleTotal, activities, puzzles, coloring, libras] = await Promise.all([
      countBooksByStatus({}),
      prisma.$queryRaw<StaleRow[]>`
        SELECT b.id, b.title, b.workflow_status::text AS workflow_status, b.book_type::text AS book_type,
          coalesce(max(l.created_at), b.created_at) AS last_activity
        FROM books b
        LEFT JOIN admin_audit_logs l ON l.book_id = b.id
        WHERE b.workflow_status IN ('draft', 'review')
        GROUP BY b.id
        HAVING coalesce(max(l.created_at), b.created_at) < ${staleBefore}
        ORDER BY last_activity ASC
        LIMIT 5`,
      prisma.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM (
          SELECT b.id
          FROM books b
          LEFT JOIN admin_audit_logs l ON l.book_id = b.id
          WHERE b.workflow_status IN ('draft', 'review')
          GROUP BY b.id
          HAVING coalesce(max(l.created_at), b.created_at) < ${staleBefore}
        ) t`,
      prisma.activity.groupBy({ by: ['isPublished'], _count: { _all: true } }),
      prisma.puzzleGame.groupBy({ by: ['isPublished'], _count: { _all: true } }),
      prisma.coloringPage.groupBy({ by: ['isPublished'], _count: { _all: true } }),
      prisma.librasLesson.count(),
    ]);

    const publishedSplit = (groups: { isPublished: boolean; _count: { _all: number } }[]) => {
      let published = 0;
      let total = 0;
      for (const g of groups) {
        total += g._count._all;
        if (g.isPublished) published += g._count._all;
      }
      return { total, published };
    };

    const body: Record<string, unknown> = {
      books: bookCounts,
      stale_drafts: {
        days: STALE_DRAFT_DAYS,
        total: Number(staleTotal[0]?.n ?? 0),
        items: staleRows.map((r) => ({
          id: r.id.toString(),
          title: r.title,
          workflow_status: r.workflow_status,
          book_type: r.book_type,
          last_activity: new Date(r.last_activity).toISOString(),
        })),
      },
      content: {
        libras: { total: libras },
        activities: publishedSplit(activities),
        puzzles: publishedSplit(puzzles),
        coloring: publishedSplit(coloring),
      },
    };

    if (isAdmin) {
      const since7 = new Date(now - 7 * DAY_MS);
      const since24h = new Date(now - DAY_MS);
      const [usersByRole, newUsers7d, recentUsers, errors24h, recentErrors] = await Promise.all([
        prisma.user.groupBy({ by: ['role'], _count: { _all: true } }),
        prisma.user.count({ where: { createdAt: { gte: since7 } } }),
        prisma.user.findMany({
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, email: true, name: true, role: true, createdAt: true },
        }),
        prisma.technicalLog.count({ where: { level: 'error', createdAt: { gte: since24h } } }),
        prisma.technicalLog.findMany({
          where: { level: 'error' },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, createdAt: true, category: true, message: true, route: true, statusCode: true },
        }),
      ]);
      body.users = {
        by_role: Object.fromEntries(usersByRole.map((g) => [g.role, g._count._all])),
        total: usersByRole.reduce((acc, g) => acc + g._count._all, 0),
        new_7d: newUsers7d,
        recent: recentUsers,
      };
      body.telemetry = { errors_24h: errors24h, recent_errors: recentErrors };
    }

    return reply.send(jsonSafe(body));
  });
}
