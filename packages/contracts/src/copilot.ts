/** Types shared by the Live Copilot UI, server relay, and Electron desktop bridge. */
export type DesktopCopilotMode = "browser" | "native";
export type CopilotPerceptionMode = "cloud-gemini" | "cloud-roboflow" | "local-oss";
export type CopilotActionPolicy = "manual" | "assisted";
export type CopilotAutomationPace = "careful" | "balanced" | "fast";
/** Client-reported dispatch outcome; none of these values claims semantic verification. */
export type CopilotActionResultStatus = "dispatched" | "declined" | "refused" | "failed";

export interface CopilotActionResult {
  callId: string;
  status: CopilotActionResultStatus;
  detail?: string;
  /** Deprecated compatibility alias for relays that still read the original boolean result. */
  approved?: boolean;
}

/** Small, deliberately constrained action set exposed to the model. */
export type ComputerAction =
  | { type: "click"; x: number; y: number }
  | { type: "doubleClick"; x: number; y: number }
  | { type: "scroll"; x: number; y: number; deltaY: number }
  | { type: "typeText"; text: string }
  | { type: "pressKey"; key: string };

export interface CopilotActionProposal {
  callId: string;
  mode: DesktopCopilotMode;
  targetId: string;
  frameWidth: number;
  frameHeight: number;
  frameCapturedAt: string;
  action: ComputerAction;
  /** Omitted for legacy/manual proposals; false is reserved for a server-classified routine action. */
  requiresApproval?: boolean;
  /** Server-generated explanation shown when an action needs confirmation. */
  approvalReason?: string;
}

export interface CopilotServerStatus {
  geminiLiveConfigured: boolean;
  geminiLiveModel: string;
  /** True when a Roboflow API key is configured on the server; the key itself is never returned. */
  roboflowConfigured?: boolean;
  /** Roboflow hosted vision-language model alias; status checks do not make inference requests. */
  roboflowVisionModel?: string;
  /** Local vision model configured by the server; this is not loaded or downloaded by status checks. */
  localVisionModel?: string;
  /** True only when a sherpa-onnx WebSocket URL was explicitly configured. */
  localSpeechConfigured?: boolean;
  /** Same-origin ephemeral session token; never contains a provider credential. */
  sessionToken?: string;
}

export interface NativeScreenSource {
  id: string;
  displayId: string;
  name: string;
}

export interface NativeScreenFrame extends NativeScreenSource {
  dataUrl: string;
  width: number;
  height: number;
  capturedAt: string;
}

export interface NativeDesktopStatus {
  platform: string;
  capture: "available" | "permission-required" | "unavailable";
  screenPermission: string;
  inputAvailable: boolean;
  inputBackend: string;
  detail?: string;
}
