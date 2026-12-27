import { createClient } from "@/lib/supabase/client";

export function readScope(path: string) {
  if (path === "/atender") return "desk";
  if (path === "/historial" || path === "/laboratorio") return "shell";
  return "full";
}

export function workspaceRequest(action: string, payload: object) {
  return createClient().rpc("enterprise_qa", { p_action: action, p_data: payload });
}
