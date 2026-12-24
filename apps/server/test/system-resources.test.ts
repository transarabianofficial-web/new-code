import assert from "node:assert/strict";
import test from "node:test";
import { collectSystemResources, parseNvidiaSmiGpuCsv, summarizeGpuUtilization } from "../src/system-resources";

test("system resource snapshot reports bounded CPU and RAM and leaves unsupported GPU metrics unavailable", async () => {
  const snapshot = await collectSystemResources();
  assert.match(snapshot.sampledAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.ok(snapshot.cpuUsagePct >= 0 && snapshot.cpuUsagePct <= 100);
  assert.ok(snapshot.memoryUsagePct >= 0 && snapshot.memoryUsagePct <= 100);
  assert.ok(snapshot.memoryTotalBytes > 0);
  assert.ok(snapshot.memoryUsedBytes >= 0 && snapshot.memoryUsedBytes <= snapshot.memoryTotalBytes);
  if (snapshot.gpu.available) {
    assert.ok(snapshot.gpu.usagePct !== null && snapshot.gpu.usagePct >= 0 && snapshot.gpu.usagePct <= 100);
  } else {
    assert.equal(snapshot.gpu.usagePct, null);
  }
});

test("NVIDIA CSV telemetry preserves a valid zero reading and ignores unavailable values", () => {
  assert.deepEqual(
    parseNvidiaSmiGpuCsv("RTX Example, 0\nRTX Offline, N/A\n"),
    [{ vendor: "NVIDIA", name: "RTX Example", utilizationGpu: 0 }],
  );
  assert.deepEqual(summarizeGpuUtilization(parseNvidiaSmiGpuCsv("RTX Example, 0")), {
    available: true,
    usagePct: 0,
    name: "RTX Example",
  });
});

test("GPU telemetry aggregates only available vendor readings and stays bounded", () => {
  assert.deepEqual(
    summarizeGpuUtilization([
      { vendor: "NVIDIA", name: "RTX Example", utilizationGpu: 20 },
      { vendor: "AMD", model: "Radeon Example", utilizationGpu: 80 },
      { vendor: "Intel", model: "Integrated Graphics" },
    ]),
    { available: true, usagePct: 50, name: "RTX Example, Radeon Example" },
  );
  assert.deepEqual(
    summarizeGpuUtilization([{ vendor: "Intel", model: "Integrated Graphics" }, { vendor: "Apple", utilizationGpu: Number.NaN }]),
    { available: false, usagePct: null },
  );
  assert.equal(summarizeGpuUtilization([{ model: "GPU", utilizationGpu: 140 }]).usagePct, 100);
  assert.equal(summarizeGpuUtilization([{ model: "GPU", utilizationGpu: -20 }]).usagePct, 0);
});
