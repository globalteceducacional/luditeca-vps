import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import { toast } from 'react-hot-toast';
import { Badge, Card, CardBody, Col, Container, Input, Row, Table } from 'reactstrap';
import { BookCatalogGridSkeleton } from '../../components/argon/LuditecaSkeleton';
import { LuditecaAlert, LuditecaButton, LuditecaInput } from '../../components/argon/luditeca';
import { useAuth } from '../../contexts/auth';
import { deleteBook, updateBook, searchBooks } from '../../lib/books';
import BookCoverThumb from '../../components/books/BookCoverThumb';
import BookActionsMenu from '../../components/books/BookActionsMenu';
import Layout from '../../components/Layout';
import ArgonBreadcrumbs from '../../components/argon/ArgonBreadcrumbs';
import ArgonPageHeader from '../../components/argon/ArgonPageHeader';
import { buildCmsBreadcrumbs } from '../../lib/cmsBreadcrumbs';
import ArgonEmptyState from '../../components/argon/ArgonEmptyState';
import useConfirmDialog from '../../components/argon/useConfirmDialog';
import {
  describeWorkflowChange,
  WORKFLOW_LABEL,
  WORKFLOW_OPTIONS,
  workflowBadgeColor,
} from '../../components/argon/WorkflowStatusSelect';
import { CMS_BOOK_CARD_CLASS } from '../../lib/cmsUiClasses';
import { CMS_ROLES, isRole } from '../../lib/roles';
import { BOOK_TYPE_LABELS, bookTypeBadgeColor, getBookEditHref, getBookTypeLabel } from '../../lib/bookTypes';
import { describeLastEdit } from '../../lib/relativeTime';
import useMediaQuery, { MOBILE_QUERY } from '../../hooks/useMediaQuery';

const PAGE_SIZE = 24;
const VIEW_STORAGE_KEY = 'luditeca.books.view';

const SORT_OPTIONS = [
  { value: 'recent', label: 'Mais recentes' },
  { value: 'oldest', label: 'Mais antigos' },
  { value: 'title', label: 'Título (A–Z)' },
  { value: 'title_desc', label: 'Título (Z–A)' },
  { value: 'status', label: 'Status' },
];

const TYPE_OPTIONS = [
  { value: '', label: 'Todos os tipos' },
  ...Object.entries(BOOK_TYPE_LABELS).map(([value, label]) => ({ value, label })),
  { value: 'canvas', label: 'Editor visual' },
];

const EMPTY_COUNTS = { all: 0, draft: 0, review: 0, published: 0, archived: 0 };

function pageCountLabel(n) {
  if (n == null) return null;
  return n === 1 ? '1 página' : `${n} páginas`;
}

function firstQueryValue(v) {
  return Array.isArray(v) ? v[0] : v || '';
}

