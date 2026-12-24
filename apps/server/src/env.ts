import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/** Load the ignored repository-root .env for local server runs. Host environment wins. */
export async function loadLocalEnvironment(
  env: NodeJS.ProcessEnv = process.env,
  path = resolve(import.meta.dirname, "../../../.env"),
): Promise<void> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  parseLocalEnvironment(content, env);
}

/** Parse the simple KEY=value, quoted-value, and comment syntax used by .env.example. */
export function parseLocalEnvironment(content: string, env: NodeJS.ProcessEnv = process.env): void {
  for (const rawLine of content.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const match = rawLine.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const key = match[1]!;
    if (env[key] !== undefined) continue;

    let value = match[2] ?? "";
    const quote = value[0];
    if ((quote === "\"" || quote === "'") && value.length > 1) {
      const closingQuote = value.lastIndexOf(quote);
      if (closingQuote > 0) {
        const suffix = value.slice(closingQuote + 1).trim();
        if (!suffix || suffix.startsWith("#")) value = value.slice(1, closingQuote);
      }
      if (quote === "\"") {
        value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\\\/g, "\\").replace(/\\\"/g, "\"");
      }
    } else {
      const commentStart = value.search(/\s+#/);
      if (commentStart >= 0) value = value.slice(0, commentStart);
      value = value.trimEnd();
    }
    env[key] = value;
  }
}
