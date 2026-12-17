import type { FileHandle } from "node:fs/promises";

/** Copy at most `limit` bytes, failing before writing a byte beyond the limit. */
export async function copyBoundedFile(
  source: Pick<FileHandle, "read">,
  destination: Pick<FileHandle, "write">,
  limit: number,
): Promise<number> {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error("Invalid snapshot copy limit");
  const buffer = Buffer.alloc(64 * 1024);
  let total = 0;
  for (;;) {
    // Read one extra byte when necessary to detect growth without copying it.
    const wanted = Math.min(buffer.length, limit - total + 1);
    const { bytesRead } = await source.read(buffer, 0, wanted, null);
    if (!bytesRead) return total;
    if (bytesRead > limit - total) throw new Error("Snapshot copy exceeded the 25 MiB total limit; a file may have grown while being read.");
    let written = 0;
    while (written < bytesRead) {
      const result = await destination.write(buffer, written, bytesRead - written, null);
      if (result.bytesWritten <= 0) throw new Error("Snapshot copy could not make write progress.");
      written += result.bytesWritten;
    }
    total += bytesRead;
  }
}
