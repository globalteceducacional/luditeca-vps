import os from 'node:os';
import path from 'node:path';

/**
 * Variáveis de ambiente dos testes de integração. Corre antes de qualquer
 * import da app, para o Prisma e o JWT lerem os valores de teste.
 */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL não definida. Ex.: postgresql://user:pass@localhost:5432/luditeca_test',
    );
  }
  // Proteção: os testes apagam TODAS as tabelas. Nunca correr contra uma base
  // cujo nome não indique claramente que é de teste.
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!/test/i.test(dbName)) {
    throw new Error(`Recusado: a base "${dbName}" não contém "test" no nome.`);
  }
  return url;
}

process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-only-for-ci-0123456789abcdef';
process.env.CORS_ORIGIN = 'http://allowed.test';
process.env.STORAGE_DRIVER = 'local';
process.env.LOCAL_STORAGE_DIR = path.join(os.tmpdir(), 'luditeca-test-storage');
process.env.PUBLIC_MEDIA_BASE = 'http://allowed.test/media';
delete process.env.ENABLE_PUBLIC_REGISTER;
