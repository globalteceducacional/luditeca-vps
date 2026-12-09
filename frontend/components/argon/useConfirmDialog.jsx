import { useCallback, useEffect, useRef, useState } from 'react';
import LuditecaButton from './LuditecaButton';
import LuditecaModal from './LuditecaModal';

/**
 * Confirmação com o modal do CMS (em vez de `window.confirm`).
 *
 *   const { confirm, confirmDialog } = useConfirmDialog();
 *   if (!(await confirm({ title, message, confirmLabel, danger }))) return;
 *   ...
 *   return <>{confirmDialog}...</>;
 *
 * Fechar com Esc, clique fora ou «Cancelar» resolve `false`.
 *
 * `requireText`: o botão só fica ativo depois de a pessoa digitar exatamente esse
 * texto (ex.: o e-mail da conta a excluir).
 */
export default function useConfirmDialog() {
  const [request, setRequest] = useState(null);
  const [typed, setTyped] = useState('');
  const resolverRef = useRef(null);

  const settle = useCallback((answer) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    resolve?.(answer);
  }, []);

  const confirm = useCallback((options) => {
    // Um pedido pendente que é substituído conta como cancelado.
    resolverRef.current?.(false);
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setTyped('');
      setRequest(options || {});
    });
  }, []);

  useEffect(() => () => resolverRef.current?.(false), []);

  const needsText = typeof request?.requireText === 'string' && request.requireText.length > 0;
  const textOk = !needsText || typed.trim() === request.requireText;

  const confirmDialog = (
    <LuditecaModal
      isOpen={request != null}
      toggle={() => settle(false)}
      // Acima de outros modais (ex.: confirmar dentro do modal «Editar usuário»).
      zIndex={1070}
      title={request?.title ?? 'Confirmar'}
      footer={
        <>
          <LuditecaButton variant="link" type="button" onClick={() => settle(false)}>
            {request?.cancelLabel ?? 'Cancelar'}
          </LuditecaButton>
          <LuditecaButton
            variant={request?.danger ? 'danger' : 'primary'}
            type="button"
            autoFocus={!needsText}
            disabled={!textOk}
            onClick={() => settle(true)}
          >
            {request?.confirmLabel ?? 'Confirmar'}
          </LuditecaButton>
        </>
      }
    >
      {typeof request?.message === 'string' ? <p className="mb-0">{request.message}</p> : request?.message}
      {needsText ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (textOk) settle(true);
          }}
        >
          <label htmlFor="luditeca-confirm-text" className="form-control-label text-sm">
            Para confirmar, digite <strong>{request.requireText}</strong>
          </label>
          <input
            id="luditeca-confirm-text"
            className="form-control luditeca-form-control"
            autoComplete="off"
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </form>
      ) : null}
    </LuditecaModal>
  );

  return { confirm, confirmDialog };
}
