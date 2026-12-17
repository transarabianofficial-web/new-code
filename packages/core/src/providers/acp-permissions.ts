/** Fail closed unless an agent explicitly enables automatic approval, and then
 * allow only the provider's one-time option. This does not enforce category-level
 * policy on tools that do not ask ACP permission. */
export function acpPermissionOutcome(
  autoApprove: boolean,
  options: { optionId: string; kind: string }[] | undefined,
): { outcome: "selected"; optionId: string } | { outcome: "cancelled" } {
  const option = autoApprove ? options?.find((o) => o.kind === "allow_once" && typeof o.optionId === "string" && o.optionId.length > 0) : undefined;
  return option ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" };
}

/** Automatic approval only applies to an explicit one-time allow. For all other
 * requests, optionally defer to the caller's human-review implementation. */
export async function resolveAcpPermission(
  autoApprove: boolean,
  request: { options?: { optionId: string; kind: string }[]; toolCall?: unknown },
  review?: (request: { options: { optionId: string; kind: string }[]; toolCall?: unknown; signal?: AbortSignal }) => Promise<{ outcome: "selected"; optionId: string } | { outcome: "cancelled" }>,
  signal?: AbortSignal,
): Promise<{ outcome: "selected"; optionId: string } | { outcome: "cancelled" }> {
  const options = Array.isArray(request.options) ? request.options.filter((o) => o && typeof o.optionId === "string" && o.optionId.length > 0 && o.optionId.length <= 200 && typeof o.kind === "string").slice(0, 20) : [];
  if (signal?.aborted) return { outcome: "cancelled" };
  const automatic = acpPermissionOutcome(autoApprove, options);
  if (automatic.outcome === "selected") return automatic;
  if (!review || signal?.aborted || !options.some((o) => o.kind === "allow_once" || o.kind === "allow_always")) return { outcome: "cancelled" };
  try {
    const result = await review({ options, toolCall: request.toolCall, signal });
    if (result.outcome === "selected" && !signal?.aborted && options.some((o) => o.optionId === result.optionId && (o.kind === "allow_once" || o.kind === "allow_always"))) return result;
  } catch { /* failed review must not grant permission */ }
  return { outcome: "cancelled" };
}
