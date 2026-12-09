import { defineConfig } from 'vitest/config';

// Testes unitários: rápidos, sem base de dados.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['dist/**', 'node_modules/**'],
  },
});
