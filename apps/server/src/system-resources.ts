import { execFile } from "node:child_process";
import { cpus, freemem, totalmem } from "node:os";
import { promisify } from "node:util";
import { gpu as readSystemGpus } from "systeminformation";
import type { SystemResources } from "@opencrew/contracts";

const execFileAsync = promisify(execFile);

function cpuSnapshot(): { idle: number; total: number } {
  let idle = 0;
  let total = 0;
  for (const cpu of cpus()) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total };
}

type GpuMetricDevice = {
  vendor?: string;
  model?: string;
  name?: string;
  utilizationGpu?: number | null;
};

/** Summarize only device readings that include a real utilization percentage. */
export function summarizeGpuUtilization(devices: readonly GpuMetricDevice[]): SystemResources["gpu"] {
  const readings = devices.filter(
    (device): device is GpuMetricDevice & { utilizationGpu: number } =>
      typeof device.utilizationGpu === "number" && Number.isFinite(device.utilizationGpu),
  );
  if (readings.length === 0) return { available: false, usagePct: null };

  const percentages = readings.map((device) => Math.max(0, Math.min(100, device.utilizationGpu)));
  const usagePct = Math.round(percentages.reduce((sum, value) => sum + value, 0) / percentages.length);
  const names = [...new Set(readings.map((device) => device.name?.trim() || device.model?.trim() || `${device.vendor?.trim() || "GPU"} GPU`))];
  return { available: true, usagePct, name: names.join(", ") };
}

export function parseNvidiaSmiGpuCsv(stdout: string): GpuMetricDevice[] {
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const split = line.lastIndexOf(",");
      if (split < 0) return [];
      const name = line.slice(0, split).trim();
      const utilizationGpu = Number(line.slice(split + 1).trim().replace(/%$/, ""));
      return Number.isFinite(utilizationGpu) ? [{ vendor: "NVIDIA", name: name || "NVIDIA GPU", utilizationGpu }] : [];
    });
}

async function readNvidiaGpuUtilization(): Promise<SystemResources["gpu"] | null> {
  try {
    const { stdout } = await execFileAsync(
      "nvidia-smi",
      ["--query-gpu=name,utilization.gpu", "--format=csv,noheader,nounits"],
      { timeout: 1_500, windowsHide: true, maxBuffer: 16 * 1024 },
    );
    const readings = parseNvidiaSmiGpuCsv(stdout);
    return readings.length > 0 ? summarizeGpuUtilization(readings) : null;
  } catch {
    // NVIDIA-specific tooling may be absent; use generic OS telemetry below.
    return null;
  }
}

async function readGpuUtilization(): Promise<SystemResources["gpu"]> {
  const nvidia = await readNvidiaGpuUtilization();
  if (nvidia) return nvidia;
  try {
    // systeminformation uses available OS/driver telemetry. On Linux this includes
    // AMD and supported DRM devices; other platforms report a percentage only when
    // the platform exposes one. Missing metrics remain unavailable, never guessed.
    return summarizeGpuUtilization(await readSystemGpus());
  } catch {
    return { available: false, usagePct: null };
  }
}

/**
 * Collect system-wide utilization for the machine running the OpenCrew server.
 * CPU and RAM work without a GPU; GPU usage is optional and depends on available
 * OS/driver telemetry, not on whether OpenCrew is configured to use GPU acceleration.
 */
export async function collectSystemResources(): Promise<SystemResources> {
  const before = cpuSnapshot();
  await new Promise((resolve) => setTimeout(resolve, 120));
  const after = cpuSnapshot();
  const totalDelta = Math.max(0, after.total - before.total);
  const idleDelta = Math.max(0, after.idle - before.idle);
  const cpuUsagePct = totalDelta === 0 ? 0 : Math.round(((totalDelta - idleDelta) / totalDelta) * 100);
  const memoryTotalBytes = totalmem();
  const memoryUsedBytes = Math.max(0, memoryTotalBytes - freemem());
  const gpu = await readGpuUtilization();

  return {
    sampledAt: new Date().toISOString(),
    cpuUsagePct: Math.max(0, Math.min(100, cpuUsagePct)),
    memoryUsagePct: memoryTotalBytes === 0 ? 0 : Math.round((memoryUsedBytes / memoryTotalBytes) * 100),
    memoryUsedBytes,
    memoryTotalBytes,
    gpu,
  };
}
