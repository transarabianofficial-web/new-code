import type { DesktopCopilotMode } from "@opencrew/contracts";

/** Text-only, offline response used to exercise the UI without a model or network call. */
export function localCopilotMockReply(input: string, mode: DesktopCopilotMode): string {
  const selectedSurface = mode === "native" ? "Native Desktop" : "Virtual Browser";
  const normalized = input.trim();
  if (!normalized) return "The offline mock is ready. Enter a text prompt to exercise the conversation UI.";
  return [
    "Offline mock response — no model was contacted and no screen or microphone data was read.",
    `Selected mode: ${selectedSurface}.`,
    `Prompt received locally: “${normalized.slice(0, 240)}${normalized.length > 240 ? "…" : ""}”`,
    "This mock does not interpret screenshots or execute computer actions.",
  ].join(" ");
}
