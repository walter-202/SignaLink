"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Feedback } from "@/components/ui/Feedback";
import { usePathname } from "next/navigation";
import { readScope, workspaceRequest } from "./infrastructure/workspace-repository";
import { useAttentionStore } from "@/features/attention/application/attention-store";
import { canOpen, type Snapshot } from "./types";
import "./enterprise.css";

type Context = {
  data: Snapshot | null;
  userId: string;
  busy: boolean;
  ready: boolean;
  unavailable: boolean;
  failed: boolean;
  refresh: () => Promise<void>;
  save: (action: string, payload: object) => Promise<boolean>;
  notice: string;
  error: string;
};
// Standalone demos and the existing component tests have no institutional session.
const enterprise = createContext<Context>({
  data: null,
  userId: "",
  busy: false,
  ready: true,
  unavailable: false,
  failed: false,
  refresh: async () => {},
  save: async () => false,
  notice: "",
  error: "",
});
export const useEnterprise = () => useContext(enterprise);

function explain(message: string) {
  if (/atención activa|antes de reasignar/i.test(message))
    return "Finaliza la atención en curso antes de cambiar la asignación.";
  if (/stale|conflict|revision|otra persona actualizó/i.test(message))
    return "Otra persona actualizó la organización. Actualiza los datos antes de volver a guardar.";
  if (/duplicate|unique|already|exists|duplicad/i.test(message))
    return "El nombre o la asignación ya existe. Revisa los datos.";
  if (/branch.*(use|member|active)|linked|depend/i.test(message))
    return "Revisa los usuarios y recursos vinculados a la sucursal antes de cambiarla.";
  if (/member|staff|user|cuenta/i.test(message))
    return "Revisa la cuenta, su habilitación y la sucursal asignada.";
  if (/denied|forbidden|permission|unauthorized/i.test(message))
    return "Tu cuenta no está autorizada para esta acción. Confirma los permisos con tu responsable.";
  return "No se pudo guardar. Revisa los campos, los permisos y la conexión. Comprueba el resultado antes de repetir.";
}

// The attention store survives client-side navigation and changes of assignment.
let attentionScope = "";
function checkScope(userId: string, next: Snapshot | null) {
  const key = [userId, next?.organization.id, next?.branchId, next?.role].join("/");
  if (attentionScope && attentionScope !== key) {
    useAttentionStore.setState(useAttentionStore.getInitialState(), true);
    try {
      sessionStorage.removeItem("signalink.active-reference");
    } catch {
      /* private browser */
    }
  }
  attentionScope = key;
}

export function EnterpriseProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const path = usePathname();
  const scope = readScope(path);
  const [loaded, setLoaded] = useState<string>();
  const key = userId + "/" + scope;
  const [data, setData] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = loaded === key;
  const [notice, tell] = useState(""),
    [error, warn] = useState("");
  const [unavailable, missing] = useState(false);
  const [readError, fail] = useState(false);
  const sequence = useRef(0),
    saving = useRef(false);
  const run = useCallback(
    async (action: string, payload: object) => {
      if (saving.current) return false;
      const reading = action === "read";
      const id = ++sequence.current;
      saving.current = !reading;
      setBusy(true);
      warn("");
      tell("");
      try {
        const result = await workspaceRequest(action, payload);
        if (id !== sequence.current) return false;
        if (result.error) {
          if (reading && ["PGRST202", "42883"].includes(result.error.code)) {
            checkScope(userId, null);
            setData(null);
            missing(true);
            fail(false);
            return false;
          }
          throw new Error(result.error.message);
        }
        const next = result.data as Snapshot | null;
        if ((next && next.userId !== userId) || (!next && !reading)) throw new Error("Session");
        checkScope(userId, next);
        setData(next);
        missing(false);
        fail(false);
        if (!reading)
          tell(
            (
              {
                setup: "Organización creada.",
                request: "Solicitud enviada.",
                resolve: "Solicitud resuelta.",
                member: "Asignación guardada.",
                catalog: "Catálogo actualizado.",
                branch: "Sucursal guardada.",
              } as Record<string, string>
            )[action] ?? "Cambios guardados.",
          );
        return true;
      } catch (e) {
        if (id !== sequence.current) return false;
        if (reading) {
          setData(null);
          fail(true);
        } else warn(explain(e instanceof Error ? e.message : ""));
        return false;
      } finally {
        if (id === sequence.current) {
          setBusy(false);
          setLoaded(key);
          saving.current = false;
        }
      }
    },
    [userId, key],
  );
  const refresh = useCallback(async () => {
    await run("read", { scope });
  }, [run, scope]);
  const deferred = useRef(false);
  useEffect(() => {
    deferred.current = saving.current;
    if (!deferred.current) void refresh();
  }, [refresh, path]);
  useEffect(() => {
    if (!busy && deferred.current) {
      deferred.current = false;
      void refresh();
    }
  }, [busy, refresh]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => tell(""), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const save = useCallback(
    (action: string, payload: object) => run(action, { ...payload, revision: data?.revision ?? 0 }),
    [run, data?.revision],
  );
  return (
    <enterprise.Provider
      value={{ data, userId, busy, ready, failed: readError, unavailable, refresh, save, error, notice }}
    >
      {children}
      {error && (
        <div className="ent-toast ent-error" role="alert">
          {error}
          {error && <button onClick={() => void refresh()}>Actualizar</button>}
          <button
            aria-label="Cerrar aviso"
            onClick={() => {
              warn("");
              tell("");
            }}
          >
            ×
          </button>
        </div>
      )}
      {readError && (
        <div role="alert" className="ent-toast ent-error">
          No se pudo confirmar la organización. <button onClick={() => void refresh()}>Reintentar</button>
        </div>
      )}
    </enterprise.Provider>
  );
}

export function EnterpriseGate({ children }: { children: ReactNode }) {
  const { data, ready, failed, unavailable, refresh } = useEnterprise();
  const path = usePathname();
  if (!ready) return <Feedback kind="loading">Comprobando acceso…</Feedback>;
  if (failed)
    return (
      <Feedback kind="error">
        Acceso institucional sin verificar. Comprueba tu conexión y tus permisos.
      </Feedback>
    );
  if (!canOpen(path, data?.role))
    return (
      <section className="ent-panel">
        <h1>Sección restringida</h1>
        <p>Revisa tu función y la sucursal con el responsable de tu institución.</p>
        <a href="/inicio">Volver al inicio</a>
      </section>
    );
  if (!data && path === "/inicio" && unavailable)
    return (
      <section className="ent-panel">
        <h1>Instalación pendiente</h1>
        <p>
          El módulo institucional necesita la migración de la base de datos. Las funciones individuales siguen
          disponibles.
        </p>
        <button onClick={() => void refresh()}>Comprobar otra vez</button>{" "}
        <a href="/atender">Ir a Atención</a>
      </section>
    );
  return children;
}
