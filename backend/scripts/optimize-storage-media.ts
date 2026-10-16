/**
 * Reduz a mídia já gravada no storage local (STORAGE_DRIVER=local).
 *
 * - PNG/JPEG/WebP estáticos grandes (capas de ~5 MB, slides PNG): redimensiona
 *   (≤ 1920 px) e recomprime no mesmo ficheiro e formato — nenhuma referência muda.
 * - GIFs animados (slides de PPTX, 10–60 MB): grava `.webp` animado ao lado e troca
 *   as referências em `books.pages`, `books.pages_v2`, `books.cover_image` e
 *   `media_files`. GIFs que nenhum livro referencia (sessões de import descartadas)
 *   são só listados.
 *
 * Por padrão é dry-run: converte em memória para medir, sem gravar nada.
 *
 * Uso:
 *   npx tsx scripts/optimize-storage-media.ts                 # dry-run, todos os buckets
 *   npx tsx scripts/optimize-storage-media.ts --bucket=covers --apply
 *   npx tsx scripts/optimize-storage-media.ts --skip-gif      # só estáticos (rápido)
 *   npx tsx scripts/optimize-storage-media.ts --apply --delete-gif   # apaga o GIF após trocar
 *   npx tsx scripts/optimize-storage-media.ts --skip-gif --thumbs     # também refaz `.thumbs`
 *
 * Em produção o Nginx guarda `/media` com `immutable`: depois de `--apply`, limpe o
 * proxy_cache para os ficheiros reescritos no lugar deixarem de ser servidos antigos.
 */
import 'dotenv/config';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import {
  companionThumbnailKey,
  generateThumbnail,
  optimizeImageForDelivery,
} from '../src/lib/imageProcessor.js';

const args = new Set(process.argv.slice(2));
const argValue = (name: string) =>
  process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

const APPLY = args.has('--apply');
const SKIP_GIF = args.has('--skip-gif');
const DELETE_GIF = args.has('--delete-gif');
const THUMBS = args.has('--thumbs');
const BUCKETS = (argValue('bucket') || 'covers,pages,categories,avatars,autores').split(',');
const MIN_BYTES = 300 * 1024;

const STORAGE_DIR = path.resolve(
  process.env.LOCAL_STORAGE_DIR || path.join(process.cwd(), 'storage'),
);

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

