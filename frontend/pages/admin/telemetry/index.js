import { Fragment, useEffect, useState, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Badge, Card, CardBody, Col, Form, Row, Table } from 'reactstrap';
import Layout from '../../../components/Layout';
import ArgonEmptyState from '../../../components/argon/ArgonEmptyState';
import { TableRowsSkeleton } from '../../../components/argon/LuditecaSkeleton';
import ArgonCmsShell, { ArgonTableCard } from '../../../components/argon/ArgonCmsShell';
import { LuditecaAlert, LuditecaButton, LuditecaInput } from '../../../components/argon/luditeca';
import { useAuth } from '../../../contexts/auth';
import { ROLES } from '../../../lib/roles';
import { fetchTechnicalLogs, fetchTechnicalLogsSummary } from '../../../lib/technicalLogs';

const LEVEL_COLOR = { error: 'danger', warn: 'warning', info: 'info' };

/** Larguras fixas: com `table-layout: fixed` o texto longo corta com «…» em vez de invadir a coluna seguinte. */
const COLUMNS = [
  { key: 'date', label: 'Data', width: 150 },
  { key: 'level', label: 'Nível', width: 76 },
  { key: 'category', label: 'Categoria', width: 150 },
  { key: 'message', label: 'Mensagem' },
  { key: 'http', label: 'HTTP', width: 64, numeric: true },
  { key: 'ms', label: 'ms', width: 64, numeric: true },
  { key: 'user', label: 'Usuário', width: 110 },
  { key: 'request', label: 'request_id', width: 110 },
];

const LEVEL_LABEL = { error: 'Erro', warn: 'Aviso', info: 'Info' };

