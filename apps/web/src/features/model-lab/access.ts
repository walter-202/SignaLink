/** Server configuration only. An empty allowlist always disables the lab. */
export function labAllowed(userId:string|undefined, configuredIds?:string) {
  return !!userId && !!configuredIds?.split(",").some(id=>id.trim()===userId);
}
