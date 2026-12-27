"use client";
import { useState } from "react";
import "./server-probe.css";

const errors: Record<string, string> = {
  disabled: "El servidor de prueba no está configurado.",
  busy: "Servidor ocupado. Vuelve a intentarlo en unos segundos.",
  forbidden: "Ya no tienes acceso. Vuelve a iniciar sesión.",
  mismatch: "La versión del modelo no coincide con la autorizada.",
  offline: "No se pudo completar la prueba. Atención sigue disponible en modo local.",
};

export default function ServerProbe({ reviewer, studio, unavailable }: {
  reviewer: boolean; studio: boolean; unavailable: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, show] = useState("");
  async function test() {
    setBusy(true);
    show("");
    try {
      const start = performance.now();
      const res = await fetch("/api/laboratorio/inferencia", {
        method: "POST", headers: { "X-SignaLink-Probe": "1" },
        signal: AbortSignal.timeout(9000), cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) return show(errors[data.error] ?? errors.offline);
      show([data.model, data.classes + " clases", "CPU", data.inferenceMs + " ms de inferencia",
        Math.round(performance.now() - start) + " ms en total"].join(" · "));
    } catch {
      show(errors.offline);
    } finally {
      setBusy(false);
    }
  }
  return <section className="server-probe">
    <small>Administración · Solo lectura</small>
    <h2>Accesos y recursos</h2>
    <p>{unavailable ? "Permisos de estudio sin verificar." : reviewer ? "Puedes grabar, revisar y probar el servidor." :
      studio ? "Puedes grabar y comprobar tus tomas." : "Puedes comparar referencias y planificar lotes."}</p>
    <h3>Atención en ventanilla</h3>
    <p>El reconocimiento de señas se ejecuta en el dispositivo. El personal verifica el mensaje con la persona atendida.</p>
    {reviewer && <>
      <h3>Servidor de modelos · QA</h3>
      <p>Prueba una secuencia sintética de 30 cuadros. No usa la cámara ni conversaciones. El tiempo de respuesta no mide la precisión lingüística.</p>
      <button className="probe-button" disabled={busy} onClick={test}>{busy ? "Probando…" : "Probar servidor"}</button>
      <p role="status">{result}</p>
    </>}
  </section>;
}
