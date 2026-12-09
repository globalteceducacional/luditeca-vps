import { useCallback, useEffect, useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';
import { Card, CardBody, Form, Input, Table } from 'reactstrap';
import Layout from '../Layout';
import ArgonCmsShell from '../argon/ArgonCmsShell';
import ArgonEmptyState from '../argon/ArgonEmptyState';
import LuditecaModal from '../argon/LuditecaModal';
import RowActionsMenu from '../argon/RowActionsMenu';
import useConfirmDialog from '../argon/useConfirmDialog';
import { LuditecaAlert, LuditecaButton, LuditecaInput } from '../argon/luditeca';
import { useAuth } from '../../contexts/auth';
import { resolveBookAssetUrl } from '../../lib/bookMediaSrc';
import { CMS_ROLES, ROLES, isRole } from '../../lib/roles';
import { uploadFile } from '../../lib/storageApi';

/** Também converte URLs assinadas antigas (MinIO/S3) para o caminho público `/media`. */
function resolveImage(bucket, raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return null;
  if (/^(data:|blob:)/.test(s)) return s;
  return resolveBookAssetUrl(s, bucket);
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] || '?').slice(0, 2);
  return letters.toUpperCase();
}

/** Foto/imagem redonda; se não carregar, mostra as iniciais. */
function EntityAvatar({ src, name }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <span className="avatar avatar-sm rounded-circle mr-3 luditeca-initials-avatar" aria-hidden="true">
      {src && !failed ? <img alt="" src={src} onError={() => setFailed(true)} /> : initials(name)}
    </span>
  );
}

function booksLabel(n) {
  if (n == null) return '—';
  return n === 1 ? '1 livro' : `${n} livros`;
}

/**
 * Lista de autores ou categorias: busca + botão «Novo» numa barra, nº de livros
 * com link para a lista filtrada, menu ⋯ e criar/editar num modal na própria página.
 *
 * @param {{ config: {
 *   title: string, singular: string, article: 'o'|'a', newLabel: string,
 *   bucket: string, imageKey: string, imageLabel: string,
 *   textKey?: string, textLabel?: string, filterParam: string,
 *   list: () => Promise<{data: any[], error: any}>,
 *   create: (body: object) => Promise<{error: any}>,
 *   update: (id: string, body: object) => Promise<{error: any}>,
 *   remove: (id: string) => Promise<{error: any}>,
 * } }} props
 */
