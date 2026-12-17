// Secret redaction. OpenCrew redacts every log/export/send path
// for API keys, bearer tokens and high-entropy blobs before they reach a client or disk log.

const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "codiv", re: /\bsk-codiv-[A-Za-z0-9_-]{12,}\b/g },
  { name: "openjev-env", re: /\b(?:OPENJEV_API_KEY|TYPESAFE_API_KEY|openjevApiKey)\s*[:=]\s*["']?[A-Za-z0-9._~+/-]{12,}["']?/gi },
  { name: "openai", re: /\bsk-[A-Za-z0-9_-]{16,}\b/g },
  { name: "anthropic", re: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g },
  { name: "google", re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { name: "github", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: "github-pat", re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: "composio", re: /\bck_[A-Za-z0-9_-]{14,}\b/g },
  { name: "sofa", re: /\b(?:SOFA_API_KEY|STACKOVERFLOW_AGENTS_API_KEY|sofaApiKey)\s*[:=]\s*["']?[A-Za-z0-9._~+/-]{12,}["']?/gi },
  { name: "slack", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g },
  { name: "aws", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "bearer", re: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi },
  { name: "groq", re: /\bgsk_[A-Za-z0-9]{20,}\b/g },
  { name: "xai", re: /\bxai-[A-Za-z0-9]{20,}\b/g },
  { name: "npm", re: /\bnpm_[A-Za-z0-9]{20,}\b/g },
  { name: "private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g },
];

const RUNTIME_SECRETS = new Set<string>();

/** Registers an in-memory credential value (e.g. from local secrets.json/env) so redactText scrubs it everywhere without hardcoding. */
export function registerRuntimeSecret(secret: string | undefined | null): void {
  const clean = typeof secret === "string" ? secret.trim() : "";
  if (clean.length >= 12) RUNTIME_SECRETS.add(clean);
}

export function redactText(input: string): string {
  let out = input;
  for (const secret of RUNTIME_SECRETS) {
    if (out.includes(secret)) {
      const visible = secret.slice(0, 4);
      out = out.split(secret).join(`${visible}…[redacted:secret]`);
    }
  }
  for (const { name, re } of PATTERNS) {
    out = out.replace(re, (match) => {
      const visible = match.slice(0, Math.min(6, Math.floor(match.length / 4)));
      return `${visible}…[redacted:${name}]`;
    });
  }
  return out;
}

/** Deep-redact string fields. Used on snapshot export and log writes. */
export function redactValue<T>(value: T): T {
  if (typeof value === "string") return redactText(value) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => redactValue(item)) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (/key|secret|token|password|authorization/i.test(key) && typeof item === "string" && item.length > 0) {
        out[key] = "[redacted]";
        continue;
      }
      out[key] = redactValue(item);
    }
    return out as T;
  }
  return value;
}