import assert from "node:assert/strict";
import test from "node:test";
import { assertSafeProviderExtraArgs } from "../src/providers/provider-safety";

test("custom provider arguments cannot re-enable native approval or sandbox bypasses", () => {
  assert.doesNotThrow(() => assertSafeProviderExtraArgs("Codex", ["--model", "gpt-test", "--continue"]));
  for (const args of [
    ["--dangerously-bypass-approvals-and-sandbox"],
    ["--dangerously-skip-permissions=true"],
    ["--skip-trust"],
    ["--yolo"],
    ["-y"],
    ["--auto"],
    ["--full-auto"],
    ["--approval-mode", "default"],
    ["--permission-mode=bypassPermissions"],
    ["--ask-for-approval", "never"],
    ["--sandbox=danger-full-access"],
    ["--config", "approval_policy=never"],
    ["-c", "sandbox_mode=danger-full-access"],
    ["--profile", "unsafe"],
    ["--settings", "{\"approvalMode\":\"yolo\"}"],
    ["--allowed-tools", "run_shell_command"],
    ["--allowed-mcp-server-names", "unreviewed"],
    ["--agent", "unrestricted"],
    ["--extensions", "unreviewed-extension"],
    ["--approval_policy=never"],
    ["--trust-level", "full"],
    ["--mcp-server", "unsafe"],
    ["--mcp-config=/tmp/untrusted.json"],
    ["--policy-path", "/tmp/untrusted-policy"],
  ]) {
    assert.throws(() => assertSafeProviderExtraArgs("test provider", args), /bypass/i, `expected to reject ${args.join(" ")}`);
  }
});
