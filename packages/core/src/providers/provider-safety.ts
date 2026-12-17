const ABSOLUTE_BYPASS_FLAGS = new Set([
  "--dangerously-bypass-approvals-and-sandbox",
  "--dangerously-skip-permissions",
  "--skip-trust",
  "--yolo",
  "-y",
  "--auto",
  "--auto-approve",
  "--full-auto",
  "--no-sandbox",
  "--no-confirm",
  "--no-prompt",
  "--accept-all",
  "--yes",
  "--assume-yes",
  "--approve-all",
  "--accept-edits",
  "--auto-edit",
  "--skip-approval",
  "--no-approval",
  "--skip-confirmation",
  "--no-confirmation",
]);

// Extra arguments are appended after OpenCrew's safe defaults. Do not let them
// replace the CLI's permission policy or load another policy-bearing config.
const POLICY_OVERRIDE_FLAGS = new Set([
  "--approval-mode",
  "--approvalmode",
  "--permission-mode",
  "--permissionmode",
  "--ask-for-approval",
  "--sandbox",
  "--config",
  "--config-file",
  "--config-dir",
  "--config-json",
  "--settings",
  "--settings-file",
  "--settings-json",
  "--setting-sources",
  "--profile",
  "--agent",
  "--permission",
  "--permission-prompt-tool",
  "--allowed-tools",
  "--allowedtools",
  "--allowed-mcp-server-names",
  "--allowedmcpservernames",
  "--plugin-dir",
  "--plugins",
  "--extensions",
  "--mcp-config",
  "--mcp-server",
  "--policy",
  "-c",
  "-e",
]);

const POLICY_OVERRIDE_PREFIXES = [
  "--approval",
  "--permission",
  "--sandbox",
  "--config",
  "--settings",
  "--setting",
  "--profile",
  "--agent",
  "--trust",
  "--allowed-tools",
  "--allowedtools",
  "--allowed-mcp-server",
  "--allowedmcpserver",
  "--plugin",
  "--extensions",
  "--mcp-config",
  "--mcpconfig",
  "--mcp-server",
  "--mcpserver",
  "--policy",
] as const;

/** Reject custom CLI arguments that re-enable or replace native approval/sandbox policy. */
export function assertSafeProviderExtraArgs(provider: string, args: readonly string[] = []): void {
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string" || arg.includes("\0"))) {
    throw new Error(`Invalid extra arguments for ${provider}.`);
  }
  for (const raw of args) {
    const equals = raw.indexOf("=");
    const flag = (equals >= 0 ? raw.slice(0, equals) : raw).toLowerCase();
    if (ABSOLUTE_BYPASS_FLAGS.has(flag)) {
      throw new Error(`Provider-native approval or sandbox bypass flag "${flag}" is disabled by OpenCrew.`);
    }
    if (POLICY_OVERRIDE_FLAGS.has(flag) || POLICY_OVERRIDE_PREFIXES.some((prefix) => flag.startsWith(prefix))) {
      throw new Error(`Provider-native approval, sandbox, or configuration bypass flag "${flag}" is disabled by OpenCrew.`);
    }
  }
}
