import { labAllowed } from "@/features/model-lab/access";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
const reference = "976cc4071de03c4deea46f1219e3cf98ad779c17df12148152f64b704f957ee2";
const result = (status: number, data: object) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

async function allowed() {
  const db = await createClient();
  const { data, error } = await db.auth.getUser();
  const id = data?.user?.id;
  if (error || !id || !labAllowed(id, process.env.SIGNALINK_LAB_ADMIN_IDS)) return false;
  const staff = await db.from("staff_access").select("user_id")
    .eq("user_id", id).eq("is_active", true).maybeSingle();
  if (staff.error || !staff.data) return false;
  const membership = await db.from("studio_members").select("can_review")
    .eq("user_id", id).maybeSingle();
  return !membership.error && membership.data?.can_review === true;
}

// No user input. The QA window originates on the server, never in Atención.
export async function POST(req: Request) {
  const url = new URL(req.url);
  if (req.headers.get("origin") !== url.origin || req.headers.get("x-signalink-probe") !== "1")
    return result(403, { error: "forbidden" });
  if (url.search || req.headers.has("transfer-encoding") || (req.headers.get("content-length") ?? "0") !== "0"
    || (req.body && (await req.body.getReader().read()).done !== true))
    return result(400, { error: "empty_only" });
  try {
    if (!(await allowed())) return result(403, { error: "forbidden" });
    const target = process.env.SIGNALINK_INFERENCE_URL;
    const token = process.env.SIGNALINK_INFERENCE_TOKEN;
    const digest = process.env.SIGNALINK_INFERENCE_SHA256 || reference;
    if (!target || !token) return result(503, { error: "disabled" });
    const endpoint = new URL(target);
    if (endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash
        || (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && endpoint.hostname === "127.0.0.1")))
      return result(503, { error: "disabled" });
    const window = new Uint8Array(30 * 138 * 4);
    const view = new DataView(window.buffer);
    for (let i = 0; i < 30 * 138; i++) view.setFloat32(i * 4, Math.sin(i / 41) / 4, true);
    const response = await fetch(new URL("/v1/window", endpoint), {
      method: "POST", body: window, cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/octet-stream" },
    });
    if (response.status === 503) return result(503, { error: "busy" });
    if (!response.ok) return result(502, { error: "offline" });
    const m = await response.json();
    if (m.sha256 !== digest || !/^[a-f0-9]{64}$/.test(digest) || m.schema !== "lsb-v4-138-v1"
        || typeof m.model !== "string" || !/^[a-z0-9][a-z0-9._-]{0,79}$/.test(m.model)
        || (digest === reference && (m.model !== "lsb-reference-v4" || m.classes !== 58))
        || !Number.isInteger(m.classes) || m.classes < 2 || m.classes > 10000 || m.device !== "cpu"
        || !Number.isFinite(m.inferenceMs) || m.inferenceMs < 0)
      return result(502, { error: "mismatch" });
    return result(200, { model: m.model, classes: m.classes, inferenceMs: m.inferenceMs });
  } catch {
    return result(503, { error: "offline" });
  }
}
