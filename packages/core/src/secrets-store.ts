import { lstat, mkdir, readFile, rmdir } from "node:fs/promises";
import { lstatSync, readFileSync } from "node:fs";
import { writeJsonAtomic } from "./util";

/** Read existing credentials without converting corruption into an empty file. */
export async function readSecretsFile(file: string): Promise<Record<string, unknown>> {
  let contents: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      contents = await readFile(file, "utf8");
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Cannot read the credentials file; no credentials were changed.", { cause: error });
      }
      try {
        await lstat(file);
      } catch (statError) {
        if ((statError as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw new Error("Cannot inspect the credentials file; no credentials were changed.", { cause: statError });
      }
      // A writer may have atomically replaced the file between readFile and lstat.
      // Retry once if the file now exists; a persistent ENOENT still fails closed,
      // which also preserves the dangling-symlink check.
      if (attempt === 1) throw new Error("Cannot read the credentials file; no credentials were changed.", { cause: error });
    }
  }
  if (contents === undefined) throw new Error("Cannot read the credentials file; no credentials were changed.");
  return parseSecrets(contents);
}

function parseSecrets(contents: string): Record<string, unknown> {
  let value: unknown;
  try { value = JSON.parse(contents); } catch (error) {
    throw new Error("Credentials file is invalid JSON; no credentials were changed. Inspect it and restore a trusted backup.", { cause: error });
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Credentials file is not a JSON object; no credentials were changed.");
  const secrets = value as Record<string, unknown>;
  for (const key of ["browserToken", "sofaApiKey", "openjevApiKey"]) {
    if (key in secrets && typeof secrets[key] !== "string") throw new Error(`Credentials file field ${key} is invalid; no credentials were changed.`);
  }
  return secrets;
}

export function readSecretsFileSync(file: string): Record<string, unknown> {
  let contents: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      contents = readFileSync(file, "utf8");
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Cannot read the credentials file; no credentials were changed.", { cause: error });
      }
      try {
        lstatSync(file);
      } catch (statError) {
        if ((statError as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw new Error("Cannot inspect the credentials file; no credentials were changed.", { cause: statError });
      }
      if (attempt === 1) throw new Error("Cannot read the credentials file; no credentials were changed.", { cause: error });
    }
  }
  if (contents === undefined) throw new Error("Cannot read the credentials file; no credentials were changed.");
  return parseSecrets(contents);
}

/**
 * Serialize cooperating writers across processes. A crashed writer can leave a
 * lock behind: we intentionally do not guess whether it is safe to remove.
 */
export async function updateSecretsFile<T>(file: string, change: (secrets: Record<string, unknown>) => { changed: boolean; result: T }): Promise<T> {
  const lock = `${file}.lock`;
  const deadline = Date.now() + 5000;
  for (;;) {
    try { await mkdir(lock, { mode: 0o700 }); break; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw new Error("Cannot lock the credentials file; no credentials were changed.", { cause: error });
      if (Date.now() >= deadline) throw new Error("Credentials file is locked. Check whether another process is active; inspect any stale lock before removing it.");
      await new Promise(resolve => setTimeout(resolve, 40));
    }
  }
  let failure: unknown;
  try {
    const secrets = await readSecretsFile(file);
    const { changed, result } = change(secrets);
    if (changed) await writeJsonAtomic(file, secrets);
    return result;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try { await rmdir(lock); } catch (error) {
      if (failure) throw new AggregateError([failure, error], "Credentials operation failed and its lock could not be removed; inspect the data directory.");
      throw new Error("Credentials operation completed, but its lock could not be removed; inspect the data directory before retrying.", { cause: error });
    }
  }
}
