import { createHmac, randomBytes } from "node:crypto";
import { readSecretsFile, updateSecretsFile } from "../secrets-store";
import { dataPaths } from "../paths";

/** Deterministically scope a local control-plane credential to one configured agent. */
export function deriveAgentControlToken(masterToken: string, agentId: string): string {
  if (!masterToken || !agentId) throw new Error("A master token and agent ID are required");
  return createHmac("sha256", masterToken).update(`opencrew-agent-control:v1:${agentId}`).digest("base64url");
}

export async function resolveAgentControlToken(input: {
  token?: string;
  agentId?: string;
  dataDir?: string;
}): Promise<string> {
  if (!input.agentId) throw new Error("An agent identity is required to resolve a scoped control credential");
  const provided = input.token?.trim() ?? "";
  const usable = provided && !provided.startsWith("••••") && provided !== "[redacted]";
  const masterToken = usable ? provided : await browserToken(input.dataDir);
  return deriveAgentControlToken(masterToken, input.agentId);
}

/**
 * Local shared secret for the browser HTTP API. The MCP bridge runs in a child process
 * spawned by an agent CLI, so it needs a stable token that survives server restarts.
 */
export async function browserToken(dataDir?: string): Promise<string> {
  const envTok = process.env.OPENCREW_BROWSER_TOKEN?.trim();
  if (envTok && !envTok.startsWith("••••") && envTok !== "[redacted]") return envTok;
  const file = dataPaths(dataDir).secretsFile;
  const existing = await readSecretsFile(file);
  if (typeof existing.browserToken === "string" && existing.browserToken.length >= 24) return existing.browserToken;
  return updateSecretsFile(file, (secrets) => {
    if (typeof secrets.browserToken === "string" && secrets.browserToken.length >= 24) return { changed: false, result: secrets.browserToken };
    const token = randomBytes(24).toString("base64url");
    secrets.browserToken = token;
    return { changed: true, result: token };
  });
}
