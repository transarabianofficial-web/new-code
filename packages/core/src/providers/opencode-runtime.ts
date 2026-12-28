import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import tls from "node:tls";
import { execFile } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { dataPaths } from "../paths";
import { secureRoot } from "../secure-fs";

const execFileAsync = promisify(execFile);

export const OPENCODE_PINNED_VERSION = "v2.4.4";

export interface OpenCodeReleaseAssetSpec {
  readonly name: string;
  readonly url: string;
  readonly digest: string;
}

/**
 * Immutable release manifest from https://github.com/anomalyco/opencode/releases/tag/v2.4.4.
 * Hardcoding verified browser_download_url + sha256 avoids GitHub API rate limits (60/hr unauth)
 * while still verifying every downloaded byte against the official digest.
 */
export const OPENCODE_RELEASE_MANIFEST: Record<string, OpenCodeReleaseAssetSpec> = {
  "darwin-arm64": {
    name: "opencode-darwin-arm64.zip",
    url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-darwin-arm64.zip",
    digest: "sha256:c625fe4af6a9351b80f11eecb3932a58484bd3c83dd71dfe4428fbe327317b7b",
  },
  "darwin-x64": {
    name: "opencode-darwin-x64.zip",
    url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-darwin-x64.zip",
    digest: "sha256:388128cce52ff78f4f28ec72a3d3e99b237c8c474b16bb7e406939d42035644b",
  },
  "linux-x64": {
    name: "opencode-linux-x64.tar.gz",
    url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-linux-x64.tar.gz",
    digest: "sha256:c70a43cb2fbbf9724aaba2c7fa47124f5af434f382083fab01508e08ed51c93c",
  },
  "linux-arm64": {
    name: "opencode-linux-arm64.tar.gz",
    url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-linux-arm64.tar.gz",
    digest: "sha256:dabc62db332545a43a8fa176fefd99294527ddf44d882772a6a9b527430a2e9a",
  },
  "windows-x64": {
    name: "opencode-windows-x64.zip",
    url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-windows-x64.zip",
    digest: "sha256:17b890858f5d13a1adca08bacaf866d15baa63c46cf68ff9309493989a7ffa2d",
  },
  "windows-arm64": {
    name: "opencode-windows-arm64.zip",
    url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-windows-arm64.zip",
    digest: "sha256:49cad4a0b338f173e17f559d6f12bcce121d5615ac331a98eaff5056f8b83dfb",
  },
};

export function isMuslLinux(): boolean {
  if (process.platform !== "linux") return false;
  if (fs.existsSync("/etc/alpine-release")) return true;
  try {
    const report = process.report?.getReport?.() as { header?: { glibcVersionRuntime?: string } } | undefined;
    return !report?.header?.glibcVersionRuntime;
  } catch {
    return false;
  }
}

export function getOpenCodeTargetAssetName(opts: { platform?: NodeJS.Platform; arch?: string; musl?: boolean } = {}): string {
  const platform = opts.platform ?? process.platform;
  const arch = opts.arch ?? process.arch;
  const musl = opts.musl ?? isMuslLinux();
  if (platform === "darwin") return `opencode-darwin-${arch}.zip`;
  if (platform === "linux") return `opencode-linux-${arch}${musl ? "-musl" : ""}.tar.gz`;
  if (platform === "win32") return `opencode-windows-${arch}.zip`;
  throw new Error(`Unsupported platform for OpenCode runtime: ${platform}-${arch}`);
}

export function openCodeRuntimeDir(dataDir?: string, version = OPENCODE_PINNED_VERSION): string {
  return path.join(dataPaths(dataDir).root, "runtimes", "opencode", version);
}

export function provisionedOpenCodePath(dataDir?: string, version = OPENCODE_PINNED_VERSION): string {
  const binName = process.platform === "win32" ? "opencode.exe" : "opencode";
  return path.join(openCodeRuntimeDir(dataDir, version), binName);
}

