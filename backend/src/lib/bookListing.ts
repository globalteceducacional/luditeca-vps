import { BookType, BookWorkflowStatus, Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

/**
 * Listagem do catálogo no CMS (`GET /books` e `GET /books/search`): filtros,
 * ordenação, contagem por status e dados extra de cada card.
 */

type Query = Record<string, string | undefined>;

const STATUS_VALUES = new Set<string>(Object.values(BookWorkflowStatus));
const TYPE_VALUES = new Set<string>(Object.values(BookType));

/** Valor de `type` para livros do editor visual (sem `book_type`). */
export const CANVAS_TYPE_FILTER = 'canvas';

export const BOOK_LIST_SORTS = ['recent', 'oldest', 'title', 'title_desc', 'status'] as const;
export type BookListSort = (typeof BOOK_LIST_SORTS)[number];

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function tokenize(raw: string): string[] {
  return raw
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function parseBigIntParam(v: unknown): bigint | null {
  const s = str(v);
  if (!/^\d+$/.test(s)) return null;
  return BigInt(s);
}

export function parseBookListSort(v: unknown): BookListSort {
  const s = str(v) as BookListSort;
  return BOOK_LIST_SORTS.includes(s) ? s : 'recent';
}

export function bookListOrderBy(sort: BookListSort): Prisma.BookOrderByWithRelationInput[] {
  switch (sort) {
    case 'oldest':
      return [{ createdAt: 'asc' }, { id: 'asc' }];
    case 'title':
      return [{ title: 'asc' }, { id: 'asc' }];
    case 'title_desc':
      return [{ title: 'desc' }, { id: 'desc' }];
    case 'status':
      // Ordem do enum: rascunho → revisão → publicado → arquivado.
      return [{ workflowStatus: 'asc' }, { createdAt: 'desc' }];
    default:
      return [{ createdAt: 'desc' }, { id: 'desc' }];
  }
}

/**
 * Filtros de texto, tipo, autor e categoria. O status fica à parte para as
 * contagens por status («chips») ignorarem o status selecionado.
 */
export function buildBookListBaseWhere(query: Query): Prisma.BookWhereInput {
  const and: Prisma.BookWhereInput[] = [];

  for (const t of tokenize(str(query.q))) {
    and.push({
      OR: [
        { searchIndex: { contains: t, mode: 'insensitive' } },
        { title: { contains: t, mode: 'insensitive' } },
      ],
    });
  }

  const character = str(query.character);
  if (character) and.push({ searchIndex: { contains: character, mode: 'insensitive' } });

  const keyword = str(query.keyword);
  if (keyword) and.push({ searchIndex: { contains: keyword, mode: 'insensitive' } });

  const collection = str(query.collection);
  if (collection) {
    and.push({
      OR: [
        { catalogCollection: { contains: collection, mode: 'insensitive' } },
        { searchIndex: { contains: collection, mode: 'insensitive' } },
      ],
    });
  }

  const level = str(query.level);
  if (level) {
    and.push({
      OR: [
        { catalogLevel: { contains: level, mode: 'insensitive' } },
        { searchIndex: { contains: level, mode: 'insensitive' } },
      ],
    });
  }

  const type = str(query.type);
  if (type === CANVAS_TYPE_FILTER) and.push({ bookType: null });
  else if (TYPE_VALUES.has(type)) and.push({ bookType: type as BookType });

  const authorId = parseBigIntParam(query.author_id);
  if (authorId != null) and.push({ authorId });

  const categoryId = parseBigIntParam(query.category_id);
  if (categoryId != null) and.push({ categoryId });

  return and.length > 0 ? { AND: and } : {};
}

export function parseBookListStatus(v: unknown): BookWorkflowStatus | null {
  const s = str(v);
  return STATUS_VALUES.has(s) ? (s as BookWorkflowStatus) : null;
}

export type StatusCounts = Record<BookWorkflowStatus, number> & { all: number };

export async function countBooksByStatus(where: Prisma.BookWhereInput): Promise<StatusCounts> {
  const groups = await prisma.book.groupBy({
    by: ['workflowStatus'],
    where,
    _count: { _all: true },
  });
  const counts = { all: 0, draft: 0, review: 0, published: 0, archived: 0 } as StatusCounts;
  for (const g of groups) {
    counts[g.workflowStatus] = g._count._all;
    counts.all += g._count._all;
  }
  return counts;
}

export type BookCardExtras = {
  page_count: number | null;
  last_edit: { at: string; by: string | null } | null;
};

/**
 * Nº de páginas (sem quizzes/metadados) e última edição registada na trilha
 * de auditoria, numa ida à base para a página inteira de resultados.
 */
export async function loadBookCardExtras(ids: bigint[]): Promise<Map<string, BookCardExtras>> {
  const out = new Map<string, BookCardExtras>();
  if (ids.length === 0) return out;

  const [pageRows, editRows] = await Promise.all([
    prisma.$queryRaw<{ id: bigint; page_count: number | null }[]>`
      SELECT b.id,
        CASE
          WHEN b.book_type = 'digital' THEN NULL
          WHEN b.book_type IS NULL THEN
            CASE WHEN jsonb_typeof(b.pages_v2 -> 'pages') = 'array'
              THEN jsonb_array_length(b.pages_v2 -> 'pages')
              WHEN jsonb_typeof(b.pages) = 'array' THEN jsonb_array_length(b.pages)
              ELSE 0 END
          ELSE (
            SELECT count(*)::int
            FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(b.pages) = 'array' THEN b.pages ELSE '[]'::jsonb END
            ) AS e
            WHERE coalesce(e ->> 'page_type', '') NOT IN ('quiz', 'interactive_meta')
          )
        END AS page_count
      FROM books b
      WHERE b.id IN (${Prisma.join(ids)})`,
    prisma.$queryRaw<{ book_id: bigint; created_at: Date; name: string | null; email: string | null }[]>`
      SELECT DISTINCT ON (l.book_id) l.book_id, l.created_at, u.name, u.email
      FROM admin_audit_logs l
      LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE l.book_id IN (${Prisma.join(ids)})
        AND l.action_code IN ('EVT:BOOK_CREATE', 'EVT:BOOK_UPDATE', 'EVT:BOOK_WORKFLOW_CHANGE', 'EVT:BOOK_IMPORT_PPTX_OK')
      ORDER BY l.book_id, l.created_at DESC`,
  ]);

  for (const id of ids) out.set(id.toString(), { page_count: null, last_edit: null });
  for (const r of pageRows) {
    const cur = out.get(r.id.toString());
    if (cur) cur.page_count = r.page_count == null ? null : Number(r.page_count);
  }
  for (const r of editRows) {
    const cur = out.get(r.book_id.toString());
    if (cur) {
      cur.last_edit = {
        at: new Date(r.created_at).toISOString(),
        by: r.name?.trim() || r.email || null,
      };
    }
  }
  return out;
}
