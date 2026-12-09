import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { Badge, Card, CardBody, CardHeader, Col, Row } from 'reactstrap';
import Layout from '../../components/Layout';
import ArgonCmsShell from '../../components/argon/ArgonCmsShell';
import { LuditecaAlert, LuditecaButton } from '../../components/argon/luditeca';
import { WORKFLOW_LABEL, WORKFLOW_OPTIONS, workflowBadgeColor } from '../../components/argon/WorkflowStatusSelect';
import { useAuth } from '../../contexts/auth';
import { apiFetch } from '../../lib/apiClient';
import { getBookEditHref } from '../../lib/bookTypes';
import { formatRelativeTime } from '../../lib/relativeTime';
import { CMS_ROLES, ROLE_LABELS, ROLES, isRole } from '../../lib/roles';

const CONTENT_LINKS = [
  { key: 'libras', label: 'Libras', href: '/admin/libras', icon: 'ni ni-hat-3' },
  { key: 'activities', label: 'Atividades', href: '/admin/activities', icon: 'ni ni-controller' },
  { key: 'puzzles', label: 'Quebra-cabeças', href: '/admin/puzzle', icon: 'ni ni-app' },
  { key: 'coloring', label: 'Pinturas', href: '/admin/coloring', icon: 'ni ni-palette' },
];

function StatTile({ label, value, href, tone }) {
  const body = (
    <CardBody className="py-3">
      <div className="luditeca-stat-label">{label}</div>
      <div className={`luditeca-stat-value${tone ? ` text-${tone}` : ''}`}>{value ?? '—'}</div>
    </CardBody>
  );
  return (
    <Card className="shadow-sm h-100 luditeca-stat-tile">
      {href ? (
        <Link href={href} className="luditeca-stat-link">
          {body}
        </Link>
      ) : (
        body
      )}
    </Card>
  );
}

function SectionCard({ title, action, children }) {
  return (
    <Card className="shadow-sm h-100">
      <CardHeader className="d-flex align-items-center justify-content-between">
        <h3 className="mb-0 h4">{title}</h3>
        {action}
      </CardHeader>
      <CardBody>{children}</CardBody>
    </Card>
  );
}

