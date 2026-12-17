import { test } from "node:test";
import assert from "node:assert/strict";
import type { FileHandle } from "node:fs/promises";
import { copyBoundedFile } from "../src/vm/bounded-copy";

function fakeSource(chunks: string[]): Pick<FileHandle, "read"> {
  let index = 0;
  return { read: async (buffer: Buffer, offset: number, length: number) => {
    const chunk = Buffer.from(chunks[index] ?? "");
    if (chunk.length > length) throw new Error("invalid test chunk");
    index++;
    chunk.copy(buffer, offset);
    return { bytesRead: chunk.length, buffer };
  } } as unknown as Pick<FileHandle, "read">;
}
function fakeDestination(maxWrite = Infinity) {
  let output = "";
  const handle = { write: async (buffer: Buffer, offset: number, length: number) => {
    const bytesWritten = Math.min(length, maxWrite);
    output += buffer.subarray(offset, offset + bytesWritten).toString();
    return { bytesWritten, buffer };
  } } as unknown as Pick<FileHandle, "write">;
  return { handle, output: () => output };
}

test("bounded snapshot copying handles short writes and exact-size files", async () => {
  const out = fakeDestination(2);
  assert.equal(await copyBoundedFile(fakeSource(["abc", "de", ""]), out.handle, 5), 5);
  assert.equal(out.output(), "abcde");
  assert.equal(await copyBoundedFile(fakeSource([""]), out.handle, 0), 0);
});

test("a file that grows past the remaining budget cannot write the extra bytes", async () => {
  const out = fakeDestination();
  await assert.rejects(copyBoundedFile(fakeSource(["abc", "def"]), out.handle, 5), /exceeded/);
  assert.equal(out.output(), "abc");
});

test("bounded copying fails instead of looping on zero-progress writes", async () => {
  const out = fakeDestination(0);
  await assert.rejects(copyBoundedFile(fakeSource(["a"]), out.handle, 5), /write progress/);
});
