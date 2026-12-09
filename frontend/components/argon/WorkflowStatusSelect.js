import classNames from 'classnames';
import { Input } from 'reactstrap';

export const WORKFLOW_OPTIONS = [
  { value: 'draft', label: 'Rascunho' },
  { value: 'review', label: 'Revisão' },
  { value: 'published', label: 'Publicado' },
  { value: 'archived', label: 'Arquivado' },
];

export const WORKFLOW_LABEL = Object.fromEntries(
  WORKFLOW_OPTIONS.map((o) => [o.value, o.label]),
);

export function workflowBadgeColor(status) {
  switch (status) {
    case 'published':
      return 'success';
    case 'review':
      return 'warning';
    case 'archived':
      return 'secondary';
    default:
      return 'info';
  }
}

/**
 * Texto do diálogo de confirmação ao mudar o estado de um livro numa lista
 * (onde a mudança grava na hora). Sair de «Publicado» ou arquivar é destrutivo:
 * o livro some da app das crianças.
 */
export function describeWorkflowChange(from, to, bookTitle) {
  const prev = from || 'draft';
  const name = bookTitle ? `«${bookTitle}»` : 'este livro';
  const label = WORKFLOW_LABEL[to] || to;

  if (to === 'published') {
    return {
      title: 'Publicar livro?',
      message: `${name} vai ficar visível para os alunos na app.`,
      confirmLabel: 'Publicar',
      danger: false,
    };
  }
  if (prev === 'published') {
    return {
      title: 'Despublicar livro?',
      message: `${name} deixa de aparecer na app das crianças e passa para «${label}».`,
      confirmLabel: to === 'archived' ? 'Arquivar' : 'Despublicar',
      danger: true,
    };
  }
  if (to === 'archived') {
    return {
      title: 'Arquivar livro?',
      message: `${name} passa para «${label}».`,
      confirmLabel: 'Arquivar',
      danger: true,
    };
  }
  return {
    title: 'Mudar estado?',
    message: `${name} passa de «${WORKFLOW_LABEL[prev] || prev}» para «${label}».`,
    confirmLabel: 'Mudar estado',
    danger: false,
  };
}

export default function WorkflowStatusSelect({
  value,
  onChange,
  disabled,
  size = 'sm',
  className = '',
}) {
  return (
    <Input
      type="select"
      bsSize={size}
      value={value || 'draft'}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={classNames('luditeca-form-control', className)}
    >
      {WORKFLOW_OPTIONS.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Input>
  );
}
