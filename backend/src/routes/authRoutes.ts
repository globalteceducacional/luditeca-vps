import type { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signAccessToken } from '../lib/jwt.js';
import { requireAuth } from '../plugins/auth.js';
import {
  generatePasswordResetRawToken,
  hashPasswordResetToken,
  writeAuditLog,
} from '../lib/auditLog.js';
import { applyReadingXpAwards } from '../lib/xpRewards.js';
import { deleteObject } from '../lib/s3.js';
import { buildProfileStats } from '../lib/profileStats.js';
import {
  achievementsCatalogPayload,
  syncAchievementsForUser,
} from '../lib/profileAchievementSync.js';
import { BOOK_CARD_SELECT, bookCardResponse } from '../lib/bookSerialize.js';
import { hydrateBookCardUrls } from '../lib/bookMediaHydrate.js';
import { jsonSafe } from '../lib/serialize.js';
import { BookWorkflowStatus, Prisma } from '@prisma/client';
import {
  markBookCompleted,
  mergeClientProgress,
  parseBookIdParam,
  parseNonNegativeInt,
  removeBookProgress,
  setBookProgress,
  toJsonValue,
  withLockedProfile,
} from '../lib/profileMutations.js';

/** Limites anti-abuso do `award-xp` (um pedido normal envia 1 página). */
const MAX_XP_PAGES_PER_REQUEST = 50;
const MAX_XP_PAGE_INDEX = 2000;

