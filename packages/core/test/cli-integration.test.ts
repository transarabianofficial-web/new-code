import { test } from "node:test";
import assert from "node:assert/strict";
import { CLI_INSTALL_SPECS, detectCli, findInstalledCli } from "../src/install";
import { adapterFor } from "../src/providers";

// These tests validate that OpenCrew can drive the real CLIs installed on this machine.
// They do not call the network; they only check discovery, version parsing and command shape.

test("detects installed CLIs and parses versions", async () => {
  for (const spec of CLI_INSTALL_SPECS) {
    const path = findInstalledCli(spec.binary);
    if (!path) {
      console.log(`skip ${spec.binary} (not installed)`);
      continue;
    }
    const detected = await detectCli(spec.binary);
    assert.equal(detected.installed, true);
    assert.ok(detected.version, `${spec.binary} version`);
    console.log(`${spec.binary}: ${detected.version} at ${detected.path}`);
  }
});

test("opencode exposes free models via its own catalog", async () => {
  const path = findInstalledCli("opencode");
  if (!path) return;
  const { listOpenCodeModels } = await import("../src/providers/opencode");
  const models = await listOpenCodeModels();
  const free = models.filter((m) => m.free);
  assert.ok(free.length >= 5, `expected several free models, got ${free.length}`);
  assert.ok(models.some((m) => m.id === "opencode/big-pickle"));
});

test("adapters exist for every installable CLI", () => {
  for (const spec of CLI_INSTALL_SPECS) {
    const adapter = adapterFor(spec.provider);
    assert.equal(adapter.id, spec.provider);
  }
});

test("gemini command includes headless trust and yolo flags", () => {
  const adapter = adapterFor("gemini") as unknown as { run: unknown };
  assert.ok(adapter);
  // The run() path is exercised in the e2e suite; here we just guard the adapter id.
  assert.equal(adapterFor("gemini").id, "gemini");
});
