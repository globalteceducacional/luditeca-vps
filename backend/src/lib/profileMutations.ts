import { Prisma, type Profile } from '@prisma/client';
import { prisma } from './prisma.js';

/**
 * Mutações do perfil do aluno feitas **no servidor**, com a linha do perfil
 * bloqueada (`SELECT … FOR UPDATE`) durante a leitura-modificação-escrita.
 *
 * Antes, o app lia o perfil, alterava o mapa `progress` inteiro e gravava-o de
 * volta; em paralelo `award-xp` gravava `progress.__xp_meta`. Quem gravasse por
 * último apagava a alteração do outro (progresso ou páginas já premiadas).
 */

export type ProfileTx = Prisma.TransactionClient;

/** Chaves internas do mapa `progress` (ex.: `__xp_meta`) — só o servidor as escreve. */
export function isInternalProgressKey(key: string): boolean {
  return key.startsWith('__');
}

export function asJsonMap(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return { ...(value as Record<string, unknown>) };
}

/** Converte para o tipo aceite pelo Prisma em colunas JSON. */
export function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value ?? null)) as Prisma.InputJsonValue;
}

/** Garante que o perfil existe (corridas na criação são ignoradas). */
async function ensureProfile(userId: string) {
  try {
    await prisma.profile.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002'
    ) {
      return; // outro pedido criou o perfil em simultâneo
    }
    throw e;
  }
}

/**
 * Executa `fn` numa transação com a linha do perfil bloqueada. Pedidos
 * concorrentes do mesmo utilizador ficam em fila em vez de se sobreporem.
 */
export async function withLockedProfile<T>(
  userId: string,
  fn: (tx: ProfileTx, row: Profile) => Promise<T>,
): Promise<T> {
  await ensureProfile(userId);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT user_id FROM profiles WHERE user_id = ${userId} FOR UPDATE`;
    const row = await tx.profile.findUniqueOrThrow({ where: { userId } });
    return fn(tx, row);
  });
}

/**
 * Compatibilidade com clientes antigos que ainda enviam `progress` inteiro no
 * `PATCH /me/profile`: aceita só as entradas de livros e preserva as chaves
 * internas do servidor.
 */
export function mergeClientProgress(
  serverProgress: unknown,
  clientProgress: unknown,
): Record<string, unknown> {
  const server = asJsonMap(serverProgress);
  const client = asJsonMap(clientProgress);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(server)) {
    if (isInternalProgressKey(key)) out[key] = value;
  }
  for (const [key, value] of Object.entries(client)) {
    if (isInternalProgressKey(key)) continue;
    out[key] = value;
  }
  return out;
}

export function setBookProgress(
  progress: unknown,
  bookId: string,
  page: number,
  step: number,
): Record<string, unknown> {
  const out = asJsonMap(progress);
  out[bookId] = { page, step };
  return out;
}

export function removeBookProgress(
  progress: unknown,
  bookId: string,
): Record<string, unknown> {
  const out = asJsonMap(progress);
  delete out[bookId];
  return out;
}

/**
 * Regista a conclusão de um livro de forma idempotente: o contador só sobe na
 * primeira vez que o livro entra no histórico.
 */
export function markBookCompleted(
  historyRaw: unknown,
  booksRead: number,
  bookId: number,
): { history: unknown[]; booksRead: number; newlyCompleted: boolean } {
  const history = Array.isArray(historyRaw) ? [...historyRaw] : [];
  const already = history.some((v) => Number(v) === bookId);
  if (already) {
    return { history, booksRead, newlyCompleted: false };
  }
  history.push(bookId);
  return { history, booksRead: booksRead + 1, newlyCompleted: true };
}

/** Inteiro não negativo ou `null` se inválido. */
export function parseNonNegativeInt(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

/** ID de livro em texto (só dígitos) ou `null`. */
export function parseBookIdParam(raw: unknown): bigint | null {
  const s = String(raw ?? '').trim();
  if (!/^\d{1,18}$/.test(s)) return null;
  try {
    return BigInt(s);
  } catch {
    return null;
  }
}
