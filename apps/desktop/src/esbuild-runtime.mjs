import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Point esbuild at its unpacked executable when running from an electron-builder ASAR.
 * Electron's child_process wrapper does not reliably resolve executable paths inside ASARs.
 */
export function configurePackagedEsbuildBinary(
  resourcesPath,
  { platform = process.platform, arch = process.arch, env = process.env } = {},
) {
  if (!resourcesPath || env.ESBUILD_BINARY_PATH) return undefined;

  const executable = platform === "win32" ? "esbuild.exe" : join("bin", "esbuild");
  const binaryPath = join(
    resourcesPath,
    "app.asar.unpacked",
    "node_modules",
    "@esbuild",
    `${platform}-${arch}`,
    executable,
  );
  if (!existsSync(binaryPath)) return undefined;

  env.ESBUILD_BINARY_PATH = binaryPath;
  return binaryPath;
}

/** Keep the static web bundle on disk so the handle-based secure filesystem can read it. */
export function configurePackagedWebDirectory(resourcesPath, { env = process.env } = {}) {
  if (!resourcesPath || env.OPENCREW_WEB_DIR) return undefined;

  const webDirectory = join(resourcesPath, "app.asar.unpacked", "apps", "web", "dist");
  if (!existsSync(join(webDirectory, "index.html"))) return undefined;

  env.OPENCREW_WEB_DIR = webDirectory;
  return webDirectory;
}