export function getProvisionedOpenCodeBinary(dataDir?: string, version = OPENCODE_PINNED_VERSION): string | null {
  const candidate = provisionedOpenCodePath(dataDir, version);
  return fs.existsSync(candidate) ? candidate : null;
}

export interface ProvisionOpenCodeOptions {
  dataDir?: string;
  version?: string;
  force?: boolean;
  onProgress?: (info: { phase: "queued" | "installing" | "verifying" | "done" | "error"; message: string; percent: number }) => void;
  signal?: AbortSignal;
}

export interface DownloadOpenCodeAssetOptions {
  signal?: AbortSignal;
  onProgress?: (info: { phase: "installing" | "verifying"; message: string; percent: number }) => void;
}

function describeDownloadError(error: unknown): string {
  const details: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current !== undefined && current !== null; depth += 1) {
    if (!(current instanceof Error)) {
      details.push(String(current));
      break;
    }
    const stderr = (current as Error & { stderr?: unknown }).stderr;
    const message = current.message.trim();
    if (message && !(message.startsWith("Command failed:") && typeof stderr === "string" && stderr.trim())) {
      details.push(message);
    }
    if (typeof stderr === "string" && stderr.trim()) details.push(stderr.trim());
    const code = (current as Error & { code?: unknown }).code;
    if ((typeof code === "string" || typeof code === "number") && !details.some((part) => part.includes(String(code)))) {
      details.push(`code ${code}`);
    }
    current = (current as Error & { cause?: unknown }).cause;
  }
  return [...new Set(details)].join(" — ").replace(/\s+/g, " ").slice(0, 600) || "Unknown download error";
}

let systemCaTrustConfigured = false;
function enableSystemCaTrust(): void {
  if (systemCaTrustConfigured) return;
  systemCaTrustConfigured = true;

  // Node may not include enterprise or OS-installed roots in its bundled CA list.
  // Add the OS trust store without turning off normal TLS certificate validation.
  if (typeof tls.getCACertificates !== "function" || typeof tls.setDefaultCACertificates !== "function") return;
  try {
    const certificates = new Set([
      ...tls.getCACertificates("default"),
      ...tls.getCACertificates("system"),
    ]);
    tls.setDefaultCACertificates([...certificates]);
  } catch {
    // Older runtimes or locked-down systems can still use the curl fallback below.
  }
}

async function downloadWithCurl(url: string, archivePath: string, signal?: AbortSignal): Promise<void> {
  const command = process.platform === "win32" ? "curl.exe" : "curl";
  await execFileAsync(command, [
    "--disable",
    "--fail",
    "--location",
    "--silent",
    "--show-error",
    "--proto", "=https",
    "--proto-redir", "=https",
    "--max-redirs", "10",
    "--connect-timeout", "20",
    "--max-time", "600",
    "--retry", "2",
    "--retry-delay", "1",
    "--output", archivePath,
    "--user-agent", "OpenCrew",
    "--",
    url,
  ], { signal, timeout: 610_000, maxBuffer: 256 * 1024 });
}

