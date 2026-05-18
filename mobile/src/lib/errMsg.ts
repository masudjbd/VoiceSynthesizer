/** Best-effort coercion of an unknown thrown value to a human-readable string.
 *  Avoids the dreaded "[object Object]" you get from `String({...})`.
 */
export function errMsg(e: unknown): string {
  if (e == null) return "unknown error";
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message || e.toString();
  if (typeof e === "object") {
    const r = e as { message?: unknown; detail?: unknown; error?: unknown };
    if (typeof r.message === "string" && r.message) return r.message;
    if (typeof r.detail === "string" && r.detail) return r.detail;
    if (typeof r.error === "string" && r.error) return r.error;
    try {
      return JSON.stringify(e);
    } catch {
      // fall through
    }
  }
  return String(e);
}