export default function Books() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sort, setSort] = useState('recent');
  const [advCharacter, setAdvCharacter] = useState('');
  const [advCollection, setAdvCollection] = useState('');
  const [advKeyword, setAdvKeyword] = useState('');
  const [advLevel, setAdvLevel] = useState('');
  const [authorFilter, setAuthorFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [view, setView] = useState('grid');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusCounts, setStatusCounts] = useState(EMPTY_COUNTS);
  const latestRequestRef = useRef(0);
  const { confirm, confirmDialog } = useConfirmDialog();
  const isMobile = useMediaQuery(MOBILE_QUERY);

  const advancedCount = [advCharacter, advCollection, advKeyword, advLevel].filter((v) => v.trim()).length;
  const hasActiveSearch =
    Boolean(searchTerm.trim()) ||
    Boolean(statusFilter) ||
    Boolean(typeFilter) ||
    Boolean(authorFilter) ||
    Boolean(categoryFilter) ||
    advancedCount > 0;

  const clearSearchFilters = useCallback(() => {
    setSearchTerm('');
    setStatusFilter('');
    setTypeFilter('');
    setAdvCharacter('');
    setAdvCollection('');
    setAdvKeyword('');
    setAdvLevel('');
    setAuthorFilter('');
    setCategoryFilter('');
    if (router.query.author_id || router.query.category_id) {
      void router.replace('/books', undefined, { shallow: true });
    }
  }, [router]);

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
    if (!authLoading && user && !isRole(user, CMS_ROLES)) router.replace('/app');
  }, [authLoading, user, router]);

  // Filtros vindos de links (ex.: «ver livros deste autor» em /authors).
  useEffect(() => {
    if (!router.isReady) return;
    setAuthorFilter(firstQueryValue(router.query.author_id));
    setCategoryFilter(firstQueryValue(router.query.category_id));
    const st = firstQueryValue(router.query.status);
    if (st) setStatusFilter(st);
  }, [router.isReady, router.query.author_id, router.query.category_id, router.query.status]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
      if (saved === 'grid' || saved === 'table') setView(saved);
    } catch {
      /* localStorage indisponível */
    }
  }, []);

  const changeView = (next) => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  };

  const loadBooksList = useCallback(async () => {
    if (!user) return;
    const requestId = Date.now() + Math.random();
    latestRequestRef.current = requestId;
    try {
      setLoading(true);
      setError(null);
      const { data, total: srvTotal, statusCounts: counts, error: err } = await searchBooks({
        q: searchTerm.trim(),
        status: statusFilter,
        type: typeFilter,
        sort,
        author_id: authorFilter,
        category_id: categoryFilter,
        character: advCharacter.trim(),
        collection: advCollection.trim(),
        keyword: advKeyword.trim(),
        level: advLevel.trim(),
        limit: PAGE_SIZE,
        offset: Math.max(0, (page - 1) * PAGE_SIZE),
      });
      if (err) throw err;
      if (latestRequestRef.current !== requestId) return;
      setBooks(data || []);
      setTotal(typeof srvTotal === 'number' ? srvTotal : (data || []).length);
      setStatusCounts(counts || EMPTY_COUNTS);
    } catch (err) {
      if (latestRequestRef.current !== requestId) return;
      console.error(err);
      setError('Falha ao carregar os livros. Por favor, tente novamente.');
    } finally {
      if (latestRequestRef.current === requestId) setLoading(false);
    }
  }, [
    user,
    searchTerm,
    statusFilter,
    typeFilter,
    sort,
    authorFilter,
    categoryFilter,
    advCharacter,
    advCollection,
    advKeyword,
    advLevel,
    page,
  ]);

  useEffect(() => {
    if (!user) return undefined;
    const t = window.setTimeout(() => void loadBooksList(), 300);
    return () => window.clearTimeout(t);
  }, [user, loadBooksList]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, typeFilter, sort, authorFilter, categoryFilter, advCharacter, advCollection, advKeyword, advLevel]);

  const saveStatus = async (book, next) => {
    setBusyId(book.id);
    try {
      const { error: err } = await updateBook(book.id, { workflow_status: next });
      if (err) throw err;
      await loadBooksList();
      return true;
    } catch (err) {
      toast.error(typeof err?.message === 'string' ? err.message : 'Não foi possível mudar o status.');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (book, next) => {
    const previous = book.workflow_status;
    if (next === previous) return;
    if (!(await confirm(describeWorkflowChange(previous, next, book.title)))) return;
    if (!(await saveStatus(book, next))) return;
    toast(
      (t) => (
        <span className="d-flex align-items-center">
          <span>
            «{book.title}» agora está em <strong>{WORKFLOW_LABEL[next]}</strong>.
          </span>
          <button
            type="button"
            className="btn btn-link btn-sm ml-2 p-0"
            onClick={() => {
              toast.dismiss(t.id);
              void saveStatus({ ...book, workflow_status: next }, previous).then(
                (ok) => ok && toast.success(`Status voltou para «${WORKFLOW_LABEL[previous]}».`),
              );
            }}
          >
            Desfazer
          </button>
        </span>
      ),
      { duration: 6000 },
    );
  };

  const handleDeleteBook = async (book) => {
    const ok = await confirm({
      title: 'Excluir livro?',
      message: `«${book.title || 'Sem título'}» e todo o seu conteúdo serão apagados. Esta ação não pode ser desfeita. Para apenas tirar o livro da app, use «Arquivar».`,
      confirmLabel: 'Excluir definitivamente',
      danger: true,
    });
    if (!ok) return;
    setBusyId(book.id);
    try {
      const { error: err } = await deleteBook(book.id);
      if (err) throw err;
      toast.success('Livro excluído.');
      await loadBooksList();
    } catch (err) {
      toast.error(
        typeof err?.message === 'string' && err.message.trim() !== '' ? err.message : 'Falha ao excluir o livro.',
      );
    } finally {
      setBusyId(null);
    }
  };

  if (authLoading || (!user && loading)) return null;

  // No celular a tabela não cabe: sempre cartões.
  const effectiveView = isMobile ? 'grid' : view;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstShown = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(total, (page - 1) * PAGE_SIZE + books.length);
  const chips = [{ value: '', label: 'Todos', count: statusCounts.all }].concat(
    WORKFLOW_OPTIONS.map((o) => ({ value: o.value, label: o.label, count: statusCounts[o.value] ?? 0 })),
  );

  const actionsFor = (book) => (
    <BookActionsMenu
      book={book}
      disabled={busyId === book.id}
      onEdit={() => router.push(getBookEditHref(book))}
      onStatus={(next) => void handleStatusChange(book, next)}
      onDelete={() => void handleDeleteBook(book)}
    />
  );

  return (
    <>
      <Head>
        <title>Livros | Luditeca CMS</title>
      </Head>
      <Layout>
        {confirmDialog}
        <Container fluid className="luditeca-cms-shell luditeca-content-constrained">
          <ArgonBreadcrumbs items={buildCmsBreadcrumbs('/books')} />
          <ArgonPageHeader
            title="Livros"
            actionLabel="Novo livro"
            actionIcon="ni ni-fat-add"
            onAction={() => router.push('/books/new')}
          />

          <Card className="shadow mb-3 luditeca-filter-bar">
            <CardBody className="py-3">
              <form className="luditeca-filter-row" role="search" onSubmit={(e) => e.preventDefault()}>
                <div className="luditeca-filter-search">
                  <i className="fas fa-search" aria-hidden="true" />
                  <Input
                    type="search"
                    aria-label="Pesquisar livros"
                    placeholder="Pesquisar por título, autor, categoria, palavra-chave…"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="luditeca-form-control"
                  />
                </div>
                <Input
                  type="select"
                  aria-label="Tipo de livro"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="luditeca-form-control luditeca-filter-select"
                >
                  {TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Input>
                <Input
                  type="select"
                  aria-label="Ordenar por"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="luditeca-form-control luditeca-filter-select"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Input>
                <LuditecaButton
                  variant="outline"
                  outlineColor="primary"
                  size="sm"
                  onClick={() => setShowMoreFilters((v) => !v)}
                  aria-expanded={showMoreFilters}
                >
                  Mais filtros{advancedCount ? ` (${advancedCount})` : ''}
                </LuditecaButton>
                <div className="btn-group luditeca-view-toggle d-none d-md-inline-flex" role="group" aria-label="Modo de exibição">
                  <button
                    type="button"
                    className={`btn btn-sm ${view === 'grid' ? 'btn-primary' : 'btn-outline-primary'}`}
                    aria-pressed={view === 'grid'}
                    title="Grade"
                    onClick={() => changeView('grid')}
                  >
                    <i className="fas fa-th-large" aria-hidden="true" />
                    <span className="sr-only">Grade</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${view === 'table' ? 'btn-primary' : 'btn-outline-primary'}`}
                    aria-pressed={view === 'table'}
                    title="Tabela"
                    onClick={() => changeView('table')}
                  >
                    <i className="fas fa-list" aria-hidden="true" />
                    <span className="sr-only">Tabela</span>
                  </button>
                </div>
              </form>

              {showMoreFilters ? (
                <Row className="mt-3">
                  <Col md="6" lg="3">
                    <LuditecaInput label="Personagem" value={advCharacter} onChange={(e) => setAdvCharacter(e.target.value)} />
                  </Col>
                  <Col md="6" lg="3">
                    <LuditecaInput label="Coleção" value={advCollection} onChange={(e) => setAdvCollection(e.target.value)} />
                  </Col>
                  <Col md="6" lg="3">
                    <LuditecaInput label="Palavra-chave" value={advKeyword} onChange={(e) => setAdvKeyword(e.target.value)} />
                  </Col>
                  <Col md="6" lg="3">
                    <LuditecaInput label="Nível" value={advLevel} onChange={(e) => setAdvLevel(e.target.value)} />
                  </Col>
                </Row>
              ) : null}

              <div className="luditeca-status-chips mt-3" role="group" aria-label="Filtrar por status">
                {chips.map((c) => (
                  <button
                    key={c.value || 'all'}
                    type="button"
                    className={`luditeca-chip${statusFilter === c.value ? ' is-active' : ''}`}
                    aria-pressed={statusFilter === c.value}
                    onClick={() => setStatusFilter(c.value)}
                  >
                    {c.label} <span className="luditeca-chip-count">{c.count}</span>
                  </button>
                ))}
                {authorFilter || categoryFilter ? (
                  <button type="button" className="luditeca-chip is-active" onClick={clearSearchFilters}>
                    {authorFilter ? 'Filtrado por autor' : 'Filtrado por categoria'} <span aria-hidden="true">×</span>
                    <span className="sr-only">Remover filtro</span>
                  </button>
                ) : null}
                {hasActiveSearch ? (
                  <button type="button" className="btn btn-link btn-sm p-0 ml-1" onClick={clearSearchFilters}>
                    Limpar filtros
                  </button>
                ) : null}
              </div>
            </CardBody>
          </Card>

          {error ? (
            <LuditecaAlert color="danger" className="shadow">
              {error}{' '}
              <LuditecaButton variant="danger" size="sm" className="ml-2" onClick={() => void loadBooksList()}>
                Tentar novamente
              </LuditecaButton>
            </LuditecaAlert>
          ) : null}

          {loading && books.length === 0 ? <BookCatalogGridSkeleton count={8} /> : null}

          {!loading && books.length === 0 && !error ? (
            <ArgonEmptyState
              icon="ni ni-books"
              iconShape="primary"
              title={hasActiveSearch ? 'Nenhum resultado' : 'Nenhum livro no catálogo'}
              primaryLabel={hasActiveSearch ? undefined : 'Criar primeiro livro'}
              primaryHref={hasActiveSearch ? undefined : '/books/new'}
              secondaryLabel={hasActiveSearch ? 'Limpar filtros' : undefined}
              onSecondary={hasActiveSearch ? clearSearchFilters : undefined}
            />
          ) : null}

          {books.length > 0 ? (
            <>
              {loading ? (
                <div className="luditeca-refresh-bar" role="status" aria-live="polite">
                  <div className="luditeca-refresh-bar-inner" />
                  <span className="sr-only">Atualizando resultados…</span>
                </div>
              ) : null}

              {effectiveView === 'grid' ? (
                <Row className={loading ? 'luditeca-content-refreshing' : undefined}>
                  {books.map((book) => (
                    <Col key={book.id} xl="3" lg="4" md="6" className="mb-4">
                      <Card className={`${CMS_BOOK_CARD_CLASS} h-100`}>
                        <button
                          type="button"
                          className="luditeca-book-cover-link"
                          onClick={() => router.push(getBookEditHref(book))}
                          aria-label={`Editar «${book.title || 'livro'}»`}
                        >
                          <BookCoverThumb book={book} />
                        </button>
                        <CardBody className="pt-3 d-flex flex-column">
                          <div className="d-flex justify-content-between align-items-start mb-2">
                            <h4 className="mb-0 text-truncate pr-2" title={book.title}>
                              {book.title || 'Sem título'}
                            </h4>
                            {actionsFor(book)}
                          </div>
                          <div className="mb-2">
                            <Badge color={workflowBadgeColor(book.workflow_status)} pill className="mr-1">
                              {WORKFLOW_LABEL[book.workflow_status] || book.workflow_status}
                            </Badge>
                            <Badge color={bookTypeBadgeColor(book.book_type)} pill>
                              {book.book_type ? getBookTypeLabel(book.book_type) : 'Editor visual'}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted mb-1 text-truncate">
                            {book.authors?.name || 'Autor não definido'}
                            {pageCountLabel(book.page_count) ? ` · ${pageCountLabel(book.page_count)}` : ''}
                          </p>
                          {book.last_edit ? (
                            <p className="text-xs text-muted mb-0 mt-auto" title={new Date(book.last_edit.at).toLocaleString('pt-BR')}>
                              {describeLastEdit(book.last_edit)}
                            </p>
                          ) : null}
                        </CardBody>
                      </Card>
                    </Col>
                  ))}
                </Row>
              ) : (
                <Card className={`shadow mb-4${loading ? ' luditeca-content-refreshing' : ''}`}>
                  <div className="table-responsive">
                    <Table className="align-items-center table-flush luditeca-books-table" hover>
                      <thead className="thead-light">
                        <tr>
                          <th scope="col" style={{ width: 64 }}>
                            <span className="sr-only">Capa</span>
                          </th>
                          <th scope="col">Título</th>
                          <th scope="col">Status</th>
                          <th scope="col">Tipo</th>
                          <th scope="col">Autor</th>
                          <th scope="col">Páginas</th>
                          <th scope="col">Última edição</th>
                          <th scope="col" style={{ width: 56 }}>
                            <span className="sr-only">Ações</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {books.map((book) => (
                          <tr key={book.id}>
                            <td className="luditeca-books-table-cover">
                              <BookCoverThumb book={book} height={40} />
                            </td>
                            <td className="luditeca-books-table-title">
                              <a
                                href={getBookEditHref(book)}
                                onClick={(e) => {
                                  e.preventDefault();
                                  void router.push(getBookEditHref(book));
                                }}
                                title={book.title}
                              >
                                {book.title || 'Sem título'}
                              </a>
                            </td>
                            <td>
                              <Badge color={workflowBadgeColor(book.workflow_status)} pill>
                                {WORKFLOW_LABEL[book.workflow_status] || book.workflow_status}
                              </Badge>
                            </td>
                            <td>{book.book_type ? getBookTypeLabel(book.book_type) : 'Editor visual'}</td>
                            <td>{book.authors?.name || '—'}</td>
                            <td>{book.page_count ?? '—'}</td>
                            <td className="text-muted">{describeLastEdit(book.last_edit).replace(/^editado /, '') || '—'}</td>
                            <td className="text-right">{actionsFor(book)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  </div>
                </Card>
              )}

              <div className="d-flex flex-wrap align-items-center justify-content-between mb-4">
                <span className="text-sm text-muted mb-2 mb-md-0">
                  Mostrando {firstShown}–{lastShown} de {total}
                </span>
                {pageCount > 1 ? (
                  <div className="d-flex align-items-center">
                    <LuditecaButton
                      variant="outline"
                      size="sm"
                      disabled={page <= 1 || loading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </LuditecaButton>
                    <span className="mx-3 text-sm">
                      Página {page} de {pageCount}
                    </span>
                    <LuditecaButton
                      variant="outline"
                      size="sm"
                      disabled={page >= pageCount || loading}
                      onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                    >
                      Próximo
                    </LuditecaButton>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </Container>
      </Layout>
    </>
  );
}
