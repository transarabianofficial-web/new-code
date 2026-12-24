import { createRequire } from "node:module";
import {
  closeSync,
  constants,
  createReadStream,
  createWriteStream,
  fstatSync,
  openSync,
  readdirSync,
  statSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { SandboxRoot as NativeSandboxRoot } from "@cocalc/openat2";
import { isPathWithin } from "./path-safety";
import { Win32SecureRoot } from "./secure-fs-win32";

const MAX_CACHED_ROOTS = 512;
const DEFAULT_MAX_COPY_BYTES = 25 * 1024 * 1024;
const LINUX_O_PATH = 0x200000;
const FILE_TYPE_MASK = 0o170000;
const DIRECTORY_TYPE = 0o040000;
const REGULAR_FILE_TYPE = 0o100000;
const PROC_FD_DIR = "/proc/self/fd";
const createRequireFromHere = createRequire(import.meta.url);
let nativeConstructor: (new (root: string) => NativeSandboxRoot) | null | undefined;

function loadNativeConstructor(): (new (root: string) => NativeSandboxRoot) | null {
  if (nativeConstructor !== undefined) return nativeConstructor;
  nativeConstructor = null;
  if (process.platform !== "linux") return null;
  try {
    const loaded = createRequireFromHere("@cocalc/openat2") as { SandboxRoot?: new (root: string) => NativeSandboxRoot };
    nativeConstructor = loaded.SandboxRoot ?? null;
  } catch {
    nativeConstructor = null;
  }
  return nativeConstructor;
}

interface DirectoryIdentity {
  dev: bigint;
  ino: bigint;
}

/**
 * Snapshot open directory descriptors before/after SandboxRoot construction.
 * The native object intentionally keeps its openat2 root dirfd private; Linux
 * exposes that still-open descriptor through /proc/self/fd. We only retain a
 * descriptor created by the constructor whose device/inode matches the stable
 * configured root, and fail closed if the relationship is ambiguous.
 */
function directoryDescriptorSnapshot(): Map<number, DirectoryIdentity> {
  const descriptors = new Map<number, DirectoryIdentity>();
  for (const value of readdirSync(PROC_FD_DIR)) {
    if (!/^\d+$/.test(value)) continue;
    const descriptor = Number(value);
    try {
      const info = fstatSync(descriptor, { bigint: true });
      if ((info.mode & BigInt(FILE_TYPE_MASK)) !== BigInt(DIRECTORY_TYPE)) continue;
      descriptors.set(descriptor, { dev: info.dev, ino: info.ino });
    } catch {
      // readdir(/proc/self/fd) can include its own short-lived descriptor.
    }
  }
  return descriptors;
}

function sameDirectory(left: DirectoryIdentity, right: DirectoryIdentity): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

export interface SecureWriteOptions {
  mode?: number;
  /** Publish atomically only if the destination does not already exist. */
  exclusive?: boolean;
}

export interface SecureFileStat {
  size: number;
  mode: number;
  mtimeNs: number;
}

export interface SecureDirectoryEntry extends SecureFileStat {
  name: string;
  isDirectory: boolean;
}

export interface SecureTreeEntry extends SecureDirectoryEntry {
  /** Path relative to the directory passed to walkDirectory. */
  path: string;
}

export interface SecureTreeOptions {
  /** Maximum number of child-directory levels to traverse. */
  maxDepth?: number;
  /** Return true to omit this entry and not descend into it. */
  skip?: (entry: SecureTreeEntry) => boolean;
}

/**
 * Root-relative filesystem operations backed by Linux openat2 or the
 * handle-anchored Win32 backend. Both implementations reject symlink/reparse
 * traversal and avoid a realpath-then-open fallback, which cannot close a
 * rename/symlink race.
 */
export class SecureRoot {
  readonly path: string;
  readonly raceSafe = true;
  #native!: NativeSandboxRoot;
  #windows: Win32SecureRoot | null = null;
  #rootIdentity = "";
  #rootDirectoryFd = -1;

  constructor(root: string) {
    this.path = resolve(root);
    if (process.platform === "win32") {
      this.#windows = new Win32SecureRoot(this.path);
      return;
    }
    const Constructor = loadNativeConstructor();
    if (!Constructor) {
      throw new Error("Race-safe filesystem access requires Linux openat2 support and @cocalc/openat2");
    }

    const rootInfoBefore = statSync(this.path, { bigint: true });
    const descriptorsBefore = directoryDescriptorSnapshot();
    try {
      this.#native = new Constructor(this.path);
      const probe = `.opencrew-openat2-probe-${randomBytes(8).toString("hex")}`;
      try {
        this.#native.stat(probe);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith("ENOENT:")) throw error;
      }
    } catch (error) {
      throw new Error("Could not establish a race-safe filesystem root", { cause: error });
    }

    const rootInfo = statSync(this.path, { bigint: true });
    if (!sameDirectory(rootInfoBefore, rootInfo)) {
      throw new Error("The secure filesystem root changed while its openat2 handle was created");
    }
    const descriptorsAfter = directoryDescriptorSnapshot();
    const newDirectoryDescriptors = [...descriptorsAfter.entries()].filter(
      ([descriptor]) => !descriptorsBefore.has(descriptor),
    );
    if (
      newDirectoryDescriptors.length !== 1 ||
      !sameDirectory(newDirectoryDescriptors[0]![1], rootInfo)
    ) {
      throw new Error("Could not identify the openat2 root directory handle; refusing unsafe enumeration");
    }
    this.#rootDirectoryFd = newDirectoryDescriptors[0]![0];
    this.#rootIdentity = `${rootInfo.dev}:${rootInfo.ino}`;
  }

  /** Detect when a cached path was removed and recreated at a different inode. */
  isCurrentPath(): boolean {
    if (this.#windows) return this.#windows.isCurrentPath();
    try {
      const rootInfo = statSync(this.path, { bigint: true });
      return this.#rootIdentity === `${rootInfo.dev}:${rootInfo.ino}`;
    } catch {
      return false;
    }
  }

  /** Return a normalized root-relative path, rejecting lexical escapes. */
  relativePath(candidate: string): string | null {
    return relativePathWithin(this.path, candidate);
  }

  async mkdir(candidate: string, mode = 0o755): Promise<void> {
    const local = this.relativePath(candidate);
    if (local === null) throw new Error("Path is outside the secure root");
    if (local === ".") return;
    if (this.#windows) this.#windows.mkdir(local, true, mode);
    else this.#native.mkdir(local, true, mode);
  }

  async readText(candidate: string): Promise<string> {
    const local = this.relativePath(candidate);
    if (!local || local === ".") throw new Error("Path is outside the secure root");
    const fd = this.#openRead(local);
    const stream = createReadStream(this.path, { fd, encoding: "utf8", autoClose: true });
    const closed = this.#releaseDescriptorOnClose(stream, fd);
    const chunks: string[] = [];
    try {
      for await (const chunk of stream) chunks.push(String(chunk));
      return chunks.join("");
    } finally {
      await closed;
    }
  }

  async readBuffer(candidate: string, maxBytes = Number.MAX_SAFE_INTEGER): Promise<Buffer> {
    const local = this.relativePath(candidate);
    if (!local || local === ".") throw new Error("Path is outside the secure root");
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new Error("Invalid maximum file size");

    const fd = this.#openRead(local);
    const stream = createReadStream(this.path, { fd, autoClose: true });
    const closed = this.#releaseDescriptorOnClose(stream, fd);
    const chunks: Buffer[] = [];
    let length = 0;
    try {
      for await (const chunk of stream) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (buffer.length > maxBytes - length) {
          stream.destroy();
          throw new Error("File exceeds the allowed read size");
        }
        chunks.push(buffer);
        length += buffer.length;
      }
      return Buffer.concat(chunks, length);
    } finally {
      await closed;
    }
  }

  async stat(candidate: string): Promise<SecureFileStat> {
    const local = this.relativePath(candidate);
    if (!local || local === ".") throw new Error("Path is outside the secure root");
    const nativeStat = this.#windows ? this.#windows.stat(local) : this.#native.stat(local);
    return { size: nativeStat.size, mode: nativeStat.mode, mtimeNs: nativeStat.mtimeNs };
  }

  /** List one directory through the openat2 root descriptor, never by its mutable pathname. */
  async readDirectory(candidate: string): Promise<SecureDirectoryEntry[]> {
    const local = this.relativePath(candidate);
    if (local === null) throw new Error("Path is outside the secure root");
    if (this.#windows) return this.#windows.readDirectory(local);
    const directoryFd = this.#openDirectory(local);
    try {
      return this.#readDirectoryEntries(directoryFd);
    } finally {
      closeSync(directoryFd);
    }
  }

  /** Walk a tree while retaining descriptor-anchored parent directories. */
  async walkDirectory(candidate: string, options: SecureTreeOptions = {}): Promise<SecureTreeEntry[]> {
    const local = this.relativePath(candidate);
    if (local === null) throw new Error("Path is outside the secure root");
    const maxDepth = options.maxDepth ?? 0;
    if (!Number.isSafeInteger(maxDepth) || maxDepth < 0 || maxDepth > 64) {
      throw new Error("Invalid secure directory walk depth");
    }
    if (this.#windows) return this.#windows.walkDirectory(local, options);
    const rootFd = this.#openDirectory(local);
    const entries: SecureTreeEntry[] = [];
    try {
      this.#walkDirectoryFd(rootFd, "", 0, maxDepth, options.skip, entries);
      return entries;
    } finally {
      closeSync(rootFd);
    }
  }

  #openRead(local: string): number {
    return this.#windows ? this.#windows.openRead(local) : this.#native.openRead(local);
  }

  #openWrite(local: string, create: boolean, truncate: boolean, append: boolean, mode: number): number {
    return this.#windows
      ? this.#windows.openWrite(local, create, truncate, append, mode)
      : this.#native.openWrite(local, create, truncate, append, mode);
  }

  #releaseDescriptor(fd: number): void {
    this.#windows?.releaseDescriptor(fd);
  }

  #releaseDescriptorOnClose(
    stream: { once(event: "close", listener: () => void): unknown },
    fd: number,
  ): Promise<void> {
    if (!this.#windows) return Promise.resolve();
    return new Promise((resolve) => {
      stream.once("close", () => {
        this.#windows?.releaseDescriptor(fd);
        resolve();
      });
    });
  }

  #openDirectory(local: string): number {
    let currentFd = openSync(
      `${PROC_FD_DIR}/${this.#rootDirectoryFd}`,
      constants.O_RDONLY | constants.O_DIRECTORY,
    );
    try {
      if (local === ".") return currentFd;
      for (const component of local.split("/")) {
        if (!component || component === "." || component === ".." || component.includes("\0")) {
          throw new Error("Invalid directory component");
        }
        const nextFd = openSync(
          `${PROC_FD_DIR}/${currentFd}/${component}`,
          constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
        );
        const previousFd = currentFd;
        currentFd = nextFd;
        closeSync(previousFd);
      }
      return currentFd;
    } catch (error) {
      try { closeSync(currentFd); } catch { /* already closed */ }
      throw error;
    }
  }

  #readDirectoryEntries(directoryFd: number): SecureDirectoryEntry[] {
    const descriptorPath = `${PROC_FD_DIR}/${directoryFd}`;
    const entries: SecureDirectoryEntry[] = [];
    for (const name of readdirSync(descriptorPath)) {
      if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\0")) continue;
      let entryFd: number | undefined;
      try {
        entryFd = openSync(`${descriptorPath}/${name}`, LINUX_O_PATH | constants.O_NOFOLLOW);
        const info = fstatSync(entryFd, { bigint: true });
        const type = Number(info.mode & BigInt(FILE_TYPE_MASK));
        if (type !== DIRECTORY_TYPE && type !== REGULAR_FILE_TYPE) continue;
        entries.push({
          name,
          isDirectory: type === DIRECTORY_TYPE,
          size: Number(info.size),
          mode: Number(info.mode),
          mtimeNs: Number(info.mtimeNs),
        });
      } catch {
        // The entry may have been removed while the directory was enumerated.
      } finally {
        if (entryFd !== undefined) closeSync(entryFd);
      }
    }
    return entries;
  }

  #walkDirectoryFd(
    directoryFd: number,
    prefix: string,
    depth: number,
    maxDepth: number,
    skip: SecureTreeOptions["skip"],
    output: SecureTreeEntry[],
  ): void {
    const descriptorPath = `${PROC_FD_DIR}/${directoryFd}`;
    for (const name of readdirSync(descriptorPath)) {
      if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\0")) continue;
      let entryFd: number | undefined;
      try {
        entryFd = openSync(`${descriptorPath}/${name}`, LINUX_O_PATH | constants.O_NOFOLLOW);
        const info = fstatSync(entryFd, { bigint: true });
        const type = Number(info.mode & BigInt(FILE_TYPE_MASK));
        if (type !== DIRECTORY_TYPE && type !== REGULAR_FILE_TYPE) continue;
        const path = prefix ? `${prefix}/${name}` : name;
        const entry: SecureTreeEntry = {
          path,
          name,
          isDirectory: type === DIRECTORY_TYPE,
          size: Number(info.size),
          mode: Number(info.mode),
          mtimeNs: Number(info.mtimeNs),
        };
        if (skip?.(entry)) continue;
        output.push(entry);
        if (type !== DIRECTORY_TYPE || depth >= maxDepth) continue;

        let childFd: number | undefined;
        try {
          childFd = openSync(
            `${descriptorPath}/${name}`,
            constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
          );
          const childInfo = fstatSync(childFd, { bigint: true });
          if (childInfo.dev === info.dev && childInfo.ino === info.ino) {
            this.#walkDirectoryFd(childFd, path, depth + 1, maxDepth, skip, output);
          }
        } catch {
          // Skip recursion if the directory was renamed or replaced after enumeration.
        } finally {
          if (childFd !== undefined) closeSync(childFd);
        }
      } catch {
        // The entry may have been removed while the directory was enumerated.
      } finally {
        if (entryFd !== undefined) closeSync(entryFd);
      }
    }
  }

  async writeFile(candidate: string, data: string | Buffer, options: SecureWriteOptions = {}): Promise<void> {
    const local = this.relativePath(candidate);
    if (!local || local === ".") throw new Error("Path is outside the secure root");
    const mode = options.mode ?? 0o644;
    const parent = dirname(local).split(sep).join("/");
    if (parent && parent !== ".") await this.mkdir(parent);

    if (options.exclusive) {
      const temporary = [parent === "." ? "" : parent, `.${basename(local)}.${randomBytes(16).toString("hex")}.tmp`]
        .filter(Boolean)
        .join("/");
      const fd = this.#openWrite(temporary, true, true, false, mode);
      try {
        await writeToDescriptor(this.path, fd, data, () => this.#releaseDescriptor(fd));
        if (this.#windows) this.#windows.renameNoReplace(temporary, local);
        else this.#native.renameNoReplace(temporary, local);
      } catch (error) {
        try {
          if (this.#windows) this.#windows.unlink(temporary);
          else this.#native.unlink(temporary);
        } catch { /* best-effort cleanup */ }
        throw error;
      }
      return;
    }

    const fd = this.#openWrite(local, true, true, false, mode);
    await writeToDescriptor(this.path, fd, data, () => this.#releaseDescriptor(fd));
  }

  async copyFrom(
    sourceRoot: SecureRoot,
    sourcePath: string,
    destinationPath: string,
    maxBytes = DEFAULT_MAX_COPY_BYTES,
  ): Promise<void> {
    const sourceLocal = sourceRoot.relativePath(sourcePath);
    const destinationLocal = this.relativePath(destinationPath);
    if (!sourceLocal || sourceLocal === "." || !destinationLocal || destinationLocal === ".") {
      throw new Error("Copy path is outside the secure root");
    }
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new Error("Invalid maximum copy size");
    const metadata = await sourceRoot.stat(sourceLocal);
    if (metadata.size < 0 || metadata.size > maxBytes || (metadata.mode & 0o170000) !== 0o100000) {
      throw new Error("Source is not a regular file within the allowed copy size");
    }
    const data = await sourceRoot.readBuffer(sourceLocal, maxBytes);
    await this.writeFile(destinationLocal, data, { mode: 0o644 });
  }

  async rename(source: string, destination: string): Promise<void> {
    const localSource = this.relativePath(source);
    const localDestination = this.relativePath(destination);
    if (!localSource || localSource === "." || !localDestination || localDestination === ".") {
      throw new Error("Rename path is outside the secure root");
    }
    if (this.#windows) this.#windows.rename(localSource, localDestination);
    else this.#native.rename(localSource, localDestination);
  }

  async unlink(candidate: string): Promise<void> {
    const local = this.relativePath(candidate);
    if (!local || local === ".") throw new Error("Path is outside the secure root");
    if (this.#windows) this.#windows.unlink(local);
    else this.#native.unlink(local);
  }

  async rm(candidate: string, recursive = true, force = true): Promise<void> {
    const local = this.relativePath(candidate);
    if (!local || local === ".") throw new Error("Path is outside the secure root");
    if (this.#windows) await this.#windows.rm(local, recursive, force);
    else await this.#native.rm(local, recursive, force);
  }
}

const rootCache = new Map<string, SecureRoot>();

/** Pure lexical containment helper; filesystem safety still comes from SecureRoot's syscalls. */
export function relativePathWithin(root: string, candidate: string): string | null {
  const lexicalRoot = resolve(root);
  const absolute = resolve(lexicalRoot, candidate);
  if (!isPathWithin(lexicalRoot, absolute)) return null;
  const local = relative(lexicalRoot, absolute);
  return local ? local.split(sep).join("/") : ".";
}

export function secureRoot(root: string): SecureRoot {
  const resolved = resolve(root);
  const cached = rootCache.get(resolved);
  if (cached?.isCurrentPath()) return cached;
  if (cached) rootCache.delete(resolved);
  const created = new SecureRoot(resolved);
  rootCache.set(resolved, created);
  if (rootCache.size > MAX_CACHED_ROOTS) {
    const oldest = rootCache.keys().next().value;
    if (oldest !== undefined && oldest !== resolved) rootCache.delete(oldest);
  }
  return created;
}

/** True when a supported race-safe filesystem root can be constructed; unsupported backends fail closed. */
export function raceSafeFilesystemAvailable(root: string): boolean {
  try {
    return secureRoot(root).raceSafe;
  } catch {
    return false;
  }
}

async function writeToDescriptor(
  rootPath: string,
  fd: number,
  data: string | Buffer,
  onClose?: () => void,
): Promise<void> {
  const output = createWriteStream(rootPath, { fd, autoClose: true });
  const closed = onClose
    ? new Promise<void>((resolve) => {
        output.once("close", () => {
          onClose();
          resolve();
        });
      })
    : null;
  try {
    await pipeline(Readable.from([data]), output);
  } finally {
    if (closed) await closed;
  }
}
