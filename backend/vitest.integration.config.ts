import { defineConfig } from 'vitest/config';

// Testes de integração/segurança: sobem a API real (fastify.inject) contra um
// Postgres de teste. Exigem TEST_DATABASE_URL (ver test/integration/env.ts).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/integration/**/*.test.ts'],
    globalSetup: ['test/integration/globalSetup.ts'],
    setupFiles: ['test/integration/env.ts'],
    // Partilham a mesma base: um ficheiro de cada vez.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
