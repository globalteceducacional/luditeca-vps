import { Fragment } from 'react';
import { DropdownItem, DropdownMenu, DropdownToggle, UncontrolledDropdown } from 'reactstrap';

/**
 * Menu «⋯» de uma linha de tabela.
 * @param {{
 *   label: string,
 *   items: ({ label: string, icon?: string, onClick: () => void, danger?: boolean, disabled?: boolean, title?: string } | 'divider' | null | false)[],
 *   disabled?: boolean,
 * }} props
 */
export default function RowActionsMenu({ label, items, disabled = false }) {
  const visible = items.filter(Boolean);
  return (
    <UncontrolledDropdown className="luditeca-actions-menu d-inline-block">
      <DropdownToggle
        tag="button"
        type="button"
        className="btn btn-sm btn-icon-only luditeca-actions-toggle"
        disabled={disabled}
        aria-label={label}
        title="Ações"
      >
        <i className="fas fa-ellipsis-h" aria-hidden="true" />
      </DropdownToggle>
      <DropdownMenu right className="dropdown-menu-arrow">
        {visible.map((item, i) =>
          item === 'divider' ? (
            <DropdownItem key={`d${i}`} divider />
          ) : (
            <Fragment key={item.label}>
              <DropdownItem
                className={item.danger ? 'text-danger' : undefined}
                disabled={item.disabled}
                title={item.title}
                onClick={item.onClick}
              >
                {item.icon ? <i className={item.icon} aria-hidden="true" /> : null} {item.label}
              </DropdownItem>
            </Fragment>
          ),
        )}
      </DropdownMenu>
    </UncontrolledDropdown>
  );
}