/** Download an OpenCode release asset, retrying with the OS curl client if Node HTTPS fails. */
export async function downloadAndVerifyOpenCodeAsset(
  asset: OpenCodeReleaseAssetSpec,
  archivePath: string,
  opts: DownloadOpenCodeAssetOptions = {},
): Promise<string> {
  const report = opts.onProgress ?? (() => undefined);
  report({ phase: "installing", message: `Downloading ${asset.name}…`, percent: 25 });

  let fetchError: unknown;
  try {
    enableSystemCaTrust();
    const downloadRes = await fetch(asset.url, {
      headers: { "User-Agent": "OpenCrew" },
      signal: opts.signal,
    });
    if (!downloadRes.ok || !downloadRes.body) {
      await downloadRes.body?.cancel().catch(() => undefined);
      throw new Error(`OpenCode binary download failed: HTTP ${downloadRes.status}${downloadRes.statusText ? ` ${downloadRes.statusText}` : ""}`);
    }

    const totalBytes = Number(downloadRes.headers.get("content-length") ?? 0);
    let receivedBytes = 0;
    let lastReportedPercent = 25;
    let lastReportedBytes = 0;
    const body = downloadRes.body as unknown as AsyncIterable<Uint8Array>;
    const source = Readable.from((async function* () {
      for await (const chunk of body) {
        if (opts.signal?.aborted) throw opts.signal.reason ?? new Error("OpenCode download aborted");
        receivedBytes += chunk.byteLength;
        if (totalBytes > 0) {
          const percent = Math.min(75, 25 + Math.round((receivedBytes / totalBytes) * 50));
          if (percent > lastReportedPercent) {
            lastReportedPercent = percent;
            report({
              phase: "installing",
              message: `Downloading ${asset.name} (${Math.round(receivedBytes / 1024 / 1024)} MB)…`,
              percent,
            });
          }
        } else if (receivedBytes - lastReportedBytes >= 16 * 1024 * 1024) {
          lastReportedBytes = receivedBytes;
          report({
            phase: "installing",
            message: `Downloading ${asset.name} (${Math.round(receivedBytes / 1024 / 1024)} MB)…`,
            percent: 25,
          });
        }
        yield chunk;
      }
    })());
    await pipeline(source, fs.createWriteStream(archivePath), { signal: opts.signal });
  } catch (error) {
    fetchError = error;
    await fsp.rm(archivePath, { force: true }).catch(() => undefined);
    if (opts.signal?.aborted) throw error;

    report({
      phase: "installing",
      message: `Node HTTPS failed (${describeDownloadError(error)}); retrying with system curl…`,
      percent: 25,
    });
    try {
      await downloadWithCurl(asset.url, archivePath, opts.signal);
    } catch (curlError) {
      await fsp.rm(archivePath, { force: true }).catch(() => undefined);
      if (opts.signal?.aborted) throw curlError;
      const curlDetail = describeDownloadError(curlError);
      const networkHint = /SSL_ERROR_SYSCALL|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH/i.test(curlDetail)
        ? " Check firewall or proxy access to GitHub's release-asset hosts (release-assets.githubusercontent.com and objects.githubusercontent.com), or configure HTTPS_PROXY."
        : "";
      throw new Error(
        `OpenCode release download failed via Node HTTPS and curl. Node HTTPS: ${describeDownloadError(fetchError)}; curl: ${curlDetail}.${networkHint}`,
        { cause: curlError },
      );
    }
  }

  report({ phase: "verifying", message: "Verifying SHA-256 release digest…", percent: 80 });
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(archivePath)) {
    if (opts.signal?.aborted) throw opts.signal.reason ?? new Error("OpenCode verification aborted");
    hash.update(chunk);
  }
  const actualDigest = `sha256:${hash.digest("hex")}`;
  if (asset.digest && actualDigest !== asset.digest) {
    throw new Error(`OpenCode SHA-256 mismatch! Expected ${asset.digest}, got ${actualDigest}`);
  }
  return actualDigest;
}

