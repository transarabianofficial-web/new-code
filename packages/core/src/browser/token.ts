import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dataPaths } from "../paths";

/**
 * Local shared secret for the browser HTTP API. The MCP bridge runs in a child process
 * spawned by an agent CLI, so it needs a stable token that survives server restarts.
 */
export async function browserToken(dataDir?: string): Promise<string> {
  if (process.env.OPENCREW_BROWSER_TOKEN) return process.env.OPENCREW_BROWSER_TOKEN;
  const file = dataPaths(dataDir).secretsFile;
  let secrets: Record<string, string> = {};
  try {
    secrets = JSON.parse(await readFile(file, "utf8")) as Record<string, string>;
  } catch {
    secrets = {};
  }
  if (typeof secrets.browserToken === "string" && secrets.browserToken.length >= 24) {
    return secrets.browserToken;
  }
  const token = randomBytes(24).toString("base64url");
  secrets.browserToken = token;
  await writeFile(file, `${JSON.stringify(secrets, null, 2)}\n`, { encoding: "utf8", mode: 0o600 }).catch(() => undefined);
  return token;
}
