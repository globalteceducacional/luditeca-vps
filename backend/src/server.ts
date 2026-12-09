import 'dotenv/config';
import { buildApp } from './app.js';

/** Omissão 3020 = alinhado com `.env.example` e `frontend/.env.local.example`. Docker define `PORT` explicitamente. */
const port = Number(process.env.PORT) || 3020;
const host = process.env.HOST || '0.0.0.0';

async function main() {
  const app = await buildApp();
  await app.listen({ port, host });
  app.log.info(`API http://${host}:${port}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
