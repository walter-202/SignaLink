import { useEffect, useRef, useState, useMemo } from "react";
import { enqueue, cancelJob, loadHistory } from "../infrastructure/training-repository";
import { save, filename } from "../infrastructure/neural-files";
import { verifiedModel } from "../training-inference";
import { readiness, pageSize, type Parent, type Job, type Dataset } from "../domain/neural";

export function useTrainingJobs(data: Dataset, pilotBlocked: boolean) {
  const submitting = useRef(false);
  const [epochs, setEpochs] = useState("10");
  const [parents, setParents] = useState<Parent[]>([]);
  const [parentId, setParentId] = useState("");
  const [memory, setMemory] = useState("all");
  const [limit, setLimit] = useState("8");
  const [parentError, setParentError] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [cursor, go] = useState({ page: 0 });
  const [selected, choose] = useState("");
  const [busy, lock] = useState(false);
  const [loading, load] = useState(true);
  const [warning, warn] = useState("");
  const [notice, tell] = useState("");
  const [ready, setReady] = useState(false);
  const live = useRef(false);
  const { page } = cursor;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    async function read() {
      load(true);
      warn("");
      setReady(false);
      try {
        const {
          rows,
          parents: baseRows,
          parentError: failed,
        } = await loadHistory({ version: data.version, synthetic: data.synthetic }, page);
        if (!current) return;
        setParents(baseRows);
        setParentError(failed);
        setJobs(rows);
        setReady(true);
        choose((id) => (rows.slice(0, pageSize).some((j) => j.id === id) ? id : (rows[0]?.id ?? "")));
      } catch {
        if (current) {
          setJobs([]);
          warn("No se pudo consultar el historial. Vuelve a actualizar.");
        }
      } finally {
        if (current) load(false);
      }
    }
    void read();
    return () => {
      current = false;
    };
  }, [cursor, page, data.version, data.synthetic]);

  const job = jobs.find((j) => j.id === selected);
  const active = jobs.some((j) => j.status === "running" || j.status === "queued");
  const reason = useMemo(() => readiness(data), [data]);
  const valid = Number.isInteger(+epochs) && +epochs >= 1 && +epochs <= 30;
  const disabled = busy || loading;
  const missingParent = !!parentId && !parents.some((p) => p.id === parentId);
  const replay = !!parentId && memory === "replay";
  const validLimit = !replay || (Number.isInteger(+limit) && +limit >= 1 && +limit <= 64);
  const blocked =
    pilotBlocked ||
    !validLimit ||
    disabled ||
    !ready ||
    !!reason ||
    !valid ||
    active ||
    page > 0 ||
    missingParent;
  function refresh(next = page) {
    load(true);
    tell("");
    go({ page: next });
  }
  async function action(kind: "queue" | "cancel" | "download") {
    if (disabled || !ready || submitting.current || (kind === "queue" && blocked)) return;
    submitting.current = true;
    lock(true);
    warn("");
    tell("");
    try {
      if (kind === "download") {
        if (!job || job.status !== "succeeded" || !job.model_sha256) return;
        const blob = await verifiedModel(job);
        if (live.current) {
          save(blob, filename(job) + ".onnx");
          tell("ONNX verificado con SHA-256.");
        }
        return;
      }
      if (kind === "cancel") {
        if (!job || !["queued", "running"].includes(job.status)) return;
        await cancelJob(job.id);
      } else {
        const id = await enqueue({
          version: data.version,
          epochs: +epochs,
          parentId,
          limit: replay ? +limit : undefined,
        });
        if (live.current) choose(id);
      }
      if (live.current) refresh(0);
    } catch {
      if (live.current)
        warn(
          kind === "download"
            ? "No se pudo verificar el ONNX. Se bloqueó la descarga."
            : kind === "queue" && parentId
              ? "No se pudo iniciar el entrenamiento incremental. Actualiza las revisiones y comprueba que el dataset incluya las señas de la base y mantenga la separación de participantes."
              : "Actualiza el historial antes de reintentar. Revisa los permisos y si ya hay un trabajo activo en otra versión.",
        );
    } finally {
      submitting.current = false;
      if (live.current) lock(false);
    }
  }
  function clearMessages() {
    warn("");
    tell("");
  }
  return {
    plan: {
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
      selectParent(id: string) {
        setParentId(id);
        setMemory("all");
        clearMessages();
      },
      selectMemory(mode: string) {
        setMemory(mode);
        clearMessages();
      },
      enqueue: () => action("queue"),
    },
    jobs,
    page,
    selected,
    loading,
    warning,
    notice,
    ready,
    job,
    disabled,
    refresh,
    action,
    selectJob(id: string) {
      choose(id);
      clearMessages();
    },
  };
}
export type TrainingPlanState = ReturnType<typeof useTrainingJobs>["plan"];
