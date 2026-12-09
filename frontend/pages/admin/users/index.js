import { useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Badge, Card, CardBody, Col, Form, Input, Row, Table } from 'reactstrap';
import Layout from '../../../components/Layout';
import ArgonEmptyState from '../../../components/argon/ArgonEmptyState';
import { TableRowsSkeleton } from '../../../components/argon/LuditecaSkeleton';
import ArgonFormCard from '../../../components/argon/ArgonFormCard';
import ArgonCmsShell from '../../../components/argon/ArgonCmsShell';
import { LuditecaAlert, LuditecaButton, LuditecaInput, LuditecaModal } from '../../../components/argon/luditeca';
import useConfirmDialog from '../../../components/argon/useConfirmDialog';
import RowActionsMenu from '../../../components/argon/RowActionsMenu';
import useMediaQuery, { MOBILE_QUERY } from '../../../hooks/useMediaQuery';
import { useAuth } from '../../../contexts/auth';
import { ROLES } from '../../../lib/roles';
import { createUser, deleteUser, listUsers, updateUser } from '../../../lib/users';

const ROLE_OPTIONS = [
  { value: ROLES.admin, label: 'Administrador' },
  { value: ROLES.editor, label: 'Editor' },
  { value: ROLES.professor, label: 'Professor' },
  { value: ROLES.aluno, label: 'Aluno' },
];

const ROLE_LABEL = Object.fromEntries(ROLE_OPTIONS.map((o) => [o.value, o.label]));
const PAGE_SIZE = 25;

/** Contas com acesso ao CMS: excluir pede para digitar o e-mail. */
const SENSITIVE_ROLES = new Set([ROLES.admin, ROLES.editor]);

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('pt-BR');
}

/** Texto da confirmação de troca de perfil; dar ou tirar «Administrador» é sensível. */
function describeRoleChange(u, nextRole) {
  const who = u.name ? `${u.name} (${u.email})` : u.email;
  const from = ROLE_LABEL[u.role] || u.role;
  const to = ROLE_LABEL[nextRole] || nextRole;
  if (nextRole === ROLES.admin) {
    return {
      title: 'Tornar administrador?',
      message: `${who} passa a ter acesso total ao CMS: usuários, auditoria e telemetria.`,
      confirmLabel: 'Tornar administrador',
      danger: true,
    };
  }
  if (u.role === ROLES.admin) {
    return {
      title: 'Remover acesso de administrador?',
      message: `${who} deixa de ser administrador e passa a «${to}».`,
      confirmLabel: 'Remover acesso',
      danger: true,
    };
  }
  return {
    title: 'Mudar perfil?',
    message: `${who} passa de «${from}» para «${to}».`,
    confirmLabel: 'Mudar perfil',
    danger: false,
  };
}

