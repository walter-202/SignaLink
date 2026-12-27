import type { TrainingPlanState } from "../application/useTrainingJobs";
export function TrainingPlan({ plan }: { plan: TrainingPlanState }) {
  const {
    epochs,
    setEpochs,
    parents,
    parentId,
    memory,
    limit,
    setLimit,
    parentError,
    active,
    reason,
    valid,
    missingParent,
    replay,
    validLimit,
    blocked,
    disabled,
    ready,
    selectParent,
    selectMemory,
    enqueue,
  } = plan;
  return (
    <>
      {" "}
      <div className="nn-form">
        <label className="nn-base">
          Pesos iniciales
          <select
            aria-label="Pesos iniciales"
            disabled={disabled || !ready}
            value={parentId}
            onChange={(e) => selectParent(e.target.value)}
          >
            <option value="">Desde cero</option>
            {missingParent && (
              <option disabled value={parentId}>
                Base no disponible
              </option>
            )}
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                Revisión {p.revision} · Dataset v{p.version}
              </option>
            ))}
          </select>
        </label>
        {parentId && (
          <label className="nn-sampling">
            Tomas anteriores
            <select
              aria-label="Tomas anteriores"
              value={memory}
              disabled={disabled || missingParent}
              onChange={(e) => selectMemory(e.target.value)}
            >
              <option value="all">Todas</option>
              <option value="replay">Memoria representativa</option>
            </select>
          </label>
        )}
        {replay && (
          <label className="nn-quota">
            Presupuesto por seña
            <input
              type="number"
              min={1}
              max={64}
              step={1}
              value={limit}
              aria-invalid={!validLimit}
              disabled={disabled || missingParent}
              onChange={(e) => setLimit(e.target.value)}
            />
          </label>
        )}
        <label>
          Épocas
          <input
            type="number"
            min={1}
            max={30}
            step={1}
            disabled={disabled}
            value={epochs}
            aria-invalid={!valid}
            onChange={(e) => setEpochs(e.target.value)}
          />
        </label>
        <button className="primary" disabled={blocked} onClick={() => enqueue()}>
          Poner en cola
        </button>
      </div>
      {ready && (
        <p className="nn-plan-status" aria-live="polite">
          <b>{!parentId ? "Desde cero" : replay ? "Incremental con memoria" : "Incremental"}</b>
          {valid && (
            <>
              {" "}
              · {epochs} {+epochs === 1 ? "época" : "épocas"}
            </>
          )}
          {replay && validLimit && <> · {limit} por seña</>}
          {active && " · Hay un trabajo activo. Actualiza para ver el progreso."}
        </p>
      )}
      {ready &&
        (parentError ? (
          <p role="alert">No se pudieron consultar las revisiones base. Actualiza los trabajos.</p>
        ) : missingParent ? (
          <p role="alert">La revisión base ya no está disponible. Elige otra opción.</p>
        ) : replay ? (
          <p>
            El presupuesto fija el total de tomas anteriores. Con un diagnóstico de validación compatible se
            reparte según la dificultad de cada seña. Sin él se usa el mismo límite por seña. Se incluyen
            todas las tomas nuevas, de validación y de prueba.
          </p>
        ) : parentId ? (
          <p>
            Entrenamiento incremental · Incluye las señas anteriores y las nuevas. Cada participante debe
            seguir en su grupo original.
          </p>
        ) : !parents.length ? (
          <p>Para reutilizar pesos necesitas una revisión compatible de un dataset anterior.</p>
        ) : parents.length === 100 ? (
          <p>Se muestran las 100 revisiones base más recientes.</p>
        ) : null)}
      {reason && <p>{reason}</p>}
      {!validLimit && <p role="alert">Elige de 1 a 64 tomas por seña, en números enteros.</p>}
      {!valid && <p role="alert">Elige un número entero de 1 a 30.</p>}
    </>
  );
}
