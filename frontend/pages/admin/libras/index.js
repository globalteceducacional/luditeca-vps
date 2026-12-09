import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Media, Table } from 'reactstrap';
import Layout from '../../../components/Layout';
import { TableRowsSkeleton } from '../../../components/argon/LuditecaSkeleton';
import ArgonEmptyState from '../../../components/argon/ArgonEmptyState';
import ArgonCmsShell, { ArgonTableCard } from '../../../components/argon/ArgonCmsShell';
import { LuditecaAlert, LuditecaButton } from '../../../components/argon/luditeca';
import useConfirmDialog from '../../../components/argon/useConfirmDialog';
import { useAuth } from '../../../contexts/auth';
import {
  deleteLibrasLesson,
  listLibrasLessons,
  reorderLibrasLessons,
} from '../../../lib/librasLessons';
import { CMS_ROLES, isRole } from '../../../lib/roles';

export default function AdminLibrasPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
    if (!authLoading && user && !isRole(user, CMS_ROLES)) router.replace('/books');
  }, [authLoading, user, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await listLibrasLessons({ limit: 200 });
    if (err) setError(err.message);
    else setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user && isRole(user, CMS_ROLES)) load();
  }, [user, load]);

  const move = async (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    setRows(next);
    const { error: err } = await reorderLibrasLessons(next.map((r) => r.id));
    if (err) {
      setError(err.message);
      await load();
    }
  };

  const { confirm, confirmDialog } = useConfirmDialog();

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: 'Excluir esta lição?',
      message: 'Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    const { error: err } = await deleteLibrasLesson(id);
    if (err) setError(err.message);
    else await load();
  };

  if (authLoading || !user) return null;

  return (
    <Layout>
      {confirmDialog}
      <Head>
        <title>Libras | Luditeca</title>
      </Head>
      <ArgonCmsShell
        contentConstrained
        title="Libras"
        actionLabel="Nova lição"
        actionIcon="ni ni-fat-add"
        onAction={() => router.push('/admin/libras/new/edit')}
        loading={loading && rows.length === 0}
        loadingVariant="table"
        loadingLabel="Lições"
      >
        {error ? <LuditecaAlert color="danger">{error}</LuditecaAlert> : null}
        <ArgonTableCard title="Lições">
          {loading ? (
            <Table className="align-items-center table-flush mb-0">
              <TableRowsSkeleton rows={5} cols={5} />
            </Table>
          ) : (
            <Table className="align-items-center table-flush" responsive>
              <thead className="thead-light">
                <tr>
                  <th>Ordem</th>
                  <th>Lição</th>
                  <th>Categoria</th>
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-0 border-0">
                      <ArgonEmptyState
                        variant="inline"
                        icon="ni ni-app"
                        iconShape="info"
                        title="Nenhuma lição LIBRAS"
                        primaryLabel="Nova lição"
                        primaryHref="/admin/libras/new/edit"
                      />
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => (
                    <tr key={row.id}>
                      <td>
                        <LuditecaButton variant="outline" size="sm" className="mr-1" onClick={() => move(index, -1)}>
                          <i className="ni ni-bold-up" />
                        </LuditecaButton>
                        <LuditecaButton variant="outline" size="sm" onClick={() => move(index, 1)}>
                          <i className="ni ni-bold-down" />
                        </LuditecaButton>
                      </td>
                      <th scope="row">
                        <Media className="align-items-center">
                          {row.image_url ? (
                            <span className="avatar rounded-circle mr-3">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img alt="" src={row.image_url} />
                            </span>
                          ) : null}
                          <Media body>
                            <span className="mb-0 text-sm font-weight-bold">{row.word}</span>
                          </Media>
                        </Media>
                      </th>
                      <td>{row.category || '—'}</td>
                      <td className="text-right">
                        <LuditecaButton
                          variant="info"
                          size="sm"
                          tag={Link}
                          href={`/admin/libras/${row.id}/edit`}
                          className="mr-1"
                        >
                          Editar
                        </LuditecaButton>
                        <LuditecaButton variant="danger" size="sm" onClick={() => handleDelete(row.id)}>
                          Excluir
                        </LuditecaButton>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          )}
        </ArgonTableCard>
      </ArgonCmsShell>
    </Layout>
  );
}
