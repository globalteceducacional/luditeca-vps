import { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { Badge, Table } from 'reactstrap';
import Layout from '../../../components/Layout';
import { TableRowsSkeleton } from '../../../components/argon/LuditecaSkeleton';
import ArgonEmptyState from '../../../components/argon/ArgonEmptyState';
import ArgonCmsShell, { ArgonTableCard } from '../../../components/argon/ArgonCmsShell';
import { LuditecaAlert, LuditecaButton } from '../../../components/argon/luditeca';
import useConfirmDialog from '../../../components/argon/useConfirmDialog';
import { useAuth } from '../../../contexts/auth';
import { deleteActivity, listActivities, updateActivity } from '../../../lib/activities';
import { CMS_ROLES, isRole } from '../../../lib/roles';

export default function AdminActivitiesPage() {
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
    const { data, error: err } = await listActivities({ limit: 100 });
    if (err) setError(err.message);
    else setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (user && isRole(user, CMS_ROLES)) load();
  }, [user, load]);

  const { confirm, confirmDialog } = useConfirmDialog();

  const togglePublish = async (row) => {
    if (
      row.is_published &&
      !(await confirm({
        title: 'Remover da app?',
        message: `«${row.title || 'Sem título'}» deixa de aparecer para os alunos na app.`,
        confirmLabel: 'Remover da app',
        danger: true,
      }))
    ) {
      return;
    }
    const { error: err } = await updateActivity(row.id, { is_published: !row.is_published });
    if (err) setError(err.message);
    else await load();
  };

  const handleDelete = async (id) => {
    const ok = await confirm({
      title: 'Excluir esta atividade?',
      message: 'Esta ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!ok) return;
    const { error: err } = await deleteActivity(id);
    if (err) setError(err.message);
    else await load();
  };

  if (authLoading || !user) return null;

  return (
    <Layout>
      {confirmDialog}
      <Head>
        <title>Atividades | Luditeca</title>
      </Head>
      <ArgonCmsShell
        contentConstrained
        title="Atividades"
        actionLabel="Nova"
        actionIcon="ni ni-fat-add"
        onAction={() => router.push('/admin/activities/new/edit')}
        loading={loading && rows.length === 0}
        loadingVariant="table"
        loadingLabel="Atividades"
      >
        {error ? <LuditecaAlert color="danger">{error}</LuditecaAlert> : null}
        <ArgonTableCard title="Registros">
          {loading ? (
            <Table className="align-items-center table-flush mb-0">
              <TableRowsSkeleton rows={5} cols={5} />
            </Table>
          ) : (
            <Table className="align-items-center table-flush" responsive>
              <thead className="thead-light">
                <tr>
                  <th>Atividade</th>
                  <th>Tipo</th>
                  <th>Status</th>
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-0 border-0">
                      <ArgonEmptyState
                        variant="inline"
                        icon="ni ni-bullet-list-67"
                        iconShape="info"
                        title="Nenhuma atividade"
                        primaryLabel="Nova atividade"
                        primaryHref="/admin/activities/new/edit"
                      />
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        <span className="mb-0 text-sm font-weight-bold">
                          {row.icon ? `${row.icon} ` : ''}
                          {row.title}
                        </span>
                      </th>
                      <td>{row.type || '—'}</td>
                      <td>
                        <Badge color={row.is_published ? 'success' : 'secondary'} pill>
                          {row.is_published ? 'Publicado' : 'Rascunho'}
                        </Badge>
                      </td>
                      <td className="text-right">
                        <LuditecaButton
                          variant="info"
                          size="sm"
                          tag={Link}
                          href={`/admin/activities/${row.id}/edit`}
                          className="mr-1"
                        >
                          Editar
                        </LuditecaButton>
                        <LuditecaButton variant="outline" size="sm" onClick={() => togglePublish(row)} className="mr-1">
                          {row.is_published ? 'Despublicar' : 'Publicar'}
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
