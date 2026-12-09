import { useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { Container } from 'reactstrap';
import LuditecaAdminNavbar, { AccountMenu, ViewInAppButton } from '../components/argon/LuditecaAdminNavbar';
import LuditecaSidebar from '../components/argon/LuditecaSidebar';
import { APP_PREVIEW_NAV, buildCmsSidebarGroups } from '../lib/argonRoutes';
import { CMS_ROLES, ROLES, isRole } from '../lib/roles';
import { useAuth } from '../contexts/auth';
import { useCmsTheme } from '../contexts/cmsTheme';

function titleFromPath(pathname) {
  if (pathname.startsWith('/books')) return 'Livros';
  if (pathname.startsWith('/admin/users')) return 'Usuários';
  if (pathname.startsWith('/admin/audit')) return 'Trilha de ações';
  if (pathname.startsWith('/admin/telemetry')) return 'Telemetria';
  if (pathname.startsWith('/admin/activities')) return 'Atividades';
  if (pathname.startsWith('/admin/libras')) return 'Libras';
  if (pathname.startsWith('/admin/puzzle')) return 'Quebra-cabeça';
  if (pathname.startsWith('/admin/coloring')) return 'Pinturas';
  if (pathname.startsWith('/admin')) return 'Painel';
  if (pathname.startsWith('/authors')) return 'Autores';
  if (pathname.startsWith('/categories')) return 'Categorias';
  if (pathname.startsWith('/profile')) return 'Perfil';
  return 'Luditeca';
}

export default function ArgonAdmin({ children }) {
  const mainRef = useRef(null);
  const router = useRouter();
  const { user } = useAuth();
  const { resolved: cmsTheme } = useCmsTheme();

  useEffect(() => {
    document.documentElement.scrollTop = 0;
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [router.pathname]);

  const isAppOnly =
    !isRole(user, CMS_ROLES) || user?.role === ROLES.aluno || user?.role === ROLES.professor;
  const sidebarGroups = isAppOnly
    ? [{ id: 'preview', label: 'Experiência', items: APP_PREVIEW_NAV }]
    : buildCmsSidebarGroups(user);

  return (
    <div className="luditeca-cms-chrome" data-luditeca-theme={cmsTheme}>
      <LuditecaSidebar
        groups={sidebarGroups}
        brandHref={isAppOnly ? '/app' : '/admin'}
        mobileTitle={titleFromPath(router.pathname)}
        mobileActions={
          <>
            <ViewInAppButton compact />
            <ul className="navbar-nav flex-row align-items-center">
              <AccountMenu withTheme showEmail={false} />
            </ul>
          </>
        }
      />
      <div className="main-content" ref={mainRef}>
        <LuditecaAdminNavbar brandText={titleFromPath(router.pathname)} />
        <div className="argon-page-transition" key={router.asPath}>
          {children}
        </div>
        <Container fluid>
          <footer className="footer pt-0 pb-4 luditeca-footer-minimal">
            <div className="text-center">© {new Date().getFullYear()} Luditeca</div>
          </footer>
        </Container>
      </div>
    </div>
  );
}
