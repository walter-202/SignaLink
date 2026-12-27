import type { Role, Settings } from "../types";
export const views = {
  administracion: {
    title: "Administración",
    hint: "Organiza la atención por sucursal y asigna responsabilidades a cada cuenta.",
    tabs: ["organizacion", "sucursales", "departamentos", "ventanillas", "usuarios", "dispositivos"],
  },
  catalogos: {
    title: "Trámites y contenidos",
    hint: "Consulta los requisitos, las respuestas y los recursos de tu institución.",
    tabs: ["tramites", "frases", "recursos"],
  },
  configuracion: {
    title: "Configuración",
    hint: "Personaliza la identidad institucional y los protocolos del equipo.",
    tabs: ["identidad", "privacidad", "apoyo", "canales"],
  },
} as const;
export type Section = keyof typeof views;
export type Tab = (typeof views)[Section]["tabs"][number];
export const titles: Record<Tab, string> = {
  organizacion: "Organización",
  sucursales: "Sucursales",
  departamentos: "Departamentos",
  ventanillas: "Ventanillas",
  usuarios: "Usuarios y roles",
  dispositivos: "Dispositivos",
  tramites: "Trámites",
  frases: "Frases frecuentes",
  recursos: "Recursos accesibles",
  identidad: "Identidad",
  privacidad: "Privacidad",
  apoyo: "Apoyo e intérpretes",
  canales: "Modelos y servicios",
};
export const roles: Record<Role, string> = {
  admin: "Administrador",
  supervisor: "Supervisor",
  agent: "Funcionario",
  auditor: "Auditor",
};
export const lists = {
  sucursales: ["branches", "Nueva sucursal"],
  departamentos: ["departments", "Nuevo departamento"],
  ventanillas: ["desks", "Nueva ventanilla"],
  dispositivos: ["devices", "Nuevo dispositivo"],
  usuarios: ["members", "Vincular usuario"],
  tramites: ["procedures", "Nuevo trámite"],
  frases: ["phrases", "Nueva frase"],
  recursos: ["resources", "Nuevo recurso"],
} as const;
export type List = keyof typeof lists;
export type Entry = {
  id?: string;
  userId?: string;
  active: boolean;
  name?: string;
  text?: string;
  url?: string;
  requirements?: string;
  role?: Role;
  branchId?: string | null;
};
export const keyOf = (item: Entry) => item.userId || item.id;
export const titleOf = (item: Entry) => item.name || item.text || "";
export function validUrl(value: string) {
  try {
    const link = new URL(value);
    return (
      /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?(\/\S*)?$/.test(value) &&
      !/[\s@\\]/.test(value) &&
      !link.username &&
      !link.password &&
      !!link.hostname
    );
  } catch {
    return false;
  }
}

export function upsert<T extends { id: string }>(rows: readonly T[], value: T): T[] {
  return rows.some((row) => row.id === value.id)
    ? rows.map((row) => (row.id === value.id ? value : row))
    : [...rows, value];
}
export function editSettings(
  tab: Tab,
  settings: Settings,
  field: (name: string) => string,
): Settings | undefined {
  switch (tab) {
    case "identidad":
      return {
        ...settings,
        brand: field("brand"),
        hours: field("hours"),
        contact: field("contact"),
        logoUrl: field("url") || undefined,
      };
    case "canales":
      return {
        ...settings,
        recognitionEnabled: !!field("recognitionEnabled"),
        serviceUrl: field("url") || undefined,
      };
    case "apoyo":
      return { ...settings, interpreter: field("interpreter") };
    case "privacidad":
      return { ...settings, privacy: field("privacy"), retentionDays: Number(field("days")) || undefined };
  }
}
