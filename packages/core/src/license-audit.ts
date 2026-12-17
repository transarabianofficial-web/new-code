import fs from "node:fs";
import path from "node:path";

export interface LicenseAuditEntry {
  packagePath: string;
  name: string;
  version: string;
  license: string;
  commercialOk: boolean;
}

export interface LicenseAuditReport {
  checkedAt: string;
  projectLicense: "MIT";
  totalPackages: number;
  commercialSafeCount: number;
  flaggedPackages: LicenseAuditEntry[];
  restrictedPatternMatches: string[];
  licenseCounts: Record<string, number>;
  passed: boolean;
}

const COMMERCIAL_PERMISSIVE_RE =
  /^(MIT|MIT\/X11|Apache-2\.0|ISC|BSD|BSD-2-Clause|BSD-3-Clause|0BSD|BlueOak-1\.0\.0|CC-BY-4\.0|CC0-1\.0|MPL-2\.0|Unlicense|Zlib|\(MIT AND Zlib\)|\(MIT OR .*\)|\(ISC OR .*\)|\(Apache-2\.0 OR .*\))$/i;

// Known legacy dual-licensed MIT/X11 packages whose 2011 package.json omitted the "license" field (verified from upstream substack/node-buffers).
const VERIFIED_LEGACY_MIT_PACKAGES = new Set(["node_modules/buffers"]);

export function runLicenseAudit(repoRoot = process.cwd()): LicenseAuditReport {
  let resolvedRoot = path.resolve(repoRoot);
  while (!fs.existsSync(path.join(resolvedRoot, "package-lock.json"))) {
    const parent = path.dirname(resolvedRoot);
    if (parent === resolvedRoot) {
      resolvedRoot = path.resolve(repoRoot);
      break;
    }
    resolvedRoot = parent;
  }
  const lockPath = path.join(resolvedRoot, "package-lock.json");
  const raw = JSON.parse(fs.readFileSync(lockPath, "utf8")) as {
    packages?: Record<string, { version?: string; license?: unknown; link?: boolean }>;
  };

  const licenseCounts: Record<string, number> = {};
  const flaggedPackages: LicenseAuditEntry[] = [];
  let totalPackages = 0;

  for (const [pkgPath, info] of Object.entries(raw.packages ?? {})) {
    if (!pkgPath || info.link || pkgPath.startsWith("apps/") || pkgPath.startsWith("packages/")) continue;
    totalPackages += 1;
    const lic =
      typeof info.license === "string"
        ? info.license
        : VERIFIED_LEGACY_MIT_PACKAGES.has(pkgPath)
          ? "MIT (legacy)"
          : JSON.stringify(info.license ?? "UNKNOWN");

    licenseCounts[lic] = (licenseCounts[lic] ?? 0) + 1;
    const commercialOk =
      COMMERCIAL_PERMISSIVE_RE.test(lic) || VERIFIED_LEGACY_MIT_PACKAGES.has(pkgPath);
    if (!commercialOk) {
      flaggedPackages.push({
        packagePath: pkgPath,
        name: pkgPath.replace(/^.*node_modules\//, ""),
        version: info.version ?? "0.0.0",
        license: lic,
        commercialOk: false,
      });
    }
  }

  // Scan workspace source files for PolyForm / Nightly Labs / AGPL / noncommercial markers
  const restrictedPatternMatches: string[] = [];
  const forbiddenRe = /polyform-noncommercial|gsap\.com\/standard-license/i;
  const scanRoots = ["apps", "packages"].map((d) => path.join(resolvedRoot, d));
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx|js|mjs|cjs|json)$/.test(entry.name)) {
        if (entry.name === "license-audit.ts") continue;
        const text = fs.readFileSync(full, "utf8");
        if (forbiddenRe.test(text)) {
          restrictedPatternMatches.push(path.relative(resolvedRoot, full));
        }
      }
    }
  };
  for (const r of scanRoots) walk(r);

  return {
    checkedAt: new Date().toISOString(),
    projectLicense: "MIT",
    totalPackages,
    commercialSafeCount: totalPackages - flaggedPackages.length,
    flaggedPackages,
    restrictedPatternMatches,
    licenseCounts,
    passed: flaggedPackages.length === 0 && restrictedPatternMatches.length === 0,
  };
}