export default function AdminUsers() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [form, setForm] = useState({ email: '', name: '', role: ROLES.aluno, password: '' });
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', role: ROLES.aluno, password: '' });
  const [editSaving, setEditSaving] = useState(false);
  const { confirm, confirmDialog } = useConfirmDialog();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
    if (!authLoading && user && user.role !== ROLES.admin) router.replace('/books');
  }, [authLoading, user, router]);

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    const { data, error: fetchErr } = await listUsers();
    if (fetchErr) {
      setError(fetchErr.message || 'Falha ao carregar usuários.');
      setRows([]);
    } else {
      setRows(Array.isArray(data) ? data : []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (user?.role === ROLES.admin) fetchUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.role]);

  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => String(a.email).localeCompare(String(b.email)));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sorted.filter(
      (u) =>
        (!roleFilter || u.role === roleFilter) &&
        (!q || String(u.email).toLowerCase().includes(q) || String(u.name || '').toLowerCase().includes(q)),
    );
  }, [sorted, search, roleFilter]);

  useEffect(() => setPage(1), [search, roleFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const { error: createErr } = await createUser({
      email: form.email.trim(),
      name: form.name.trim() || null,
      role: form.role,
      password: form.password,
    });
    setSaving(false);
    if (createErr) setError(createErr.message || 'Falha ao criar usuário.');
    else {
      setForm({ email: '', name: '', role: ROLES.aluno, password: '' });
      await fetchUsers();
    }
  };

  /** Impede que o admin tire o próprio acesso (a API também recusa). */
  const isSelfDemotion = (u, nextRole) => u.id === user?.id && u.role === ROLES.admin && nextRole !== ROLES.admin;

  const handleQuickRoleChange = async (u, nextRole) => {
    const id = u.id;
    if (nextRole === u.role) return;
    setError(null);
    if (isSelfDemotion(u, nextRole)) {
      setError('Você não pode remover o seu próprio acesso de administrador.');
      return;
    }
    if (!(await confirm(describeRoleChange(u, nextRole)))) return;
    const prev = rows;
    setRows((r) => r.map((u) => (u.id === id ? { ...u, role: nextRole } : u)));
    const { error: updateErr } = await updateUser(id, { role: nextRole });
    if (updateErr) {
      setRows(prev);
      setError(updateErr.message || 'Falha ao atualizar role.');
    }
  };

  const openEdit = (u) => {
    setError(null);
    setEditingId(u.id);
    setEditForm({ name: u.name || '', role: u.role, password: '' });
  };

  const closeEdit = () => {
    setEditingId(null);
    setEditForm({ name: '', role: ROLES.aluno, password: '' });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingId) return;
    const target = rows.find((r) => r.id === editingId);
    if (target && editForm.role !== target.role) {
      if (isSelfDemotion(target, editForm.role)) {
        setError('Você não pode remover o seu próprio acesso de administrador.');
        return;
      }
      if (!(await confirm(describeRoleChange(target, editForm.role)))) return;
    }
    setEditSaving(true);
    setError(null);
    const { error: updateErr } = await updateUser(editingId, {
      name: editForm.name.trim() || null,
      role: editForm.role,
      ...(editForm.password ? { password: editForm.password } : {}),
    });
    setEditSaving(false);
    if (updateErr) {
      setError(updateErr.message || 'Falha ao editar usuário.');
      return;
    }
    closeEdit();
    await fetchUsers();
  };

  const handleDelete = async (u) => {
    setError(null);
    if (u.id === user?.id) {
      setError('Você não pode excluir a própria conta.');
      return;
    }
    const ok = await confirm({
      title: 'Excluir usuário?',
      message: `A conta ${u.email} e o progresso dela serão apagados. Essa ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      danger: true,
      // Contas com acesso ao CMS: confirmar digitando o e-mail.
      requireText: SENSITIVE_ROLES.has(u.role) ? u.email : undefined,
    });
    if (!ok) return;
    const { error: delErr } = await deleteUser(u.id);
    if (delErr) setError(delErr.message || 'Falha ao excluir usuário.');
    else await fetchUsers();
  };

  const rowActions = (u) => (
    <RowActionsMenu
      label={`Ações para ${u.email}`}
      items={[
        { label: 'Editar', icon: 'ni ni-settings-gear-65', onClick: () => openEdit(u) },
        'divider',
        {
          label: 'Excluir…',
          icon: 'ni ni-fat-remove',
          danger: true,
          disabled: u.id === user?.id,
          title: u.id === user?.id ? 'Você não pode excluir a própria conta.' : undefined,
          onClick: () => handleDelete(u),
        },
      ]}
    />
  );

  const roleSelect = (u) => (
    <LuditecaInput
      type="select"
      formGroupClassName="mb-0"
      bsSize="sm"
      value={u.role}
      aria-label={`Perfil de ${u.email}`}
      onChange={(e) => handleQuickRoleChange(u, e.target.value)}
    >
      {ROLE_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </LuditecaInput>
  );

  if (authLoading || !user) return null;

  return (
    <Layout>
      {confirmDialog}
      <Head>
        <title>Usuários | Luditeca</title>
      </Head>
      <ArgonCmsShell
        contentConstrained
        title="Usuários"
        loading={loading && sorted.length === 0}
        loadingVariant="table"
        loadingLabel="Usuários"
      >
        {error ? <LuditecaAlert color="danger">{error}</LuditecaAlert> : null}
        <ArgonFormCard title="Criar novo usuário" className="mb-4">
            <Form onSubmit={handleCreate}>
              <Row>
                <Col md="3">
                  <LuditecaInput
                    formGroupClassName="mb-3"
                    placeholder="Email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    required
                  />
                </Col>
                <Col md="3">
                  <LuditecaInput
                    formGroupClassName="mb-3"
                    placeholder="Nome (opcional)"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  />
                </Col>
                <Col md="2">
                  <LuditecaInput
                    formGroupClassName="mb-3"
                    type="select"
                    value={form.role}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                  >
                    {ROLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </LuditecaInput>
                </Col>
                <Col md="2">
                  <LuditecaInput
                    formGroupClassName="mb-3"
                    type="password"
                    placeholder="Senha (mín. 6)"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    minLength={6}
                    required
                  />
                </Col>
                <Col md="2" className="d-flex align-items-start">
                  <LuditecaButton variant="primary" type="submit" disabled={saving} loading={saving} block>
                    Criar
                  </LuditecaButton>
                </Col>
              </Row>
            </Form>
        </ArgonFormCard>
        <Card className="shadow">
          <CardBody className="py-3 border-bottom">
            <div className="luditeca-filter-row">
              <div className="luditeca-filter-search">
                <i className="fas fa-search" aria-hidden="true" />
                <Input
                  type="search"
                  aria-label="Pesquisar usuários"
                  placeholder="Pesquisar por e-mail ou nome…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="luditeca-form-control"
                />
              </div>
              <Input
                type="select"
                aria-label="Filtrar por perfil"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="luditeca-form-control luditeca-filter-select"
              >
                <option value="">Todos os perfis</option>
                {ROLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Input>
              <LuditecaButton variant="outline" size="sm" onClick={fetchUsers} disabled={loading}>
                Recarregar
              </LuditecaButton>
            </div>
          </CardBody>
          {loading ? (
            <Table className="align-items-center table-flush mb-0">
              <TableRowsSkeleton rows={6} cols={5} />
            </Table>
          ) : filtered.length === 0 ? (
            <ArgonEmptyState
              variant="inline"
              icon="ni ni-single-02"
              iconShape="secondary"
              title={sorted.length === 0 ? 'Nenhum usuário' : 'Nenhum resultado'}
            />
          ) : isMobile ? (
            <ul className="list-unstyled mb-0 luditeca-user-cards">
              {pageRows.map((u) => (
                <li key={u.id} className="luditeca-user-card">
                  <div className="d-flex align-items-start justify-content-between">
                    <div className="min-w-0">
                      <div className="font-weight-bold text-truncate">{u.name || u.email}</div>
                      {u.name ? <div className="text-sm text-muted text-truncate">{u.email}</div> : null}
                      <div className="text-xs text-muted">Criado em {formatDate(u.createdAt)}</div>
                    </div>
                    {rowActions(u)}
                  </div>
                  <div className="mt-2">{roleSelect(u)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Table className="align-items-center table-flush" responsive>
              <thead className="thead-light">
                <tr>
                  <th>E-mail</th>
                  <th>Nome</th>
                  <th style={{ width: 190 }}>Perfil</th>
                  <th>Criado em</th>
                  <th style={{ width: 56 }}>
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((u) => (
                  <tr key={u.id}>
                    <td>
                      {u.email}
                      {u.id === user?.id ? (
                        <Badge color="secondary" pill className="ml-2">
                          você
                        </Badge>
                      ) : null}
                    </td>
                    <td>{u.name || '—'}</td>
                    <td>{roleSelect(u)}</td>
                    <td className="text-muted">{formatDate(u.createdAt)}</td>
                    <td className="text-right">{rowActions(u)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {!loading && filtered.length > 0 ? (
            <CardBody className="py-3 d-flex flex-wrap align-items-center justify-content-between border-top">
              <span className="text-sm text-muted">
                {filtered.length} usuário(s){filtered.length !== sorted.length ? ` de ${sorted.length}` : ''}
              </span>
              {pageCount > 1 ? (
                <div className="d-flex align-items-center">
                  <LuditecaButton variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                    Anterior
                  </LuditecaButton>
                  <span className="mx-3 text-sm">
                    Página {currentPage} de {pageCount}
                  </span>
                  <LuditecaButton
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= pageCount}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Próximo
                  </LuditecaButton>
                </div>
              ) : null}
            </CardBody>
          ) : null}
        </Card>
        <LuditecaModal
          isOpen={Boolean(editingId)}
          toggle={closeEdit}
          title="Editar usuário"
          footer={
            <>
              <LuditecaButton variant="outline" type="button" onClick={closeEdit}>
                Cancelar
              </LuditecaButton>
              <LuditecaButton variant="primary" type="submit" form="admin-user-edit-form" disabled={editSaving} loading={editSaving}>
                Salvar
              </LuditecaButton>
            </>
          }
        >
          <Form id="admin-user-edit-form" onSubmit={handleSaveEdit}>
            <LuditecaInput
              label="Nome"
              value={editForm.name}
              onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
            />
            <LuditecaInput
              label="Perfil"
              type="select"
              value={editForm.role}
              onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
            >
              {ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </LuditecaInput>
            <LuditecaInput
              label="Nova senha (opcional)"
              type="password"
              minLength={6}
              placeholder="Deixe em branco para não alterar"
              value={editForm.password}
              onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
            />
          </Form>
        </LuditecaModal>
      </ArgonCmsShell>
    </Layout>
  );
}
