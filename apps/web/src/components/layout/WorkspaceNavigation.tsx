import Link from "next/link";
import {
  Hand,
  History,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  BookOpen,
  Monitor,
  ChartColumn,
  Building2,
  ScrollText,
  SlidersHorizontal,
  FlaskConical,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useEnterprise } from "@/features/enterprise/context";
import { canOpen } from "@/features/enterprise/types";
const groups = [
  {
    group: "Atención al público",
    items: [
      { href: "/inicio", label: "Inicio", description: "Mi institución", icon: LayoutDashboard },
      { href: "/atender", label: "Atención", description: "Ventanilla · conversación", icon: Hand },
      { href: "/historial", label: "Historial", description: "Gestión · seguimiento", icon: History },
      {
        href: "/solicitudes",
        label: "Solicitudes y derivaciones",
        description: "Apoyo a ventanilla",
        icon: LifeBuoy,
      },
    ],
  },
  {
    group: "Gestión",
    items: [
      { href: "/seguimiento", label: "Seguimiento", description: "Actividad reciente", icon: ListChecks },
      { href: "/catalogos", label: "Trámites y contenidos", description: "Catálogos", icon: BookOpen },
      { href: "/supervision", label: "Supervisión", description: "Sucursales y personal", icon: Monitor },
      { href: "/reportes", label: "Reportes", description: "Indicadores y CSV", icon: ChartColumn },
    ],
  },
  {
    group: "Institución",
    items: [
      {
        href: "/administracion",
        label: "Administración",
        description: "Estructura y usuarios",
        icon: Building2,
      },
      { href: "/auditoria", label: "Auditoría", description: "Registro de eventos", icon: ScrollText },
      {
        href: "/configuracion",
        label: "Configuración institucional",
        description: "Identidad y privacidad",
        icon: SlidersHorizontal,
      },
    ],
  },
  {
    group: "Desarrollo",
    items: [
      {
        href: "/laboratorio",
        label: "Laboratorio",
        description: "Estudio, IA y accesos",
        icon: FlaskConical,
      },
    ],
  },
];
export function WorkspaceNavigation({
  collapsed,
  showLab,
  close,
  canLeave,
}: {
  collapsed: boolean;
  showLab: boolean;
  close: () => void;
  canLeave: () => boolean;
}) {
  const { data, userId, ready, unavailable } = useEnterprise();
  const pathname = usePathname();
  const count = data?.openRequestCount ?? data?.requests.filter((r) => r.status === "open").length ?? 0;
  function visible({ href }: { href: string }) {
    if (href === "/inicio") return userId && ready && !unavailable;
    if (href === "/laboratorio") return showLab;
    return canOpen(href, data?.role);
  }
  return (
    <nav className="sidebar-navigation" id="primary-navigation" aria-label="Secciones">
      {groups.map(({ group, items }) => {
        const routes = items.filter(visible);
        return (
          routes.length > 0 && (
            <div className="nav-section" key={group}>
              {data && <span className="nav-section-title">{group}</span>}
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
                      if (!current && !canLeave()) {
                        event.preventDefault();
                        return;
                      }
                      close();
                    }}
                  >
                    <span className="navigation-icon">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="navigation-copy">
                      <span className="navigation-label">{label}</span>
                      <span className="navigation-description">{description}</span>
                    </span>
                    {href === "/solicitudes" && count > 0 && <span className="nav-count">{count}</span>}
                  </Link>
                );
              })}
            </div>
          )
        );
      })}
    </nav>
  );
}