/** Painel inicial do CMS: números do catálogo, rascunhos parados e (admin) usuários e erros. */
export default function AdminDashboard() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const isAdmin = user?.role === ROLES.admin;

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
    if (!authLoading && user && !isRole(user, CMS_ROLES)) router.replace('/app');
  }, [authLoading, user, router]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await apiFetch('/admin/dashboard'));
    } catch (e) {
      setError(e?.message || 'Não foi possível carregar o painel.');
    }
  }, []);

  useEffect(() => {
    if (user && isRole(user, CMS_ROLES)) void load();
  }, [user, load]);

  if (authLoading || !user) return null;

  const books = data?.books;
  const stale = data?.stale_drafts;

  return (
    <Layout>
      <Head>
        <title>Painel | Luditeca</title>
      </Head>
      <ArgonCmsShell
        contentConstrained
        title="Painel"
        actionLabel="Novo livro"
        actionIcon="ni ni-fat-add"
        onAction={() => router.push('/books/new')}
        loading={!data && !error}
        loadingLabel="Carregando painel…"
      >
        {error ? (
          <LuditecaAlert color="danger">
            {error}{' '}
            <LuditecaButton variant="danger" size="sm" className="ml-2" onClick={() => void load()}>
              Tentar novamente
            </LuditecaButton>
          </LuditecaAlert>
        ) : null}

        {data ? (
          <>
            <h2 className="luditeca-dashboard-heading">Livros</h2>
            <Row className="mb-2">
              <Col xs="6" md="4" xl className="mb-3">
                <StatTile label="Todos" value={books.all} href="/books" />
              </Col>
              {WORKFLOW_OPTIONS.map((o) => (
                <Col key={o.value} xs="6" md="4" xl className="mb-3">
                  <StatTile
                    label={o.label}
                    value={books[o.value]}
                    href={`/books?status=${o.value}`}
                    tone={books[o.value] ? workflowBadgeColor(o.value) : undefined}
                  />
                </Col>
              ))}
            </Row>

            <Row>
              <Col lg="6" className="mb-4">
                <SectionCard
                  title={`Rascunhos parados há mais de ${stale.days} dias`}
                  action={stale.total ? <Badge color="warning" pill>{stale.total}</Badge> : null}
                >
                  {stale.items.length === 0 ? (
                    <p className="text-muted mb-0">Nenhum rascunho parado.</p>
                  ) : (
                    <ul className="list-unstyled mb-0 luditeca-dashboard-list">
                      {stale.items.map((b) => (
                        <li key={b.id}>
                          <Link href={getBookEditHref(b)}>{b.title || 'Sem título'}</Link>
                          <span className="text-muted text-sm">
                            <Badge color={workflowBadgeColor(b.workflow_status)} pill className="mr-2">
                              {WORKFLOW_LABEL[b.workflow_status]}
                            </Badge>
                            {formatRelativeTime(b.last_activity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {stale.total > stale.items.length ? (
                    <Link href="/books?status=draft" className="d-inline-block mt-3 text-sm">
                      Ver todos os rascunhos
                    </Link>
                  ) : null}
                </SectionCard>
              </Col>

              <Col lg="6" className="mb-4">
                <SectionCard title="Conteúdo da app">
                  <ul className="list-unstyled mb-0 luditeca-dashboard-list">
                    {CONTENT_LINKS.map((c) => {
                      const v = data.content[c.key];
                      return (
                        <li key={c.key}>
                          <Link href={c.href}>
                            <i className={`${c.icon} mr-2 text-muted`} aria-hidden="true" />
                            {c.label}
                          </Link>
                          <span className="text-muted text-sm">
                            {v.published != null
                              ? `${v.published} publicado(s) de ${v.total}`
                              : `${v.total} lição(ões)`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </SectionCard>
              </Col>
            </Row>

            {isAdmin && data.users ? (
              <>
                <h2 className="luditeca-dashboard-heading">Administração</h2>
                <Row>
                  <Col lg="6" className="mb-4">
                    <SectionCard
                      title="Usuários"
                      action={
                        <Link href="/admin/users" className="text-sm">
                          Gerenciar
                        </Link>
                      }
                    >
                      <Row className="mb-3">
                        <Col xs="6">
                          <div className="luditeca-stat-label">Total</div>
                          <div className="luditeca-stat-value">{data.users.total}</div>
                        </Col>
                        <Col xs="6">
                          <div className="luditeca-stat-label">Novos (7 dias)</div>
                          <div className="luditeca-stat-value">{data.users.new_7d}</div>
                        </Col>
                      </Row>
                      <p className="text-sm text-muted">
                        {Object.entries(data.users.by_role)
                          .map(([role, n]) => `${ROLE_LABELS[role] || role}: ${n}`)
                          .join(' · ')}
                      </p>
                      <ul className="list-unstyled mb-0 luditeca-dashboard-list">
                        {data.users.recent.map((u) => (
                          <li key={u.id}>
                            <span>{u.name || u.email}</span>
                            <span className="text-muted text-sm">
                              {ROLE_LABELS[u.role] || u.role} · {formatRelativeTime(u.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </SectionCard>
                  </Col>
                  <Col lg="6" className="mb-4">
                    <SectionCard
                      title="Erros recentes"
                      action={
                        <Link href="/admin/telemetry?level=error" className="text-sm">
                          Ver telemetria
                        </Link>
                      }
                    >
                      <div className="mb-3">
                        <div className="luditeca-stat-label">Erros nas últimas 24h</div>
                        <div className={`luditeca-stat-value${data.telemetry.errors_24h ? ' text-danger' : ''}`}>
                          {data.telemetry.errors_24h}
                        </div>
                      </div>
                      {data.telemetry.recent_errors.length === 0 ? (
                        <p className="text-muted mb-0">Nenhum erro registrado.</p>
                      ) : (
                        <ul className="list-unstyled mb-0 luditeca-dashboard-list">
                          {data.telemetry.recent_errors.map((e) => (
                            <li key={e.id}>
                              <span title={e.message}>
                                {e.statusCode ? `${e.statusCode} · ` : ''}
                                {e.message}
                              </span>
                              <span className="text-muted text-sm">{formatRelativeTime(e.createdAt)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </SectionCard>
                  </Col>
                </Row>
              </>
            ) : null}
          </>
        ) : null}
      </ArgonCmsShell>
    </Layout>
  );
}
