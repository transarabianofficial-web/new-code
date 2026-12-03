import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { mkdirSync } from "node:fs";

export interface DataPaths {
  root: string;
  dbFile: string;
  workspacesRoot: string;
  logsDir: string;
  skillsDir: string;
  uploadsDir: string;
  secretsFile: string;
}

let cached: DataPaths | null = null;

export function dataPaths(overrideRoot?: string): DataPaths {
  if (cached && !overrideRoot) return cached;
  const root = resolve(
    overrideRoot ?? process.env.OPENCREW_DATA_DIR ?? join(homedir(), ".opencrew"),
  );
  const paths: DataPaths = {
    root,
    dbFile: join(root, "opencrew.json"),
    workspacesRoot: join(root, "workspaces"),
    logsDir: join(root, "logs"),
    skillsDir: join(root, "skills"),
    uploadsDir: join(root, "uploads"),
    secretsFile: join(root, "secrets.json"),
  };
  for (const dir of [paths.root, paths.workspacesRoot, paths.logsDir, paths.skillsDir, paths.uploadsDir]) {
    mkdirSync(dir, { recursive: true });
  }
  cached = paths;
  return paths;
}