export default function CatalogEntityList({ config }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const canManage = user?.role === ROLES.admin;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [editing, setEditing] = useState(null); // null | { id?: string }
  const [form, setForm] = useState({ name: '', text: '', image: '' });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { confirm, confirmDialog } = useConfirmDialog();

  useEffect(() => {
    if (!authLoading && !user) router.push('/login');
    if (!authLoading && user && !isRole(user, CMS_ROLES)) router.replace('/books');
  }, [authLoading, user, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await config.list();
    if (err) setError(`Falha ao carregar ${config.title.toLowerCase()}.`);
    else setRows(data || []);
    setLoading(false);
  }, [config]);

  useEffect(() => {
    if (user && isRole(user, CMS_ROLES)) void load();
  }, [user, load]);

  // Links antigos (/authors/new, /authors/:id/edit) abrem o modal.
  useEffect(() => {
    if (!router.isReady || !canManage) return;
    const { edit } = router.query;
    if (edit === 'new') openCreate();
    else if (typeof edit === 'string' && rows.length) {
      const row = rows.find((r) => r.id === edit);
      if (row) openEdit(row);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.query.edit, rows.length, canManage]);

  const term = searchTerm.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          !term ||
          r.name?.toLowerCase().includes(term) ||
          (config.textKey && r[config.textKey]?.toLowerCase().includes(term)),
      ),
    [rows, term, config.textKey],
  );
  const showTextColumn = Boolean(config.textKey) && rows.some((r) => String(r[config.textKey] || '').trim());

  function openCreate() {
    setForm({ name: '', text: '', image: '' });
    setEditing({});
  }

  function openEdit(row) {
    setForm({
      name: row.name || '',
      text: (config.textKey && row[config.textKey]) || '',
      image: row[config.imageKey] || '',
    });
    setEditing({ id: row.id });
  }

  const closeModal = () => {
    setEditing(null);
    if (router.query.edit) void router.replace(router.pathname, undefined, { shallow: true });
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const { url } = await uploadFile(config.bucket, `${config.bucket}_${Date.now()}.${ext}`, file);
      setForm((f) => ({ ...f, image: url }));
    } catch {
      toast.error('Não foi possível enviar a imagem.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    const body = {
      name: form.name.trim(),
      [config.imageKey]: form.image || null,
      ...(config.textKey ? { [config.textKey]: form.text.trim() || null } : {}),
    };
    const { error: err } = editing?.id ? await config.update(editing.id, body) : await config.create(body);
    setSaving(false);
    if (err) {
      toast.error(err.message || 'Não foi possível salvar.');
      return;
    }
    toast.success(editing?.id ? 'Alterações salvas.' : `${config.singularCap} criad${config.article}.`);
    closeModal();
    await load();
  };

  const handleDelete = async (row) => {
    const linked = row.book_count ?? 0;
    const ok = await confirm({
      title: `Excluir ${config.singular}?`,
      message: linked
        ? `«${row.name}» está em ${booksLabel(linked)}. Esses livros ficam sem ${config.singular}. Esta ação não pode ser desfeita.`
        : `«${row.name}» será excluíd${config.article}. Esta ação não pode ser desfeita.`,
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    const { error: err } = await config.remove(row.id);
    if (err) toast.error(err.message || 'Não foi possível excluir.');
    else {
      toast.success(`${config.singularCap} excluíd${config.article}.`);
      setRows((prev) => prev.filter((r) => r.id !== row.id));
    }
  };

  if (authLoading || !user) return null;

  return (
    <Layout>
      {confirmDialog}
      <Head>
        <title>{config.title} | Luditeca</title>
      </Head>
      <ArgonCmsShell
        contentConstrained
        title={config.title}
        loading={loading && rows.length === 0}
        loadingVariant="table"
      >
        {error ? <LuditecaAlert color="danger">{error}</LuditecaAlert> : null}

        <Card className="shadow mb-3">
          <CardBody className="py-3">
            <div className="luditeca-filter-row">
              <div className="luditeca-filter-search">
                <i className="fas fa-search" aria-hidden="true" />
                <Input
                  type="search"
                  aria-label={`Pesquisar ${config.title.toLowerCase()}`}
                  placeholder="Pesquisar por nome…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="luditeca-form-control"
                />
              </div>
              {canManage ? (
                <LuditecaButton variant="primary" icon="ni ni-fat-add" onClick={openCreate}>
                  {config.newLabel}
                </LuditecaButton>
              ) : null}
            </div>
          </CardBody>
        </Card>

        {!loading && rows.length === 0 ? (
          <ArgonEmptyState
            icon="ni ni-single-02"
            iconShape="secondary"
            title={`Nenhum${config.article === 'a' ? 'a' : ''} ${config.singular}`}
            primaryLabel={canManage ? config.newLabel : undefined}
            onPrimary={canManage ? openCreate : undefined}
          />
        ) : null}

        {rows.length > 0 && filtered.length === 0 ? (
          <ArgonEmptyState
            icon="ni ni-zoom-split"
            iconShape="warning"
            title="Nenhum resultado"
            secondaryLabel="Limpar pesquisa"
            onSecondary={() => setSearchTerm('')}
          />
        ) : null}

        {filtered.length > 0 ? (
          <Card className="shadow">
            <div className="table-responsive">
              <Table className="align-items-center table-flush luditeca-catalog-table" hover>
                <thead className="thead-light">
                  <tr>
                    <th scope="col">Nome</th>
                    {showTextColumn ? <th scope="col">{config.textLabel}</th> : null}
                    <th scope="col">Livros</th>
                    {canManage ? (
                      <th scope="col" style={{ width: 56 }}>
                        <span className="sr-only">Ações</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const img = resolveImage(config.bucket, row[config.imageKey]);
                    return (
                      <tr key={row.id}>
                        <th scope="row">
                          <div className="d-flex align-items-center">
                            <EntityAvatar src={img} name={row.name} />
                            <span className="text-sm font-weight-bold">{row.name || 'Sem nome'}</span>
                          </div>
                        </th>
                        {showTextColumn ? (
                          <td className="text-sm text-muted">
                            <div className="luditeca-cell-clamp">{row[config.textKey] || '—'}</div>
                          </td>
                        ) : null}
                        <td className="text-sm">
                          {row.book_count ? (
                            <Link href={`/books?${config.filterParam}=${row.id}`}>{booksLabel(row.book_count)}</Link>
                          ) : (
                            <span className="text-muted">{booksLabel(row.book_count ?? 0)}</span>
                          )}
                        </td>
                        {canManage ? (
                          <td className="text-right">
                            <RowActionsMenu
                              label={`Ações para «${row.name}»`}
                              items={[
                                { label: 'Editar', icon: 'ni ni-settings-gear-65', onClick: () => openEdit(row) },
                                row.book_count
                                  ? {
                                      label: 'Ver livros',
                                      icon: 'ni ni-books',
                                      onClick: () => router.push(`/books?${config.filterParam}=${row.id}`),
                                    }
                                  : null,
                                'divider',
                                { label: 'Excluir…', icon: 'ni ni-fat-remove', danger: true, onClick: () => handleDelete(row) },
                              ]}
                            />
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          </Card>
        ) : null}

        <LuditecaModal
          isOpen={editing != null}
          toggle={closeModal}
          title={editing?.id ? `Editar ${config.singular}` : config.newLabel}
          footer={
            <>
              <LuditecaButton variant="link" type="button" onClick={closeModal}>
                Cancelar
              </LuditecaButton>
              <LuditecaButton
                variant="primary"
                type="submit"
                form="catalog-entity-form"
                loading={saving}
                loadingLabel="Salvando…"
                disabled={uploading || !form.name.trim()}
              >
                {editing?.id ? 'Salvar' : 'Criar'}
              </LuditecaButton>
            </>
          }
        >
          <Form id="catalog-entity-form" onSubmit={handleSave}>
            <LuditecaInput
              label="Nome"
              required
              autoFocus
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            {config.textKey ? (
              <LuditecaInput
                label={config.textLabel}
                type="textarea"
                rows={4}
                value={form.text}
                onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
              />
            ) : null}
            <LuditecaInput
              label={config.imageLabel}
              type="file"
              accept="image/*"
              onChange={handleUpload}
              disabled={uploading}
              hint={uploading ? 'Enviando…' : undefined}
            />
            {form.image ? (
              <div className="d-flex align-items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={resolveImage(config.bucket, form.image)}
                  alt="Prévia"
                  className="rounded mr-3"
                  style={{ maxHeight: 96, maxWidth: 160, objectFit: 'cover' }}
                />
                <LuditecaButton variant="link" size="sm" type="button" onClick={() => setForm((f) => ({ ...f, image: '' }))}>
                  Remover imagem
                </LuditecaButton>
              </div>
            ) : null}
          </Form>
        </LuditecaModal>
      </ArgonCmsShell>
    </Layout>
  );
}
