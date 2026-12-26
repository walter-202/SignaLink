"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Download } from "lucide-react";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function subscribe(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useOffline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine === false, () => false);
}

let pending: InstallEvent | null = null;
const changed = new EventTarget();
function updateInstall(value: InstallEvent | null) {
  pending = value;
  changed.dispatchEvent(new Event("change"));
}
function listen(listener: () => void) {
  changed.addEventListener("change", listener);
  return () => changed.removeEventListener("change", listener);
}

export function PwaRuntime() {
  const offline = useOffline();
  const route = usePathname();
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    function offer(event: Event) {
      event.preventDefault();
      updateInstall(event as InstallEvent);
    }
    function installed() { updateInstall(null); }
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", installed);
    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => console.warn("SignaLink no pudo preparar el acceso sin conexión."));
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return offline && route !== "/avatar-lab" && route !== "/laboratorio" ? <aside className="sl-offline" role="status">Sin conexión · Los cambios en la atención requieren internet.</aside> : null;
}

export function InstallApp() {
  const event = useSyncExternalStore(listen, () => pending, () => null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone;
    if (!standalone) {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (ios) queueMicrotask(() => setHelp(true));
    }
  }, []);
  if (!event) return help ? <details className="sl-install"><summary>Instalar SignaLink en este dispositivo</summary>
    <p>Abre esta página en Safari, toca Compartir y elige «Agregar a pantalla de inicio». Confirma con «Agregar».</p>
  </details> : null;
  return <button className="sl-install" type="button" onClick={async () => {
    updateInstall(null);
    try { await event.prompt(); await event.userChoice; }
    catch { console.warn("Utiliza la opción de instalación del navegador."); }
  }}><Download size={17} aria-hidden /> Instalar SignaLink</button>;
}
