import { useCallback, useEffect, useRef } from 'react';
import { MAX_TIMELINE_STEP } from '../../editorConstants';

// Issue 03 — imutabilidade estrutural.
// Antes: cada `patchPage` clonava `pagesV2` inteiro com JSON.parse(JSON.stringify(...));
// num livro com 80 páginas e 5 MB de pagesV2 isso é desperdício enorme em todo o
// drag/edit. Agora trabalhamos por referência: a página afectada é shallow-clonada
// (`draft = { ...oldPage }`), e o snapshot do undo guarda a referência antiga sem
// clonar. As outras páginas mantêm a mesma referência.
//
// Contracto do `patcher`:
//   - Recebe uma cópia rasa da página (`draft`) e pode reescrever as suas keys
//     de topo (`nodes`, `meta`, `background`).
//   - NÃO deve mutar subobjetos compartilhados (ex.: `draft.meta.transition.duration = X`);
//     em vez disso, faça primeiro `draft.meta = { ...draft.meta }` e só depois
//     mexa nos campos. Os patchers actuais já seguem este padrão.

const cloneNode = (() => {
  if (typeof globalThis !== 'undefined' && typeof globalThis.structuredClone === 'function') {
    return (value) => globalThis.structuredClone(value);
  }
  // Fallback para ambientes muito antigos (SSR Node 16-).
  return (value) => JSON.parse(JSON.stringify(value));
})();

