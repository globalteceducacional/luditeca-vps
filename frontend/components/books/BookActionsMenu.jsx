import { DropdownItem, DropdownMenu, DropdownToggle, UncontrolledDropdown } from 'reactstrap';

/** Ações de status oferecidas a partir do status atual. */
export const STATUS_ACTIONS = [
  { to: 'published', label: 'Publicar', icon: 'ni ni-send' },
  { to: 'review', label: 'Mandar para revisão', icon: 'ni ni-check-bold' },
  { to: 'draft', label: 'Voltar para rascunho', icon: 'ni ni-ruler-pencil' },
  { to: 'archived', label: 'Arquivar', icon: 'ni ni-archive-2' },
];

export function statusActionsFor(current) {
  return STATUS_ACTIONS.filter((a) => a.to !== current);
}

/**
 * Menu «⋯» de um livro: editar, mudar status e excluir.
 * As confirmações ficam a cargo de quem chama (`onStatus`, `onDelete`).
 */
export default function BookActionsMenu({ book, disabled, onEdit, onStatus, onDelete, right = true }) {
  return (
    <UncontrolledDropdown className="luditeca-actions-menu">
      <DropdownToggle
        tag="button"
        type="button"
        className="btn btn-sm btn-icon-only luditeca-actions-toggle"
        disabled={disabled}
        aria-label={`Ações para «${book.title || 'livro'}»`}
        title="Ações"
      >
        <i className="fas fa-ellipsis-h" aria-hidden="true" />
      </DropdownToggle>
      <DropdownMenu right={right} className="dropdown-menu-arrow">
        <DropdownItem onClick={onEdit}>
          <i className="ni ni-settings-gear-65" aria-hidden="true" /> Editar
        </DropdownItem>
        <DropdownItem divider />
        {statusActionsFor(book.workflow_status).map((a) => (
          <DropdownItem key={a.to} onClick={() => onStatus(a.to)}>
            <i className={a.icon} aria-hidden="true" /> {a.label}
          </DropdownItem>
        ))}
        <DropdownItem divider />
        <DropdownItem className="text-danger" onClick={onDelete}>
          <i className="ni ni-fat-remove" aria-hidden="true" /> Excluir…
        </DropdownItem>
      </DropdownMenu>
    </UncontrolledDropdown>
  );
}
