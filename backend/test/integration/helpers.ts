import jwt from 'jsonwebtoken';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../src/app.js';
import { prisma } from '../../src/lib/prisma.js';
import { hashPassword } from '../../src/lib/password.js';
import { signAccessToken } from '../../src/lib/jwt.js';
import type { UserRole } from '../../src/lib/roles.js';

export { prisma };

export const PASSWORD = 'Senha-de-teste-123';

export async function createApp(): Promise<FastifyInstance> {
  const app = await buildApp({ logger: false });
  await app.ready();
  return app;
}

/** Esvazia todas as tabelas (exceto o histórico de migrations). */
export async function resetDb() {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

let seq = 0;
export async function createUser(role: UserRole, password = PASSWORD) {
  seq += 1;
  const email = `${role}${seq}-${Date.now()}@teste.local`;
  const user = await prisma.user.create({
    data: { email, passwordHash: await hashPassword(password), name: `Teste ${role}`, role },
  });
  await prisma.profile.create({ data: { userId: user.id, role } });
  const token = signAccessToken({ sub: user.id, email: user.email, role: user.role });
  return { user, token, email, password };
}

export function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

/** Token assinado com outro segredo — tem de ser rejeitado. */
export function forgedToken(payload: Record<string, unknown>, secret = 'segredo-errado') {
  return jwt.sign(payload, secret, { expiresIn: '1h' });
}
