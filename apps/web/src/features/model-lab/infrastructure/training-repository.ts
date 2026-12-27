import { createClient } from "@/lib/supabase/client";
import { architecture, pageSize, type Dataset, type Job, type Parent } from "../domain/neural";

export async function listVersions() {
  const { data, error } = await createClient()
    .from("studio_versions")
    .select("version")
    .is("withdrawn_at", null)
    .order("version", { ascending: false });
  if (error || !data) throw Error("Versiones no disponibles");
  return data.map((row: { version: number }) => Number(row.version));
}
export async function trainingSummary(version: number) {
  const { data, error } = await createClient().rpc("studio_training_summary", { p_version: version });
  if (error || !data || !Array.isArray(data.samples) || !data.samples.length)
    throw Error("Resumen no disponible");
  return data;
}
export async function tagVariant(version: number, sha: string, previous: string | null, label: string) {
  return createClient().rpc("studio_tag_variant", {
    p_version: version,
    p_sha: sha,
    p_previous: previous,
    p_variant: label.trim(),
  });
}

export async function loadHistory(data: Pick<Dataset, "version" | "synthetic">, page: number) {
  const db = createClient();
  const [res, bases] = await Promise.all([
    db
      .from("studio_nn_jobs")
      .select("id,version,revision,synthetic,epochs,status,created_at,metrics,model_sha256,error,parent_id")
      .eq("version", data.version)
      .eq("synthetic", data.synthetic)
      .order("revision", { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize),
    db
      .from("studio_nn_jobs")
      .select("id,version,revision")
      .eq("synthetic", data.synthetic)
      .eq("status", "succeeded")
      .lt("version", data.version)
      .eq("metrics->>architecture", architecture)
      .order("revision", { ascending: false })
      .limit(100),
  ]);
  if (res.error || !res.data) throw Error();
  return {
    rows: res.data as Job[],
    parents: (bases.error ? [] : (bases.data ?? [])) as Parent[],
    parentError: !!bases.error,
  };
}
export type QueueInput = { version: number; epochs: number; parentId: string; limit?: number };
export async function enqueue({ version, epochs, parentId, limit }: QueueInput) {
  const db = createClient();
  const args = { p_version: version, p_epochs: epochs };
  const result = parentId
    ? limit !== undefined
      ? await db.rpc("studio_nn_enqueue_replay", { ...args, p_parent_id: parentId, p_limit: limit })
      : await db.rpc("studio_nn_enqueue_incremental", { ...args, p_parent_id: parentId })
    : await db.rpc("studio_nn_enqueue", args);
  if (result.error || !result.data) throw Error("No se pudo crear el trabajo");
  return result.data as string;
}
export async function cancelJob(id: string) {
  const { error } = await createClient().rpc("studio_nn_cancel", { p_id: id });
  if (error) throw Error("No se pudo cancelar el trabajo");
}
