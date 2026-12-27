"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2, BookOpen, ChartColumn, LayoutDashboard, LifeBuoy, ListChecks, Monitor, ScrollText, SlidersHorizontal,
  CircleHelp,
  Clock3,
  Hand,
  History,
  FlaskConical,
  LogOut,
  Maximize,
  Menu,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { hasPendingAttentionWork, useAttentionStore } from "@/features/attention/application/attention-store";
import { createClient } from "@/lib/supabase/client";

import {useEnterprise} from "@/features/enterprise/context";
import {canOpen,roleTitle} from "@/features/enterprise/types";

const navigation = [
  { href: "/atender", label: "Atención", description: "Ventanilla · conversación", icon: Hand },
  { href: "/historial", label: "Historial", description: "Gestión · seguimiento", icon: History },
];

export default function AppShell({ children, showLab = false }: { children: ReactNode; showLab?: boolean }) {
  const {data, userId, unavailable, ready} = useEnterprise();
  const org=data?.organization;
  const accent=org?.settings.brand;
  const rgb=accent&&/^#[0-9a-f]{6}$/i.test(accent)?[1,3,5].map(pos=>parseInt(accent.slice(pos,pos+2),16)/255):[];
  const contrast=rgb.reduce((s,n,i)=>s+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4),0);
  const routes = [
    ...(userId&&ready&&!unavailable?[{href:"/inicio",label:"Inicio",description:"Mi institución",icon:LayoutDashboard}]:[]),
    ...navigation,
    {href:"/solicitudes",label:"Solicitudes y derivaciones",description:"Apoyo a ventanilla",icon:LifeBuoy},
    {href:"/seguimiento",label:"Seguimiento",description:"Actividad reciente",icon:ListChecks},
    {href:"/catalogos",label:"Trámites y contenidos",description:"Catálogos",icon:BookOpen},
    {href:"/supervision",label:"Supervisión",description:"Sucursales y personal",icon:Monitor},
    {href:"/reportes",label:"Reportes",description:"Indicadores y CSV",icon:ChartColumn},
    {href:"/administracion",label:"Administración",description:"Estructura y usuarios",icon:Building2},
    {href:"/auditoria",label:"Auditoría",description:"Registro de eventos",icon:ScrollText},
    {href:"/configuracion",label:"Configuración institucional",description:"Identidad y privacidad",icon:SlidersHorizontal},
    ...(showLab?[{ href: "/laboratorio", label: "Laboratorio", description: "Estudio, IA y accesos", icon: FlaskConical }]:[])
  ].filter(item=>canOpen(item.href,data?.role));
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [clock, setClock] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const records = useAttentionStore((state) => state.records);
  const activeRecordId = useAttentionStore((state) => state.activeRecordId);
  const activeRecord = records.find((record) => record.id === activeRecordId);

  useEffect(() => {
    const updateClock = () => setClock(new Intl.DateTimeFormat("es-BO", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date()));
    updateClock();
    const timer = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.contrast = highContrast ? "high" : "normal";
  }, [highContrast]);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen?.();
    }
  }

  function canLeaveStudio() {
    if(document.querySelector('form[data-edited="true"]')&&!window.confirm("Hay cambios institucionales pendientes. ¿Salir sin guardar?"))return false;
    return !document.querySelector('[data-unsaved-take="true"]') ||
      window.confirm("Hay una toma o edición sin guardar. ¿Salir y perder estos cambios?");
  }

  async function handleSignOut() {
    if (!canLeaveStudio()) return;
    const state = useAttentionStore.getState();
    if ((state.isSaving || hasPendingAttentionWork(state)) &&
        !window.confirm("Hay cambios pendientes en Atención. ¿Cerrar sesión aunque puedan perderse?")) return;
    try {
      const { error } = await createClient().auth.signOut();
      if (error) {
        setSignOutError("No se pudo cerrar la sesión. Intenta otra vez.");
        return;
      }
      useAttentionStore.setState(useAttentionStore.getInitialState(), true);
      try {
        sessionStorage.removeItem("signalink.active-reference");
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith("signalink.clarifications.")) sessionStorage.removeItem(key);
        }
      } catch {
        // Session storage is optional.
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setSignOutError("No se pudo cerrar la sesión. Intenta otra vez.");
    }
  }

  return (
    <div style={{"--ent-accent":accent&&contrast<=.18&&!highContrast?accent:"#006b68"} as React.CSSProperties} className={`app-shell ${org?"ent-shell":""} ${highContrast ? "app-shell--high-contrast" : ""}`}>
      <a className="skip-link" href="#main-content">Saltar al contenido principal</a>
      <header className="app-header">
        <div className="header-brand">
          <button
            className="icon-button mobile-menu-button"
            type="button"
            onClick={() => setMobileOpen((open) => !open)}
            aria-label={mobileOpen ? "Cerrar navegación" : "Abrir navegación"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
          <span className="brand-mark" aria-hidden="true">{org?.settings.logoUrl?.startsWith("https://")?<img alt="" referrerPolicy="no-referrer" src={org.settings.logoUrl} />:<Hand size={23} strokeWidth={2.3} />}</span>
          <span className="brand-name">{org?.name??"La Voz de tus Manos"}</span>
          <span className="header-divider" aria-hidden="true" />
          <span className="brand-subtitle">{data?roleTitle[data.role]:"Comunicación accesible en trámites"}</span>
        </div>
        <div className="header-tools">
          {activeRecord?.status === "active" ? (
            <span className="attention-live"><span aria-hidden="true" /> Atención en curso</span>
          ) : (
            <span className="attention-live attention-live--quiet">Sin atención activa</span>
          )}
          <span className="clock-label">
            <Clock3 size={16} aria-hidden="true" />
            <time>{clock || "--:--"}</time>
          </span>
          <span className="header-divider header-divider--small" aria-hidden="true" />
          <button className="icon-button" type="button" onClick={toggleFullscreen} aria-label="Pantalla completa" title="Pantalla completa">
            <Maximize size={18} aria-hidden="true" />
          </button>
          <button className="icon-button" type="button" onClick={() => setHelpOpen(true)} aria-label="Ayuda" title="Ayuda">
            <CircleHelp size={19} aria-hidden="true" />
          </button>
          <button className="icon-button" type="button" onClick={() => setSettingsOpen(true)} aria-label="Configuración" title="Configuración">
            <Settings2 size={19} aria-hidden="true" />
          </button>
          <button className="icon-button" type="button" onClick={() => void handleSignOut()} aria-label="Cerrar sesión" title="Cerrar sesión">
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className={`workspace-layout ${collapsed ? "workspace-layout--collapsed" : ""}`}>
        <aside className={`sidebar ${collapsed ? "sidebar--collapsed" : ""} ${mobileOpen ? "sidebar--mobile-open" : ""}`} aria-label="Navegación principal">
          <div className="sidebar-topline">
            <span className="sidebar-topline-label">Navegación</span>
            <button
              className="icon-button sidebar-collapse-button"
              type="button"
              onClick={() => setCollapsed((value) => !value)}
              aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
              aria-expanded={!collapsed}
              aria-controls="primary-navigation"
              title={collapsed ? "Expandir menú" : "Contraer menú"}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <button
              className="icon-button sidebar-mobile-close"
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Cerrar menú"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <nav className="sidebar-navigation" id="primary-navigation" aria-label="Secciones">
            {routes.map(({ href, label, description, icon: Icon }) => {
              const current = pathname === href;
              return (
                <Link
                  className={`navigation-link ${current ? "navigation-link--active" : ""}`}
                  prefetch={false}
                  href={href}
                  key={href}
                  aria-label={label}
                  aria-current={current ? "page" : undefined}
                  title={collapsed ? label : undefined}
                  onClick={(event) => {
                    if (!current && !canLeaveStudio()) {
                      event.preventDefault();
                      return;
                    }
                    setMobileOpen(false);
                  }}
                >
                  <span className="navigation-icon"><Icon size={20} aria-hidden="true" /></span>
                  <span className="navigation-copy">
                    <span className="navigation-label">{label}</span>
                    <span className="navigation-description">{description}</span>
                  </span>
                </Link>
              );
            })}
          </nav>
          <div className="sidebar-spacer" />
          <div className="sidebar-footer">
            <span className="sidebar-footer-icon"><MapPin size={17} aria-hidden="true" /></span>
            <span className="sidebar-footer-copy"><strong>{data?.branches.find(b=>b.id===data.branchId)?.name??"LSB · Bolivia"}</strong><small>{data?roleTitle[data.role]:"Atención accesible"}</small></span>
          </div>
        </aside>
        {mobileOpen ? (
          <button className="mobile-scrim" type="button" onClick={() => setMobileOpen(false)} aria-label="Cerrar menú" />
        ) : null}

        <main className="workspace-main" id="main-content">
          {signOutError ? <p className="sync-error" role="alert">{signOutError}</p> : null}
          {children}
        </main>
      </div>

      <Dialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        title="Ayuda de atención"
        description="La interfaz guarda las atenciones y conversaciones de tu cuenta. El reconocimiento de señas todavía es demostrativo."
        footer={<Button variant="primary" onClick={() => setHelpOpen(false)}>Entendido</Button>}
      >
        <ul className="dialog-list">
          <li>Revisa y confirma cualquier interpretación antes de añadirla a la conversación.</li>
          <li>La vista previa del avatar es demostrativa y no valida señas en LSB.</li>
          <li>En Atención se guardan los mensajes y observaciones en Supabase. La cámara no guarda imágenes ni audio.</li>
          {showLab&&<li>En Estudio, Guardar en QA sube el vídeo sin audio y sus etiquetas a Supabase. Comprueba el consentimiento antes de grabar.</li>}
        </ul>
      </Dialog>

      <Dialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title="Configuración básica"
        description="Preferencias visuales para esta sesión."
      >
        <label className="setting-row">
          <span><strong>Contraste alto</strong><small>Refuerza bordes y contraste del texto.</small></span>
          <input type="checkbox" checked={highContrast} onChange={(event) => setHighContrast(event.currentTarget.checked)} />
        </label>
        <p className="help-text">No se guarda ninguna preferencia en el dispositivo.</p>
      </Dialog>
    </div>
  );
}
