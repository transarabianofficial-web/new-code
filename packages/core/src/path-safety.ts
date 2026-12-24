import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

/** Check lexical containment using path boundaries (not a vulnerable string prefix). */
export function isPathWithin(root: string, candidate: string): boolean {
  const relativePath = relative(resolve(root), resolve(candidate));
  return relativePath === "" || (
    relativePath !== ".." &&
    !relativePath.startsWith(`..${sep}`) &&
    !isAbsolute(relativePath)
  );
}

/**
 * Best-effort, path-based containment check for diagnostics and legacy callers.
 * This is vulnerable to a rename/symlink race if its returned path is opened later;
 * security-sensitive filesystem access must use SecureRoot instead.
 */
export async function safePathWithin(root: string, candidate: string, allowMissing = false): Promise<string | null> {
  const lexicalRoot = resolve(root);
  const lexicalTarget = resolve(lexicalRoot, candidate);
  if (!isPathWithin(lexicalRoot, lexicalTarget)) return null;

  const canonicalRoot = await realpath(lexicalRoot).catch(() => null);
  if (!canonicalRoot) return null;

  let existing = lexicalTarget;
  while (true) {
    const canonicalExisting = await realpath(existing).catch(() => null);
    if (canonicalExisting) {
      if (!isPathWithin(canonicalRoot, canonicalExisting)) return null;
      if (existing === lexicalTarget) return canonicalExisting;
      return allowMissing ? lexicalTarget : null;
    }
    if (!allowMissing) return null;
    const parent = dirname(existing);
    if (parent === existing || !isPathWithin(lexicalRoot, parent)) return null;
    existing = parent;
  }
}