/** Barras de erros/avisos por dia (14 dias). Os números também ficam no `title` e numa tabela para leitores de tela. */
function ErrorsByDayChart({ days }) {
  const max = Math.max(1, ...days.map((d) => d.errors + d.warns));
  const fmt = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  return (
    <figure className="mb-0">
      <div className="luditeca-daybars" aria-hidden="true">
        {days.map((d) => (
          <div key={d.day} className="luditeca-daybar" title={`${fmt(d.day)}: ${d.errors} erro(s), ${d.warns} aviso(s)`}>
            <div className="luditeca-daybar-stack">
              <span className="luditeca-daybar-warn" style={{ height: `${(d.warns / max) * 100}%` }} />
              <span className="luditeca-daybar-error" style={{ height: `${(d.errors / max) * 100}%` }} />
            </div>
            <span className="luditeca-daybar-label">{fmt(d.day).slice(0, 2)}</span>
          </div>
        ))}
      </div>
      <figcaption className="d-flex align-items-center text-xs text-muted mt-2">
        <span className="luditeca-legend-swatch luditeca-daybar-error mr-1" /> Erros
        <span className="luditeca-legend-swatch luditeca-daybar-warn ml-3 mr-1" /> Avisos
      </figcaption>
      <table className="sr-only">
        <caption>Erros e avisos por dia</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{fmt(d.day)}</th>
              <td>{d.errors} erros</td>
              <td>{d.warns} avisos</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function DetailRow({ label, children }) {
  return (
    <div className="luditeca-telemetry-detail-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function AdminTelemetryPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [levelFilter, setLevelFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');
  const [summary, setSummary] = useState(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [expandedId, setExpandedId] = useState(null);
  const toggleRow = (id) => setExpandedId((cur) => (cur === id ? null : id));
  const limit = 40;

  const load = useCallback(async () => {
    if (user?.role !== ROLES.admin) return;
    setLoading(true);
    setError(null);
    try {
      const json = await fetchTechnicalLogs({
        limit,
        offset,
        level: levelFilter.trim() || undefined,
        category: categoryFilter.trim() || undefined,
        from: fromFilter || undefined,
        to: toFilter || undefined,
      });
      setRows(Array.isArray(json?.data) ? json.data : []);
      setTotal(typeof json?.total === 'number' ? json.total : 0);
    } catch (e) {
      setError(e.message || 'Falha ao carregar telemetria.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [user?.role, offset, levelFilter, categoryFilter, fromFilter, toFilter]);

  const loadSummary = useCallback(async () => {
    if (user?.role !== ROLES.admin) return;
    try {
      setSummary(await fetchTechnicalLogsSummary());
    } catch {
      setSummary(null);
    }
  }, [user?.role]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, reloadNonce]);

  // Link do painel: /admin/telemetry?level=error
  useEffect(() => {
    if (!router.isReady) return;
    const lv = router.query.level;
    if (typeof lv === 'string' && LEVEL_COLOR[lv]) setLevelFilter(lv);
  }, [router.isReady, router.query.level]);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
    if (!authLoading && user && user.role !== ROLES.admin) router.replace('/books');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (user?.role === ROLES.admin) load();
  }, [user?.role, load, reloadNonce]);

  const applyFilters = (e) => {
    e.preventDefault();
    setOffset(0);
    setReloadNonce((n) => n + 1);
  };

  const clearFilters = () => {
    setLevelFilter('');
    setCategoryFilter('');
    setFromFilter('');
    setToFilter('');
    setOffset(0);
    setReloadNonce((n) => n + 1);
  };

  return (
    <Layout>
      <Head>
        <title>Telemetria técnica | Luditeca</title>
      </Head>
      <ArgonCmsShell
        contentConstrained
        title="Telemetria técnica"
      >
        {summary ? (
          <Row className="mb-2">
            <Col lg="4" className="mb-4">
              <Card className="shadow-sm h-100">
                <CardBody>
                  <div className="luditeca-stat-label mb-2">Últimas 24 horas</div>
                  <div className="d-flex">
                    <button
                      type="button"
                      className="luditeca-stat-button mr-4"
                      onClick={() => {
                        setLevelFilter('error');
                        setOffset(0);
                      }}
                    >
                      <span className={`luditeca-stat-value${summary.last_24h.error ? ' text-danger' : ''}`}>
                        {summary.last_24h.error}
                      </span>
                      <span className="d-block text-xs text-muted">erros</span>
                    </button>
                    <button
                      type="button"
                      className="luditeca-stat-button"
                      onClick={() => {
                        setLevelFilter('warn');
                        setOffset(0);
                      }}
                    >
                      <span className={`luditeca-stat-value${summary.last_24h.warn ? ' text-warning' : ''}`}>
                        {summary.last_24h.warn}
                      </span>
                      <span className="d-block text-xs text-muted">avisos</span>
                    </button>
                  </div>
                </CardBody>
              </Card>
            </Col>
            <Col lg="4" className="mb-4">
              <Card className="shadow-sm h-100">
                <CardBody>
                  <div className="luditeca-stat-label mb-2">Erros e avisos por dia (14 dias)</div>
                  <ErrorsByDayChart days={summary.by_day} />
                </CardBody>
              </Card>
            </Col>
            <Col lg="4" className="mb-4">
              <Card className="shadow-sm h-100">
                <CardBody>
                  <div className="luditeca-stat-label mb-2">Rotas mais lentas (7 dias, média)</div>
                  {summary.slow_routes.length === 0 ? (
                    <p className="text-sm text-muted mb-0">Sem dados de duração.</p>
                  ) : (
                    <ul className="list-unstyled mb-0 luditeca-dashboard-list">
                      {summary.slow_routes.map((r) => (
                        <li key={`${r.method} ${r.route}`}>
                          <code className="text-truncate" title={`${r.method || ''} ${r.route}`}>
                            {r.method ? `${r.method} ` : ''}
                            {r.route}
                          </code>
                          <span className="text-sm text-muted">{r.avg_ms} ms</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardBody>
              </Card>
            </Col>
          </Row>
        ) : null}
        <Card className="shadow border-0 mb-4">
          <CardBody>
            <Form onSubmit={applyFilters}>
              <Row>
                <Col md="6" lg="2">
                  <LuditecaInput
                    label="Nível"
                    type="select"
                    value={levelFilter}
                    onChange={(e) => {
                      setLevelFilter(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">Todos</option>
                    <option value="error">Erro</option>
                    <option value="warn">Aviso</option>
                    <option value="info">Info</option>
                  </LuditecaInput>
                </Col>
                <Col md="6" lg="4">
                  <LuditecaInput
                    label="Categoria"
                    type="select"
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">Todas</option>
                    {(summary?.categories || []).map((c) => (
                      <option key={c.category} value={c.category}>
                        {c.category} ({c.count})
                      </option>
                    ))}
                  </LuditecaInput>
                </Col>
                <Col md="6" lg="2">
                  <LuditecaInput
                    label="De"
                    type="date"
                    value={fromFilter}
                    max={toFilter || undefined}
                    onChange={(e) => {
                      setFromFilter(e.target.value);
                      setOffset(0);
                    }}
                  />
                </Col>
                <Col md="6" lg="2">
                  <LuditecaInput
                    label="Até"
                    type="date"
                    value={toFilter}
                    min={fromFilter || undefined}
                    onChange={(e) => {
                      setToFilter(e.target.value);
                      setOffset(0);
                    }}
                  />
                </Col>
                <Col lg="2" className="d-flex align-items-end pb-3">
                  <LuditecaButton variant="outline" type="button" className="mb-2" onClick={clearFilters}>
                    Limpar filtros
                  </LuditecaButton>
                </Col>
              </Row>
            </Form>
          </CardBody>
        </Card>
        {error ? <LuditecaAlert color="danger">{error}</LuditecaAlert> : null}
        <ArgonTableCard title="Registros">
          {loading ? (
            <Table className="align-items-center table-flush mb-0">
              <TableRowsSkeleton rows={6} cols={6} />
            </Table>
          ) : (
            <>
              <p className="text-muted small mb-3">
                {total} registro(s) — página {Math.floor(offset / limit) + 1}
              </p>
              <div className="table-responsive">
                <Table className="align-items-center table-flush luditeca-telemetry-table" size="sm">
                  <colgroup>
                    {COLUMNS.map((c) => (
                      <col key={c.key} style={c.width ? { width: c.width } : undefined} />
                    ))}
                  </colgroup>
                  <thead className="thead-light">
                    <tr>
                      {COLUMNS.map((c) => (
                        <th key={c.key} className={c.numeric ? 'text-right' : undefined}>
                          {c.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={COLUMNS.length} className="p-0 border-0">
                          <ArgonEmptyState
                            variant="inline"
                            icon="ni ni-chart-bar-32"
                            iconShape="secondary"
                            title="Sem registros"
                            secondaryLabel="Limpar filtros"
                            onSecondary={clearFilters}
                          />
                        </td>
                      </tr>
                    ) : (
                      rows.map((r) => {
                        const open = expandedId === r.id;
                        return (
                          <Fragment key={r.id}>
                            <tr
                              className={open ? 'is-expanded' : undefined}
                              tabIndex={0}
                              aria-expanded={open}
                              title="Clique para ver o registro completo"
                              onClick={() => toggleRow(r.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  toggleRow(r.id);
                                }
                              }}
                            >
                              <td className="small text-muted">
                                {r.createdAt ? new Date(r.createdAt).toLocaleString() : '—'}
                              </td>
                              <td>
                                <Badge color={LEVEL_COLOR[r.level] || 'secondary'} pill>
                                  {LEVEL_LABEL[r.level] || r.level}
                                </Badge>
                              </td>
                              <td className="small">{r.category}</td>
                              <td className="small">{r.message}</td>
                              <td className="font-monospace small text-right">{r.statusCode ?? '—'}</td>
                              <td className="font-monospace small text-right">{r.durationMs ?? '—'}</td>
                              <td className="small">{r.userId || 'sistema'}</td>
                              <td className="font-monospace small">{r.requestId || '—'}</td>
                            </tr>
                            {open ? (
                              <tr className="luditeca-telemetry-detail">
                                <td colSpan={COLUMNS.length}>
                                  <dl className="mb-0">
                                    <DetailRow label="Mensagem">{r.message}</DetailRow>
                                    <DetailRow label="Categoria">{r.category}</DetailRow>
                                    {r.method || r.route ? (
                                      <DetailRow label="Rota">
                                        {[r.method, r.route].filter(Boolean).join(' ')}
                                      </DetailRow>
                                    ) : null}
                                    <DetailRow label="Usuário">{r.userId || 'sistema'}</DetailRow>
                                    <DetailRow label="request_id">{r.requestId || '—'}</DetailRow>
                                    {r.metadata && Object.keys(r.metadata).length > 0 ? (
                                      <DetailRow label="Metadados">
                                        <pre className="mb-0">{JSON.stringify(r.metadata, null, 2)}</pre>
                                      </DetailRow>
                                    ) : null}
                                  </dl>
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                </Table>
              </div>
              <div className="mt-3">
                <LuditecaButton
                  variant="outline"
                  size="sm"
                  disabled={offset === 0}
                  className="mr-2"
                  onClick={() => setOffset((o) => Math.max(0, o - limit))}
                >
                  Anterior
                </LuditecaButton>
                <LuditecaButton
                  variant="outline"
                  size="sm"
                  disabled={offset + limit >= total}
                  onClick={() => setOffset((o) => o + limit)}
                >
                  Próximo
                </LuditecaButton>
              </div>
            </>
          )}
        </ArgonTableCard>
      </ArgonCmsShell>
    </Layout>
  );
}
