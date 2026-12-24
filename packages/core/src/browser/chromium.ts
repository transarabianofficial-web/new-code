import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export interface BundledChromium {
  /** Absolute path to the chromium executable. */
  executable: string;
  /** Extra env needed to load the bundled shared libraries. */
  env: NodeJS.ProcessEnv;
  /** Extra CLI args recommended for this build. */
  args: string[];
}

let cached: BundledChromium | null | undefined;

/**
 * Resolve a Chromium executable.
 *
 * Order: explicit env → system Chrome/Chromium → @sparticuz/chromium (npm-installed
 * fallback so OpenCrew works on machines without a browser package).
 */
export async function resolveChromium(env: NodeJS.ProcessEnv = process.env): Promise<BundledChromium | null> {
  if (cached !== undefined && env === process.env) return cached;
  const explicit = env.OPENCREW_CHROMIUM_PATH;
  if (explicit && existsSync(explicit)) {
    const result = { executable: explicit, env: {}, args: [] };
    if (env === process.env) cached = result;
    return result;
  }
  const system = findSystemChromium(env);
  if (system) {
    const result = { executable: system, env: {}, args: [] };
    if (env === process.env) cached = result;
    return result;
  }
  const bundled = await loadBundledChromium(env);
  if (env === process.env) cached = bundled;
  return bundled;
}

export function findSystemChromium(env: NodeJS.ProcessEnv = process.env): string | null {
  const home = process.env.HOME ?? "";
  const candidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/snap/bin/chromium",
    "/opt/google/chrome/chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    join(home, "AppData", "Local", "Google", "Chrome", "Application", "chrome.exe"),
    join(home, ".cache", "opencrew", "chromium", "chrome"),
    join(home, ".opencrew", "chromium", "chrome"),
    env.CHROME_PATH ?? "",
    env.CHROMIUM_PATH ?? "",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

async function loadBundledChromium(env: NodeJS.ProcessEnv): Promise<BundledChromium | null> {
  try {
    const imported = (await import("@sparticuz/chromium")) as unknown as {
      default?: SparticuzChromium;
    } & SparticuzChromium;
    const chromium = imported.default ?? imported;
    // Graphics mode adds ~30MB of SwiftShader; the virtual browser only needs DOM/CDP.
    chromium.setGraphicsMode = false;
    const executable = await chromium.executablePath();
    if (!executable || !existsSync(executable)) return null;
    // @sparticuz/chromium only extracts its AL2023 shared libs on Lambda. On a normal
    // Linux box we need them too, so inflate them ourselves and point the loader at them.
    const libDir = join(executable, "..", "al2023", "lib");
    const fontDir = join(executable, "..", "fonts");
    if (process.platform === "linux" && !existsSync(join(libDir, "libnspr4.so"))) {
      const require = createRequire(import.meta.url);
      // package.json is not exported by @sparticuz/chromium; resolve its entry
      // and walk up from build/index.js to the package root instead.
      const pkgDir = dirname(dirname(require.resolve("@sparticuz/chromium")));
      const binDir = join(pkgDir, "bin");
      const lambdafsPath = join(pkgDir, "build", "lambdafs.js");
      const lambdafs = (await import(pathToFileURL(lambdafsPath).href)) as unknown as {
        inflate?: (path: string) => Promise<string>;
      };
      if (lambdafs.inflate && existsSync(join(binDir, "al2023.tar.br"))) {
        await lambdafs.inflate(join(binDir, "al2023.tar.br")).catch(() => undefined);
        await lambdafs.inflate(join(binDir, "fonts.tar.br")).catch(() => undefined);
      }
    }
    const ldPath = [libDir, env.LD_LIBRARY_PATH].filter(Boolean).join(":");
    return {
      executable,
      env: {
        LD_LIBRARY_PATH: ldPath,
        FONTCONFIG_PATH: fontDir,
      },
      args: chromium.args ?? [],
    };
  } catch {
    return null;
  }
}

interface SparticuzChromium {
  args: string[];
  setGraphicsMode: boolean;
  executablePath(input?: string): Promise<string>;
}

export function resetChromiumCache(): void {
  cached = undefined;
}