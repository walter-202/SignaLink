export type Role = "admin" | "supervisor" | "agent" | "auditor";
export type Named = { id: string; name: string; active: boolean };
export type Branch = Named;
export type Member = { userId: string; name: string; role: Role; branchId: string | null; active: boolean };
export type Desk = Named & { branchId: string };
export type Settings = {
  recognitionEnabled?: boolean; serviceUrl?: string; brand?: string; hours?: string; contact?: string; privacy?: string;
  interpreter?: string; retentionDays?: number; logoUrl?: string; devices?: Desk[];
};
export type Catalog = {
  procedures: (Named & { requirements: string })[];
  phrases: {id: string; text: string; active: boolean}[];
  resources: (Named & { url: string })[];
  departments: Named[];
  desks: Desk[];
};
export type CaseSummary = {
  id: string; reference: string; procedure: string; status: "active" | "completed" | "cancelled";
  startedAt: string; finishedAt: string | null; branchId: string; ownerId: string;
};
export type ServiceRequest = {
  id: string; caseId: string; kind: "support" | "transfer" | "interpreter";
  branchId: string; status: "open" | "resolved"; createdAt: string;
};
export type Snapshot = {
  openRequestCount?: number | null;
  userId: string; role: Role; branchId: string | null; revision: number;
  organization: {id:string; name:string; kind:"public"|"private"; settings:Settings};
  branches: Branch[]; members: Member[]; catalog: Catalog; cases: CaseSummary[];
  requests: ServiceRequest[]; events: {at:string; action:string; actor:string}[];
};
export const roleTitle: Record<Role,string> = {
  admin:"Administración", supervisor:"Supervisión", agent:"Personal de atención", auditor:"Auditoría",
};
export const sections = ["inicio","solicitudes","seguimiento","supervision","reportes","auditoria","administracion","catalogos","configuracion"] as const;
export type Section = (typeof sections)[number];

export function canOpen(path: string, role?: Role) {
  if (path === "/inicio" || path === "/laboratorio") return true;
  if (path === "/atender" || path === "/historial") return !role || role === "admin" || role === "agent";
  if (!role) return false;
  switch(path) {
    case "/catalogos": case "/seguimiento": case "/solicitudes": return true;
    case "/supervision": case "/reportes": return role !== "agent";
    case "/auditoria": return role === "admin" || role === "auditor";
    case "/administracion": case "/configuracion": return role === "admin";
    default: return false;
  }
}