async function* walk(dir: string): AsyncGenerator<string> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === '.thumbs') continue;
      yield* walk(abs);
    } else if (e.isFile()) {
      yield abs;
    }
  }
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)} MB`;

async function writeAtomic(abs: string, buf: Buffer) {
  const tmp = `${abs}.tmp-${process.pid}`;
  await fs.writeFile(tmp, buf);
  await fs.rename(tmp, abs);
}

type BookRefs = { id: bigint; json: string };

async function loadBookRefs(prisma: PrismaClient): Promise<BookRefs[]> {
  const rows = await prisma.book.findMany({
    select: { id: true, pages: true, pagesV2: true, coverImage: true },
  });
  return rows.map((r) => ({
    id: r.id,
    json: JSON.stringify([r.pages, r.pagesV2, r.coverImage]),
  }));
}

/** Troca `fromKey` por `toKey` em todas as strings de um JSON (paths e URLs). */
function replaceInJson<T>(value: T, fromKey: string, toKey: string): T {
  if (value == null) return value;
  return JSON.parse(JSON.stringify(value).split(fromKey).join(toKey)) as T;
}

async function main() {
  const prisma = new PrismaClient();
  let bookRefs: BookRefs[] | null = null;
  const needsDb = !SKIP_GIF && BUCKETS.includes('pages');
  if (needsDb) {
    try {
      bookRefs = await loadBookRefs(prisma);
    } catch (e) {
      if (APPLY) throw e;
      console.warn(`[aviso] sem BD (${(e as Error).message.split('\n')[0]}); GIFs medidos sem checar referências.`);
    }
  }

  console.log(`${APPLY ? 'APLICANDO' : 'DRY-RUN'} em ${STORAGE_DIR} (buckets: ${BUCKETS.join(', ')})\n`);
  const totals = { files: 0, before: 0, after: 0, orphanGifs: 0, orphanBytes: 0 };
  const thumbTotals = { files: 0, before: 0, after: 0 };

  for (const bucket of BUCKETS) {
    for await (const abs of walk(path.join(STORAGE_DIR, bucket))) {
      const ext = path.extname(abs).toLowerCase();
      const ct = MIME[ext];
      if (!ct) continue;
      const stat = await fs.stat(abs);
      const isGif = ext === '.gif';
      const key = path.relative(path.join(STORAGE_DIR, bucket), abs).split(path.sep).join('/');

      // Miniaturas antigas eram PNG truecolor (às vezes maiores que a capa); refaz com paleta.
      if (THUMBS) {
        const thumbAbs = path.join(STORAGE_DIR, bucket, ...companionThumbnailKey(key).split('/'));
        const oldThumb = await fs.readFile(thumbAbs).catch(() => null);
        if (oldThumb) {
          const newThumb = await generateThumbnail(await fs.readFile(abs), ct);
          if (newThumb && newThumb.length < oldThumb.length) {
            thumbTotals.files += 1;
            thumbTotals.before += oldThumb.length;
            thumbTotals.after += newThumb.length;
            if (APPLY) await writeAtomic(thumbAbs, newThumb);
          }
        }
      }

      if (isGif && SKIP_GIF) continue;
      if (!isGif && stat.size < MIN_BYTES) continue;

      let referencedBy: BookRefs[] = [];
      if (isGif && bookRefs) {
        referencedBy = bookRefs.filter((b) => b.json.includes(key));
        if (referencedBy.length === 0) {
          totals.orphanGifs += 1;
          totals.orphanBytes += stat.size;
          console.log(`  [órfão] ${bucket}/${key} ${mb(stat.size)} — nenhum livro referencia`);
          continue;
        }
      }

      const input = await fs.readFile(abs);
      const t0 = Date.now();
      const out = await optimizeImageForDelivery(input, ct, { keepFormat: !isGif });
      if (!out.changed) continue;

      totals.files += 1;
      totals.before += input.length;
      totals.after += out.buffer.length;
      const newKey = isGif ? key.replace(/\.gif$/i, out.ext) : key;
      console.log(
        `  ${bucket}/${key}${newKey !== key ? ` → ${out.ext}` : ''}: ${mb(input.length)} → ${mb(out.buffer.length)} (${Date.now() - t0} ms)`,
      );
      if (!APPLY) continue;

      if (!isGif) {
        await writeAtomic(abs, out.buffer);
        await prisma.mediaFile.updateMany({
          where: { bucketName: bucket, filePath: key },
          data: { fileSize: BigInt(out.buffer.length) },
        });
        continue;
      }

      const newAbs = path.join(STORAGE_DIR, bucket, ...newKey.split('/'));
      await writeAtomic(newAbs, out.buffer);
      for (const ref of referencedBy) {
        const book = await prisma.book.findUniqueOrThrow({
          where: { id: ref.id },
          select: { pages: true, pagesV2: true, coverImage: true },
        });
        await prisma.book.update({
          where: { id: ref.id },
          data: {
            pages: replaceInJson(book.pages, key, newKey) ?? undefined,
            pagesV2: replaceInJson(book.pagesV2, key, newKey) ?? undefined,
            coverImage: book.coverImage?.split(key).join(newKey),
          },
        });
        ref.json = ref.json.split(key).join(newKey);
      }
      await prisma.mediaFile.updateMany({
        where: { bucketName: bucket, filePath: key },
        data: {
          filePath: newKey,
          fileName: path.posix.basename(newKey),
          fileType: out.contentType,
          fileSize: BigInt(out.buffer.length),
        },
      });
      if (DELETE_GIF) await fs.unlink(abs);
    }
  }

  console.log(
    `\n${totals.files} ficheiro(s): ${mb(totals.before)} → ${mb(totals.after)}` +
      (totals.before ? ` (−${(100 - (totals.after / totals.before) * 100).toFixed(1)}%)` : ''),
  );
  if (THUMBS) {
    console.log(`${thumbTotals.files} miniatura(s): ${mb(thumbTotals.before)} → ${mb(thumbTotals.after)}`);
  }
  if (totals.orphanGifs) {
    console.log(`${totals.orphanGifs} GIF(s) órfão(s) ignorado(s): ${mb(totals.orphanBytes)}`);
  }
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