export async function registerAuthRoutes(app: FastifyInstance) {
  const parseJsonList = (value: unknown): unknown[] => {
    if (!Array.isArray(value)) return [];
    return value;
  };

  app.post('/auth/register', async (request, reply) => {
    if (process.env.ENABLE_PUBLIC_REGISTER !== 'true') {
      return reply
        .code(403)
        .send({ error: 'Registo público desativado. Use ENABLE_PUBLIC_REGISTER=true ou crie utilizador com o script.' });
    }
    const body = request.body as { email?: string; password?: string; name?: string };
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const name = body?.name?.trim() || null;
    if (!email || !password) {
      return reply.code(400).send({ error: 'Email e senha obrigatórios.' });
    }
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      return reply.code(409).send({ error: 'Email já registado.' });
    }
    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        // Registo público é só para o app infantil. Sem isto valia o default
        // do schema (`editor`) e qualquer pessoa ganhava acesso ao CMS.
        role: 'aluno',
      },
    });
    await prisma.profile.create({ data: { userId: user.id, role: 'aluno' } });
    await writeAuditLog({
      actorUserId: user.id,
      actionCode: 'EVT:AUTH_REGISTER_OK',
      module: 'auth',
      targetType: 'USER',
      targetId: `USER:${user.id}`,
      request,
      metadata: { email: user.email },
    });
    const token = signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    return reply.send({
      access_token: token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatar_url: null,
      },
    });
  });

  app.post('/auth/login', async (request, reply) => {
    const body = request.body as { email?: string; password?: string };
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    if (!email || !password) {
      return reply.code(400).send({ error: 'Email e senha obrigatórios.' });
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      await writeAuditLog({
        actionCode: 'EVT:AUTH_LOGIN_FAIL',
        module: 'auth',
        request,
        metadata: {},
      });
      return reply.code(401).send({ error: 'Credenciais inválidas.' });
    }
    const full = await prisma.user.findUnique({
      where: { id: user.id },
      include: { profile: true },
    });
    const token = signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    await writeAuditLog({
      actorUserId: user.id,
      actionCode: 'EVT:AUTH_LOGIN_OK',
      module: 'auth',
      targetType: 'USER',
      targetId: `USER:${user.id}`,
      request,
    });
    return reply.send({
      access_token: token,
      user: {
        id: user.id,
        email: user.email,
        name: full?.name ?? user.name,
        role: user.role,
        avatar_url: full?.profile?.icone ?? null,
      },
    });
  });

  app.post('/auth/forgot-password', async (request, reply) => {
    const body = request.body as { email?: string };
    const email = String(body?.email || '').trim().toLowerCase();
    if (!email) {
      return reply.code(400).send({ error: 'Email obrigatório.' });
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      const ttlMin = Math.min(24 * 60, Math.max(5, Number(process.env.PASSWORD_RESET_TTL_MINUTES) || 60));
      const expiresAt = new Date(Date.now() + ttlMin * 60 * 1000);
      await prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      const raw = generatePasswordResetRawToken();
      const tokenHash = hashPasswordResetToken(raw);
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      });
      const base = (process.env.PASSWORD_RESET_PUBLIC_BASE_URL || '').replace(/\/+$/, '');
      const resetLink = base ? `${base}?token=${raw}` : null;
      if (resetLink) {
        request.log.info({ resetLink }, 'password_reset_link');
      } else {
        request.log.warn(
          'PASSWORD_RESET_PUBLIC_BASE_URL não definido; defina para obter o link completo nos logs de servidor.',
        );
        request.log.info({ tokenPrefix: raw.slice(0, 8) }, 'password_reset_created');
      }
      await writeAuditLog({
        actorUserId: user.id,
        actionCode: 'EVT:AUTH_PASSWORD_RESET_REQUEST',
        module: 'auth',
        targetType: 'USER',
        targetId: `USER:${user.id}`,
        request,
        metadata: { hasPublicBaseUrl: Boolean(base) },
      });
      if (process.env.PASSWORD_RESET_DEV_RETURN_TOKEN === 'true') {
        return reply.send({ ok: true, dev_reset_token: raw, dev_reset_link: resetLink });
      }
    }
    return reply.send({ ok: true });
  });

  app.post('/auth/reset-password', async (request, reply) => {
    const body = request.body as { token?: string; password?: string };
    const rawToken = String(body?.token || '').trim();
    const newPassword = String(body?.password || '');
    if (!rawToken || newPassword.length < 6) {
      await writeAuditLog({
        actionCode: 'EVT:AUTH_PASSWORD_RESET_FAIL',
        module: 'auth',
        request,
        metadata: { reason: 'validation' },
      });
      return reply.code(400).send({ error: 'Token e nova senha (mín. 6 caracteres) são obrigatórios.' });
    }
    const tokenHash = hashPasswordResetToken(rawToken);
    const row = await prisma.passwordResetToken.findFirst({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!row) {
      await writeAuditLog({
        actionCode: 'EVT:AUTH_PASSWORD_RESET_FAIL',
        module: 'auth',
        request,
        metadata: { reason: 'invalid_or_expired_token' },
      });
      return reply.code(400).send({ error: 'Token inválido ou expirado.' });
    }
    await prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash: await hashPassword(newPassword) },
    });
    await prisma.passwordResetToken.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    });
    await writeAuditLog({
      actorUserId: row.userId,
      actionCode: 'EVT:AUTH_PASSWORD_RESET_OK',
      module: 'auth',
      targetType: 'USER',
      targetId: `USER:${row.userId}`,
      request,
    });
    return reply.send({ ok: true });
  });

  app.get('/auth/me', { preHandler: requireAuth }, async (request, reply) => {
    const row = await prisma.user.findUnique({
      where: { id: request.user!.id },
      include: { profile: true },
    });
    if (!row) return reply.code(404).send({ error: 'Utilizador não encontrado.' });
    return reply.send({
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        createdAt: row.createdAt,
        avatar_url: row.profile?.icone ?? null,
      },
    });
  });

  app.patch('/auth/profile', { preHandler: requireAuth }, async (request, reply) => {
    const body = request.body as { name?: string; avatar_url?: string | null };
    const id = request.user!.id;
    if (body.name !== undefined) {
      await prisma.user.update({
        where: { id },
        data: { name: body.name?.trim() || null },
      });
    }
    if (body.avatar_url !== undefined) {
      await prisma.profile.upsert({
        where: { userId: id },
        create: { userId: id, icone: body.avatar_url },
        update: { icone: body.avatar_url },
      });
    }
    return reply.send({ ok: true });
  });

  app.post('/auth/change-password', { preHandler: requireAuth }, async (request, reply) => {
    const body = request.body as { currentPassword?: string; newPassword?: string };
    const current = String(body?.currentPassword || '');
    const next = String(body?.newPassword || '');
    if (!current || !next) {
      return reply.code(400).send({ error: 'Senha atual e nova senha são obrigatórias.' });
    }
    if (next.length < 6) {
      return reply.code(400).send({ error: 'A nova senha deve ter pelo menos 6 caracteres.' });
    }
    const user = await prisma.user.findUnique({ where: { id: request.user!.id } });
    if (!user || !(await verifyPassword(current, user.passwordHash))) {
      return reply.code(400).send({ error: 'Senha atual incorreta.' });
    }
    await prisma.user.update({
      where: { id: request.user!.id },
      data: { passwordHash: await hashPassword(next) },
    });
    await writeAuditLog({
      actorUserId: request.user!.id,
      actionCode: 'EVT:AUTH_PASSWORD_CHANGE',
      module: 'auth',
      targetType: 'USER',
      targetId: `USER:${request.user!.id}`,
      request,
    });
    return reply.send({ ok: true });
  });

  /**
   * Exclusão definitiva da própria conta (app). Exige a senha atual.
   * Contas do CMS (admin/editor) não podem ser excluídas por aqui: os media
   * dos livros estão ligados ao utilizador e seriam apagados em cascata.
   */
  app.delete('/me', { preHandler: requireAuth }, async (request, reply) => {
    const body = (request.body ?? {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      return reply.code(400).send({ error: 'Informe a senha para excluir a conta.' });
    }
    const uid = request.user!.id;
    const user = await prisma.user.findUnique({ where: { id: uid } });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return reply.code(400).send({ error: 'Senha incorreta.' });
    }
    if (user.role === 'admin' || user.role === 'editor') {
      return reply
        .code(403)
        .send({ error: 'Contas da equipa editorial devem ser removidas por um administrador.' });
    }

    const avatarFiles = await prisma.mediaFile.findMany({
      where: { userId: uid, bucketName: 'avatars' },
      select: { bucketName: true, filePath: true },
    });

    // Perfil, tokens e metadados de media caem por `onDelete: Cascade`.
    await prisma.user.delete({ where: { id: uid } });

    for (const f of avatarFiles) {
      try {
        await deleteObject(f.bucketName, f.filePath);
      } catch (err) {
        request.log.warn({ err, key: f.filePath }, 'falha ao apagar avatar da conta excluída');
      }
    }

    await writeAuditLog({
      actorUserId: null,
      actionCode: 'EVT:AUTH_ACCOUNT_DELETE',
      module: 'auth',
      targetType: 'USER',
      targetId: `USER:${uid}`,
      request,
    });
    return reply.send({ ok: true });
  });

  app.get('/me/profile', { preHandler: requireAuth }, async (request, reply) => {
    // Sincroniza conquistas antes de ler: assim o XP devolvido já inclui as
    // recompensas pendentes e coincide com `/me/profile/achievements`.
    try {
      await syncAchievementsForUser(request.user!.id);
    } catch (err) {
      request.log.warn({ err }, 'sync de conquistas falhou em GET /me/profile');
    }
    const row = await prisma.user.findUnique({
      where: { id: request.user!.id },
      include: { profile: true },
    });
    if (!row) return reply.code(404).send({ error: 'Utilizador não encontrado.' });

    return reply.send({
      user: {
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.role,
        createdAt: row.createdAt,
      },
      profile: {
        role: row.profile?.role ?? 'aluno',
        books_read: Number(row.profile?.booksRead ?? 0),
        permissions: row.profile?.permissions ?? {},
        functions: row.profile?.functions ?? null,
        progress: row.profile?.progress ?? {},
        favorites: row.profile?.favorites ?? [],
        name: row.profile?.name ?? row.name ?? '',
        icone: row.profile?.icone ?? null,
        books_read_history: row.profile?.booksReadHistory ?? [],
        age: row.profile?.age ?? null,
        avatar_id: row.profile?.avatarId ?? null,
        xp_total: row.profile?.xpTotal ?? 0,
        xp_balance: row.profile?.xpBalance ?? 0,
        badges: row.profile?.badges ?? [],
        stats: buildProfileStats({
          progress: row.profile?.progress,
          booksRead: row.profile?.booksRead,
          favorites: row.profile?.favorites,
          xpTotal: row.profile?.xpTotal ?? 0,
        }),
      },
    });
  });

  app.get('/me/profile/achievements', { preHandler: requireAuth }, async (request, reply) => {
    const id = request.user!.id;
    const synced = await syncAchievementsForUser(id);
    const row = await prisma.profile.findUnique({ where: { userId: id } });

    return reply.send({
      stats: synced.stats,
      badges: synced.badges,
      xp_total: synced.xpTotal,
      xp_balance: synced.xpBalance,
      achievements: achievementsCatalogPayload(row?.badges ?? synced.badges, synced.stats),
      newly_unlocked: synced.unlocked,
    });
  });

  /**
   * Dados editáveis pelo próprio utilizador. XP, conquistas, contadores de
   * leitura e permissões são calculados só no servidor e são ignorados aqui.
   * `progress` inteiro continua aceite por compatibilidade, mas as chaves
   * internas (`__xp_meta`) são preservadas — prefira `PUT /me/progress/:bookId`.
   */
  app.patch('/me/profile', { preHandler: requireAuth }, async (request, reply) => {
    const body = (request.body ?? {}) as {
      name?: string | null;
      icone?: string | null;
      age?: unknown;
      avatar_id?: string | null;
      progress?: unknown;
      favorites?: unknown;
    };
    const id = request.user!.id;

    if (body.name !== undefined) {
      await prisma.user.update({
        where: { id },
        data: { name: body.name?.trim() || null },
      });
    }

    const profileData: Prisma.ProfileUpdateInput = {};
    if (body.name !== undefined) profileData.name = body.name?.trim() || null;
    if (body.icone !== undefined) {
      const icone = typeof body.icone === 'string' ? body.icone.trim() : '';
      profileData.icone = icone.length > 0 ? icone.slice(0, 2048) : null;
    }
    if (body.favorites !== undefined) {
      profileData.favorites = toJsonValue(
        parseJsonList(body.favorites)
          .map((v) => Number(v))
          .filter((v) => Number.isInteger(v) && v > 0),
      );
    }
    if (body.age !== undefined) {
      const age = Number(body.age);
      profileData.age =
        Number.isFinite(age) && age >= 1 && age <= 99 ? Math.floor(age) : null;
    }
    if (body.avatar_id !== undefined) {
      const aid = body.avatar_id?.trim();
      profileData.avatarId = aid && aid.length > 0 ? aid : null;
    }

    if (Object.keys(profileData).length > 0 || body.progress !== undefined) {
      await withLockedProfile(id, async (tx, row) => {
        if (body.progress !== undefined) {
          profileData.progress = toJsonValue(
            mergeClientProgress(row.progress, body.progress),
          );
        }
        await tx.profile.update({ where: { userId: id }, data: profileData });
      });
    }

    const synced = await syncAchievementsForUser(id);

    return reply.send({
      ok: true,
      xp_total: synced.xpTotal,
      xp_balance: synced.xpBalance,
      badges: synced.badges,
      achievements_unlocked: synced.unlocked,
      xp_from_achievements: synced.xpFromAchievements,
    });
  });

  /** Guarda a posição de leitura de um livro (merge atómico no servidor). */
  app.put<{ Params: { bookId: string } }>(
    '/me/progress/:bookId',
    { preHandler: requireAuth },
    async (request, reply) => {
      const bookId = parseBookIdParam(request.params.bookId);
      if (bookId == null) return reply.code(400).send({ error: 'ID de livro inválido.' });
      const body = (request.body ?? {}) as { page?: unknown; step?: unknown };
      const page = parseNonNegativeInt(body.page ?? 0);
      const step = parseNonNegativeInt(body.step ?? 0);
      if (page == null || step == null) {
        return reply.code(400).send({ error: 'page e step devem ser inteiros >= 0.' });
      }
      const id = request.user!.id;
      await withLockedProfile(id, (tx, row) =>
        tx.profile.update({
          where: { userId: id },
          data: {
            progress: toJsonValue(
              setBookProgress(row.progress, bookId.toString(), page, step),
            ),
          },
        }),
      );
      return reply.send({ ok: true, book_id: Number(bookId), page, step });
    },
  );

  /** Remove a posição de leitura de um livro. */
  app.delete<{ Params: { bookId: string } }>(
    '/me/progress/:bookId',
    { preHandler: requireAuth },
    async (request, reply) => {
      const bookId = parseBookIdParam(request.params.bookId);
      if (bookId == null) return reply.code(400).send({ error: 'ID de livro inválido.' });
      const id = request.user!.id;
      await withLockedProfile(id, (tx, row) =>
        tx.profile.update({
          where: { userId: id },
          data: {
            progress: toJsonValue(removeBookProgress(row.progress, bookId.toString())),
          },
        }),
      );
      return reply.send({ ok: true });
    },
  );

  /**
   * Regista a conclusão de um livro publicado. Idempotente: concluir o mesmo
   * livro outra vez não volta a somar em `books_read`.
   */
  app.post<{ Params: { bookId: string } }>(
    '/me/books/:bookId/complete',
    { preHandler: requireAuth },
    async (request, reply) => {
      const bookId = parseBookIdParam(request.params.bookId);
      if (bookId == null) return reply.code(400).send({ error: 'ID de livro inválido.' });
      const book = await prisma.book.findFirst({
        where: { id: bookId, workflowStatus: BookWorkflowStatus.published },
        select: { id: true },
      });
      if (!book) return reply.code(404).send({ error: 'Livro não encontrado.' });

      const id = request.user!.id;
      const result = await withLockedProfile(id, async (tx, row) => {
        const done = markBookCompleted(
          row.booksReadHistory,
          Number(row.booksRead ?? 0),
          Number(bookId),
        );
        if (done.newlyCompleted) {
          await tx.profile.update({
            where: { userId: id },
            data: {
              booksRead: BigInt(done.booksRead),
              booksReadHistory: toJsonValue(done.history),
            },
          });
        }
        return done;
      });

      const synced = await syncAchievementsForUser(id);
      return reply.send({
        ok: true,
        newly_completed: result.newlyCompleted,
        books_read: result.booksRead,
        xp_total: synced.xpTotal,
        xp_balance: synced.xpBalance,
        badges: synced.badges,
        achievements_unlocked: synced.unlocked,
        xp_from_achievements: synced.xpFromAchievements,
      });
    },
  );

  app.post('/me/profile/award-xp', { preHandler: requireAuth }, async (request, reply) => {
    const body = (request.body ?? {}) as {
      pages?: { book_id?: string; page_index?: unknown }[];
      reading_seconds?: unknown;
    };
    const id = request.user!.id;

    const rawPages = Array.isArray(body.pages) ? body.pages.slice(0, MAX_XP_PAGES_PER_REQUEST) : [];
    const candidatePages = rawPages
      .map((p) => ({
        book_id: String(p?.book_id ?? '').trim(),
        page_index: Number(p?.page_index),
      }))
      .filter(
        (p) =>
          parseBookIdParam(p.book_id) != null &&
          Number.isInteger(p.page_index) &&
          p.page_index >= 0 &&
          p.page_index < MAX_XP_PAGE_INDEX,
      );

    // Só livros publicados dão XP (antes qualquer ID inventado era aceite).
    const candidateIds = [...new Set(candidatePages.map((p) => p.book_id))];
    const publishedIds = new Set(
      candidateIds.length === 0
        ? []
        : (
            await prisma.book.findMany({
              where: {
                id: { in: candidateIds.map((b) => BigInt(b)) },
                workflowStatus: BookWorkflowStatus.published,
              },
              select: { id: true },
            })
          ).map((b) => b.id.toString()),
    );
    const pageInputs = candidatePages.filter((p) => publishedIds.has(p.book_id));

    const readingSeconds = Number(body.reading_seconds ?? 0);

    if (pageInputs.length === 0 && !(Number.isFinite(readingSeconds) && readingSeconds > 0)) {
      return reply.code(400).send({
        error: 'Envie páginas lidas e/ou reading_seconds para atribuir XP.',
      });
    }

    const awarded = await withLockedProfile(id, async (tx, row) => {
      const result = applyReadingXpAwards(
        row.xpTotal ?? 0,
        row.xpBalance ?? 0,
        row.progress,
        {
          pages: pageInputs,
          reading_seconds: Number.isFinite(readingSeconds) ? readingSeconds : 0,
        },
      );
      await tx.profile.update({
        where: { userId: id },
        data: {
          xpTotal: result.xpTotal,
          xpBalance: result.xpBalance,
          progress: toJsonValue(result.progress),
        },
      });
      return result;
    });

    const synced = await syncAchievementsForUser(id);

    return reply.send({
      ok: true,
      xp_granted: awarded.xpGranted,
      xp_total: synced.xpTotal,
      xp_balance: synced.xpBalance,
      badges: synced.badges,
      achievements_unlocked: synced.unlocked,
      xp_from_achievements: synced.xpFromAchievements,
      stats: synced.stats,
    });
  });

  app.get('/me/favorites/books', { preHandler: requireAuth }, async (request, reply) => {
    const row = await prisma.profile.findUnique({
      where: { userId: request.user!.id },
      select: { favorites: true },
    });
    const ids = parseJsonList(row?.favorites).map((v) => Number(v)).filter((v) => Number.isFinite(v));
    if (ids.length === 0) return reply.send([]);

    // Projeção de cartão: antes devolvia `pages` inteiro (MBs por livro) só para a lista.
    const books = await prisma.book.findMany({
      where: {
        id: { in: ids.map((id) => BigInt(id)) },
        workflowStatus: BookWorkflowStatus.published,
      },
      select: BOOK_CARD_SELECT,
    });
    const mediaUrlCache = new Map<string, string>();
    const data = await Promise.all(
      books.map(async (b) => {
        const card = bookCardResponse(b) as Record<string, unknown>;
        await hydrateBookCardUrls(card, mediaUrlCache);
        // Chaves snake_case que o app já lia nesta rota.
        return {
          ...card,
          id: Number(b.id),
          created_at: b.createdAt,
          author_id: b.authorId != null ? Number(b.authorId) : null,
          category_id: b.categoryId != null ? Number(b.categoryId) : null,
        };
      }),
    );
    return reply.send(jsonSafe(data));
  });
}