async function resolveAssetFromManifestOrGitHub(
  version: string,
  platform: NodeJS.Platform,
  arch: string,
  musl: boolean,
  signal?: AbortSignal,
): Promise<OpenCodeReleaseAssetSpec> {
  const key = `${platform === "win32" ? "windows" : platform}-${arch}`;
  if (version === OPENCODE_PINNED_VERSION && !musl && OPENCODE_RELEASE_MANIFEST[key]) {
    return OPENCODE_RELEASE_MANIFEST[key]!;
  }
  const assetName = getOpenCodeTargetAssetName({ platform, arch, musl });
  enableSystemCaTrust();
  const res = await fetch(`https://api.github.com/repos/anomalyco/opencode/releases/tags/${encodeURIComponent(version)}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "OpenCrew" },
    signal,
  });
  if (!res.ok) throw new Error(`Failed to fetch OpenCode release metadata (${version}): HTTP ${res.status}`);
  const release = (await res.json()) as {
    assets?: { name?: string; browser_download_url?: string; digest?: string }[];
  };
  const asset = release.assets?.find((a) => a.name === assetName);
  if (!asset?.browser_download_url) throw new Error(`Asset ${assetName} not found in release ${version}`);
  return {
    name: assetName,
    url: asset.browser_download_url,
    digest: asset.digest ?? "",
  };
}

async function locateExtractedBinary(rootDir: string, binName: string): Promise<string | null> {
  const runtimeFs = secureRoot(rootDir);
  try {
    const direct = await runtimeFs.stat(binName);
    if ((direct.mode & 0o170000) === 0o100000) return binName;
  } catch {
    // Search nested directories below the already-opened root handle.
  }
  const entries = await runtimeFs.walkDirectory(".", { maxDepth: 64 }).catch(() => []);
  return entries.find((entry) => !entry.isDirectory && entry.name === binName)?.path ?? null;
}

/**
 * OpenCrew on-demand OpenCode binary provisioner:
 * Downloads the pinned GitHub Release binary into <dataRoot>/runtimes/opencode/<version>/,
 * verifies SHA-256 against the release digest, extracts atomically via a .tmp swap,
 * clears macOS quarantine if applicable, and smoke-tests `--version`.
 */
export async function provisionOpenCode(opts: ProvisionOpenCodeOptions = {}): Promise<{ binPath: string; version: string }> {
  const version = opts.version ?? OPENCODE_PINNED_VERSION;
  const installDir = openCodeRuntimeDir(opts.dataDir, version);
  const binName = process.platform === "win32" ? "opencode.exe" : "opencode";
  const binPath = path.join(installDir, binName);
  const report = opts.onProgress ?? (() => undefined);

  if (!opts.force && fs.existsSync(binPath)) {
    const cleanVer = version.replace(/^v/, "");
    report({ phase: "done", message: `OpenCode ${cleanVer} ready in runtime cache`, percent: 100 });
    return { binPath, version: cleanVer };
  }

  report({ phase: "installing", message: `Resolving OpenCode ${version} release asset…`, percent: 8 });
  const asset = await resolveAssetFromManifestOrGitHub(
    version,
    process.platform,
    process.arch,
    isMuslLinux(),
    opts.signal,
  );

  const tmpDir = `${installDir}.tmp-${Date.now()}`;
  await fsp.mkdir(tmpDir, { recursive: true });
  const archivePath = path.join(tmpDir, asset.name);

  try {
    await downloadAndVerifyOpenCodeAsset(asset, archivePath, {
      signal: opts.signal,
      onProgress: report,
    });

    report({ phase: "verifying", message: `Extracting ${asset.name}…`, percent: 88 });
    await execFileAsync("tar", ["-xf", archivePath, "-C", tmpDir]);
    await fsp.unlink(archivePath).catch(() => undefined);

    const extractionFs = secureRoot(tmpDir);
    const extracted = await locateExtractedBinary(tmpDir, binName);
    if (!extracted) {
      throw new Error(`Extracted archive did not contain ${binName}`);
    }
    const stagedBin = path.join(tmpDir, binName);
    if (extracted !== binName) {
      await extractionFs.rename(extracted, binName);
    }

    if (process.platform !== "win32") {
      await fsp.chmod(stagedBin, 0o755);
    }
    if (process.platform === "darwin") {
      await execFileAsync("xattr", ["-d", "com.apple.quarantine", stagedBin]).catch(() => undefined);
    }

    const { stdout } = await execFileAsync(stagedBin, ["--version"]);
    const expectedNum = version.replace(/^v/, "");
    if (!stdout.includes(expectedNum)) {
      throw new Error(`OpenCode version smoke-test failed: expected ${expectedNum}, got ${stdout.trim()}`);
    }

    await fsp.mkdir(path.dirname(installDir), { recursive: true });
    await fsp.rm(installDir, { recursive: true, force: true });
    await fsp.rename(tmpDir, installDir);

    report({ phase: "done", message: `OpenCode ${expectedNum} verified & ready`, percent: 100 });
    return { binPath, version: expectedNum };
  } catch (err) {
    await fsp.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    const msg = err instanceof Error ? err.message : String(err);
    report({ phase: "error", message: msg, percent: 100 });
    throw err;
  }
}
