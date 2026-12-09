import { useRouter } from 'next/router';
import { Nav, Navbar, NavbarBrand, NavItem, NavLink } from 'reactstrap';
import { useCallback, useEffect, useState } from 'react';

function NavRouteItem({ route, active, onNavigate }) {
  return (
    <NavItem active={active} className="luditeca-sidenav-item">
      <NavLink
        href={route.path}
        active={active}
        className="d-flex align-items-center rounded luditeca-sidenav-link"
        onClick={(e) => {
          e.preventDefault();
          onNavigate(route.path);
        }}
      >
        <span className="luditeca-sidenav-icon mr-3" aria-hidden="true">
          <i className={route.icon} />
        </span>
        <span className="nav-link-text">{route.name}</span>
      </NavLink>
    </NavItem>
  );
}

/**
 * @param {{ routes?: object[], groups?: { id: string, label: string, items: object[] }[], brandHref?: string, brandLabel?: string }} props
 */
export default function LuditecaSidebar({
  routes = [],
  groups = null,
  brandHref = '/admin',
  brandLabel = 'Luditeca',
  mobileTitle = null,
  mobileActions = null,
}) {
  const router = useRouter();
  // Fechado por padrão: no desktop o Bootstrap mostra o menu sempre (navbar-expand-md).
  const [collapseOpen, setCollapseOpen] = useState(false);

  const closeOnMobile = useCallback(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767.98px)').matches) {
      setCollapseOpen(false);
    }
  }, []);

  // Esc fecha o menu aberto no celular.
  useEffect(() => {
    if (!collapseOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setCollapseOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [collapseOpen]);

  const isActive = (path) => {
    // «/admin» é o painel; as subpáginas têm item próprio.
    if (path === '/admin') return router.pathname === '/admin';
    return router.pathname === path || router.pathname.startsWith(`${path}/`);
  };

  const onNavigate = (path) => {
    router.push(path);
    closeOnMobile();
  };

  const navGroups =
    groups && groups.length > 0
      ? groups
      : [{ id: 'default', label: null, items: routes }];

  return (
    <Navbar
      className="navbar-vertical fixed-left navbar-expand-md navbar-light bg-white luditeca-sidenav"
      expand="md"
      id="sidenav-main"
    >
      <div className="container-fluid">
        <button
          className="navbar-toggler"
          type="button"
          onClick={() => setCollapseOpen(!collapseOpen)}
          aria-label={collapseOpen ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={collapseOpen}
          aria-controls="luditeca-sidenav-collapse"
        >
          <span className="navbar-toggler-icon" />
        </button>
        {mobileTitle ? <span className="luditeca-sidenav-mobile-title d-md-none">{mobileTitle}</span> : null}
        {mobileActions ? <div className="luditeca-sidenav-mobile-actions d-md-none">{mobileActions}</div> : null}
        <div className="luditeca-sidenav-brand border-bottom pb-3 mb-3 d-none d-md-block">
          <NavbarBrand
            href={brandHref}
            className="pt-0 mr-0"
            onClick={(e) => {
              e.preventDefault();
              router.push(brandHref);
            }}
          >
            <span className="h3 mb-0 font-weight-bold text-primary">{brandLabel}</span>
            <small className="d-block text-muted font-weight-normal mt-1 small">Painel editorial</small>
          </NavbarBrand>
        </div>
        <div
          id="luditeca-sidenav-collapse"
          className={`navbar-collapse collapse ${collapseOpen ? 'show' : ''}`.trim()}
        >
          <Nav navbar className="flex-column luditeca-sidenav-nav">
            {navGroups.map((group) => (
              <div key={group.id} className="luditeca-sidenav-group">
                {group.label ? (
                  <span className="luditeca-sidenav-section-label">{group.label}</span>
                ) : null}
                {group.items.map((route) => (
                  <NavRouteItem
                    key={route.path}
                    route={route}
                    active={isActive(route.path)}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            ))}
          </Nav>
        </div>
      </div>
    </Navbar>
  );
}
