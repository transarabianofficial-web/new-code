import assert from "node:assert/strict";
import test from "node:test";
import { acpPermissionOutcome } from "../src/providers/acp-permissions";

test("ACP permission handling fails closed without explicit auto-approval or a one-time option", () => {
  const options = [{ kind: "allow_always", optionId: "always" }, { kind: "allow_once", optionId: "once" }, { kind: "reject_once", optionId: "reject" }];
  assert.deepEqual(acpPermissionOutcome(false, options), { outcome: "cancelled" });
  assert.deepEqual(acpPermissionOutcome(true, options), { outcome: "selected", optionId: "once" });
  assert.deepEqual(acpPermissionOutcome(true, [options[0]!]), { outcome: "cancelled" });
  assert.deepEqual(acpPermissionOutcome(true, undefined), { outcome: "cancelled" });
  assert.deepEqual(acpPermissionOutcome(true, [{ kind: "allow_once", optionId: "" }]), { outcome: "cancelled" });
});

test("manual review can select persistent permission, but unknown and aborted requests are denied", async () => {
  const { resolveAcpPermission } = await import("../src/providers/acp-permissions");
  const request = { options: [{ kind: "allow_always", optionId: "persistent" }], toolCall: { title: "Action", rawInput: { x: 1 } } };
  assert.deepEqual(await resolveAcpPermission(false, request, async () => ({ outcome: "selected", optionId: "persistent" })), { outcome: "selected", optionId: "persistent" });
  assert.deepEqual(await resolveAcpPermission(false, request, async () => ({ outcome: "selected", optionId: "unknown" })), { outcome: "cancelled" });
  const abort = new AbortController(); abort.abort();
  assert.deepEqual(await resolveAcpPermission(true, { options: [{ kind: "allow_once", optionId: "once" }] }, undefined, abort.signal), { outcome: "cancelled" });
});
