import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Resolve a CLI executable from PATH and common user-local installation directories. */
export async function findBinary(command: string, signal?: AbortSignal): Promise<string | null> {
  if (!command || signal?.aborted) return null;
  const pathEnv = process.env.PATH ?? "";
  const separator = process.platform === "win32" ? ";" : ":";
  const extensions = process.platform === "win32"
    ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";")
    : [""];
  const home = homedir();
  const extraDirs = [
    join(home, ".opencrew", "bin"),
    join(home, ".local", "bin"),
    join(home, ".bun", "bin"),
    join(home, ".npm-global", "bin"),
  ];
  for (const directory of [...pathEnv.split(separator).filter(Boolean), ...extraDirs]) {
    for (const extension of extensions) {
      const candidate = join(directory, `${command}${extension.toLowerCase()}`);
      if (existsSync(candidate)) return candidate;
      const upperCandidate = join(directory, `${command}${extension}`);
      if (existsSync(upperCandidate)) return upperCandidate;
    }
  }
  return null;
}
