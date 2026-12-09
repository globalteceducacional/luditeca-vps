import { useRouter } from 'next/router';
import {
  DropdownItem,
  DropdownMenu,
  DropdownToggle,
  Nav,
  Navbar,
  Container,
  UncontrolledDropdown,
} from 'reactstrap';
import { useAuth } from '../../contexts/auth';
import { useCmsTheme } from '../../contexts/cmsTheme';
import { CMS_THEME_MODE_LABELS } from '../../lib/cmsTheme';
import { CMS_ROLES, ROLE_LABELS, isRole } from '../../lib/roles';
import LuditecaThemeToggle from './LuditecaThemeToggle';

/** Botão «Ver no app» (só para quem edita conteúdo). */
export function ViewInAppButton({ compact = false }) {
  const router = useRouter();
  const { user } = useAuth();
  if (!isRole(user, CMS_ROLES)) return null;
  return (
    <a
      href="/app"
      className="btn btn-sm btn-outline-primary luditeca-navbar-app-link"
      onClick={(e) => {
        e.preventDefault();
        router.push('/app');
      }}
      title="Ver como a app infantil mostra o conteúdo"
      aria-label="Ver no app"
    >
      <i className="ni ni-button-play" aria-hidden="true" />
      {compact ? null : <span className="d-none d-md-inline ml-1">Ver no app</span>}
    </a>
  );
}

/**
 * Menu do avatar: conta, perfil e sair. Com `withTheme`, inclui a escolha de tema
 * (no celular não há espaço para o seletor separado).
 */
export function AccountMenu({ withTheme = false, showEmail = true }) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { mode, setMode } = useCmsTheme();

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      router.push('/login');
    }
  };

  return (
    <UncontrolledDropdown nav inNavbar className="luditeca-account-menu">
      <DropdownToggle className="pr-0" nav caret={showEmail} aria-label="Menu da conta">
        <span className="avatar avatar-sm rounded-circle bg-white text-default d-inline-flex align-items-center justify-content-center">
          {(user?.name || user?.email || 'U').charAt(0).toUpperCase()}
        </span>
        {showEmail ? (
          <span className="ml-2 text-sm text-white d-none d-lg-inline">{user?.email || 'Usuário'}</span>
        ) : null}
      </DropdownToggle>
      <DropdownMenu className="dropdown-menu-arrow" right>
        <DropdownItem header className="text-overflow m-0">
          <span className="d-block text-truncate">{user?.email}</span>
          <small className="text-muted">{ROLE_LABELS[user?.role] || user?.role || '—'}</small>
        </DropdownItem>
        <DropdownItem onClick={() => router.push('/profile')}>Perfil</DropdownItem>
        {withTheme ? (
          <>
            <DropdownItem divider />
            <DropdownItem header className="text-uppercase small">
              Tema do painel
            </DropdownItem>
            {['light', 'dark', 'system'].map((key) => (
              <DropdownItem key={key} active={mode === key} onClick={() => setMode(key)}>
                {CMS_THEME_MODE_LABELS[key]}
              </DropdownItem>
            ))}
          </>
        ) : null}
        <DropdownItem divider />
        <DropdownItem onClick={handleLogout}>Sair</DropdownItem>
      </DropdownMenu>
    </UncontrolledDropdown>
  );
}

/** Barra superior (desktop/tablet). No celular a barra fica dentro da sidebar. */
export default function LuditecaAdminNavbar({ brandText = 'Luditeca' }) {
  return (
    <Navbar
      className="navbar-top navbar-light luditeca-navbar-top border-bottom d-none d-md-flex"
      expand="md"
      id="navbar-main"
    >
      <Container fluid className="d-flex align-items-center flex-wrap">
        <span className="h4 mb-0 text-white text-uppercase luditeca-navbar-title">{brandText}</span>
        <Nav className="align-items-center ml-auto flex-row" navbar>
          <span className="mr-2">
            <ViewInAppButton />
          </span>
          <LuditecaThemeToggle className="mr-2" />
          <AccountMenu />
        </Nav>
      </Container>
    </Navbar>
  );
}
