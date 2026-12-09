import { BOOK_TYPE_FLOW_STEPS } from '../../../lib/bookTypes';

/** Indicador de etapas: número (ou ✓ quando concluída), rótulo legível e linha de progresso. */
export default function BookTypeFlowSteps({ currentStep }) {
  return (
    <ol className="luditeca-stepper" aria-label="Etapas">
      {BOOK_TYPE_FLOW_STEPS.map((step, i) => {
        const state = currentStep === i ? 'current' : currentStep > i ? 'done' : 'todo';
        return (
          <li
            key={step.id}
            className={`luditeca-stepper-item is-${state}`}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="luditeca-stepper-dot" aria-hidden="true">
              {state === 'done' ? <i className="fas fa-check" /> : i + 1}
            </span>
            <span className="luditeca-stepper-label">
              <span className="sr-only">
                Etapa {i + 1} de {BOOK_TYPE_FLOW_STEPS.length}
                {state === 'done' ? ' (concluída)' : ''}:{' '}
              </span>
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
