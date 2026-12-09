import { execSync } from 'node:child_process';
import { testDatabaseUrl } from './env.js';

/** Aplica as migrations na base de teste uma vez por execução. */
export default function setup() {
  const url = testDatabaseUrl();
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}