export default function useEditorState({
  pagesV2,
  setPagesV2,
  currentPage,
  setCurrentPage,
  selectedNodeId,
  setSelectedNodeId,
  setIsModified,
  ensurePagesV2,
}) {
  const historyRef = useRef({ undo: [], redo: [] });
  const isApplyingHistoryRef = useRef(false);
  const currentPageRef = useRef(0);
  const selectedNodeIdRef = useRef(null);
  const clipboardRef = useRef(null);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  useEffect(() => {
    selectedNodeIdRef.current = selectedNodeId;
  }, [selectedNodeId]);

  const pushUndoSnapshot = useCallback((pageIndex, pageSnapshot) => {
    if (!pageSnapshot) return;
    // Guarda a referência directa: a página antiga já não vai ser mutada,
    // porque o `patchPage` cria sempre um novo `draft` para o patcher.
    historyRef.current.undo.push({ pageIndex, page: pageSnapshot });
    if (historyRef.current.undo.length > 80) {
      historyRef.current.undo.shift();
    }
    historyRef.current.redo = [];
  }, []);

  const patchPage = useCallback((idx, patcher) => {
    setPagesV2((prev) => {
      const base = ensurePagesV2(prev);
      const oldPage = base.pages?.[idx];
      if (!oldPage) return base;
      if (!isApplyingHistoryRef.current) {
        pushUndoSnapshot(idx, oldPage);
      }
      // Shallow clone só da página afectada — as restantes mantêm a referência.
      const draft = { ...oldPage };
      const result = patcher(draft);
      const nextPage = result || draft;
      if (nextPage === oldPage) return base;
      const newPages = base.pages.slice();
      newPages[idx] = nextPage;
      return { ...base, pages: newPages };
    });
    setIsModified(true);
  }, [setPagesV2, ensurePagesV2, pushUndoSnapshot, setIsModified]);

  const patchNode = useCallback((nodeId, patch) => {
    patchPage(currentPage, (p) => {
      p.nodes = (p.nodes || []).map((n) => (String(n.id) === String(nodeId) ? { ...n, ...patch } : n));
      return p;
    });
  }, [currentPage, patchPage]);

  const updateNodeStep = useCallback((nodeId, nextStep) => {
    const safeStep = Math.max(
      0,
      Math.min(
        MAX_TIMELINE_STEP,
        Number.isFinite(Number(nextStep)) ? Math.trunc(Number(nextStep)) : 0,
      ),
    );
    patchNode(nodeId, { step: safeStep });
  }, [patchNode]);

  const deleteNode = useCallback((nodeId) => {
    patchPage(currentPage, (p) => {
      p.nodes = (p.nodes || []).filter((n) => String(n.id) !== String(nodeId));
      return p;
    });
    if (String(selectedNodeId) === String(nodeId)) setSelectedNodeId(null);
  }, [currentPage, patchPage, selectedNodeId, setSelectedNodeId]);

  const duplicateNodeToCurrentPage = useCallback((nodeLike) => {
    if (!nodeLike) return;
    const copy = cloneNode(nodeLike);
    copy.id = String(Date.now());
    if (copy.transform) {
      copy.transform = {
        ...copy.transform,
        x: Number(copy.transform.x || 0) + 24,
        y: Number(copy.transform.y || 0) + 24,
      };
    }
    patchPage(currentPageRef.current, (p) => {
      const maxZ = Math.max(0, ...(p.nodes || []).map((n) => Number(n.zIndex || 0)));
      copy.zIndex = maxZ + 1;
      p.nodes = [...(p.nodes || []), copy];
      return p;
    });
    setSelectedNodeId(copy.id);
  }, [patchPage, setSelectedNodeId]);

  const addPage = useCallback((metaPatch = {}) => {
    setPagesV2((prev) => {
      const base = ensurePagesV2(prev);
      const baseMeta =
        metaPatch && typeof metaPatch === 'object' && Object.keys(metaPatch).length
          ? { orientation: 'landscape', ...metaPatch }
          : { orientation: 'landscape' };
      const newPage = {
        id: String(Date.now()),
        background: null,
        nodes: [],
        meta: baseMeta,
      };
      return { ...base, pages: [...(base.pages || []), newPage] };
    });
    setCurrentPage((v) => v + 1);
    setIsModified(true);
  }, [setPagesV2, ensurePagesV2, setCurrentPage, setIsModified]);

  const reorderPages = useCallback((fromIndex, toIndex) => {
    setPagesV2((prev) => {
      const base = ensurePagesV2(prev);
      if (!Array.isArray(base.pages) || base.pages.length < 2) return base;
      const from = Math.max(0, Math.min(base.pages.length - 1, Math.trunc(Number(fromIndex))));
      const to = Math.max(0, Math.min(base.pages.length - 1, Math.trunc(Number(toIndex))));
      if (from === to) return base;
      const newPages = base.pages.slice();
      const [moved] = newPages.splice(from, 1);
      newPages.splice(to, 0, moved);
      const newIdx = newPages.findIndex((p) => p.id === moved.id);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          if (newIdx >= 0) setCurrentPage(newIdx);
        });
      } else if (newIdx >= 0) {
        setCurrentPage(newIdx);
      }
      return { ...base, pages: newPages };
    });
    setIsModified(true);
  }, [setPagesV2, ensurePagesV2, setCurrentPage, setIsModified]);

  const deletePage = useCallback(() => {
    setPagesV2((prev) => {
      const base = ensurePagesV2(prev);
      if (!Array.isArray(base.pages) || base.pages.length <= 1) return base;
      const newPages = base.pages.slice();
      newPages.splice(currentPage, 1);
      return { ...base, pages: newPages };
    });
    setCurrentPage((v) => Math.max(0, v - 1));
    setSelectedNodeId(null);
    setIsModified(true);
  }, [setPagesV2, ensurePagesV2, currentPage, setCurrentPage, setSelectedNodeId, setIsModified]);

  const applyHistoryEntry = useCallback((entry, toKey) => {
    setPagesV2((prev) => {
      const base = ensurePagesV2(prev);
      const oldPage = base.pages?.[entry.pageIndex];
      if (!oldPage) return base;
      // Empurra a referência actual para a outra pilha (sem clone).
      historyRef.current[toKey].push({ pageIndex: entry.pageIndex, page: oldPage });
      if (historyRef.current[toKey].length > 80) {
        historyRef.current[toKey].shift();
      }
      isApplyingHistoryRef.current = true;
      // Restaura a referência guardada no entry — fica imutável até ao próximo
      // patchPage, que cria um draft separado e não toca nesta referência.
      const newPages = base.pages.slice();
      newPages[entry.pageIndex] = entry.page;
      return { ...base, pages: newPages };
    });
    setCurrentPage(entry.pageIndex);
    setSelectedNodeId(null);
    setIsModified(true);
    Promise.resolve().then(() => {
      isApplyingHistoryRef.current = false;
    });
  }, [setPagesV2, ensurePagesV2, setCurrentPage, setSelectedNodeId, setIsModified]);

  const undo = useCallback(() => {
    const entry = historyRef.current.undo.pop();
    if (!entry) return false;
    applyHistoryEntry(entry, 'redo');
    return true;
  }, [applyHistoryEntry]);

  const redo = useCallback(() => {
    const entry = historyRef.current.redo.pop();
    if (!entry) return false;
    applyHistoryEntry(entry, 'undo');
    return true;
  }, [applyHistoryEntry]);

  return {
    historyRef,
    isApplyingHistoryRef,
    currentPageRef,
    selectedNodeIdRef,
    clipboardRef,
    pushUndoSnapshot,
    patchPage,
    patchNode,
    updateNodeStep,
    deleteNode,
    duplicateNodeToCurrentPage,
    addPage,
    reorderPages,
    deletePage,
    undo,
    redo,
  };
}
