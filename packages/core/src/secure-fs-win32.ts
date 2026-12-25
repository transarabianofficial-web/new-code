import { createRequire } from "node:module";
import { basename, win32 } from "node:path";
import type { SecureDirectoryEntry, SecureFileStat, SecureTreeEntry, SecureTreeOptions } from "./secure-fs";

const INVALID_HANDLE_VALUE = 0xffff_ffff_ffff_ffffn;
const GENERIC_READ = 0x8000_0000;
const GENERIC_WRITE = 0x4000_0000;
const DELETE_ACCESS = 0x0001_0000;
const FILE_LIST_DIRECTORY = 0x0000_0001;
const FILE_ADD_FILE = 0x0000_0002;
const FILE_ADD_SUBDIRECTORY = 0x0000_0004;
const FILE_TRAVERSE = 0x0000_0020;
const FILE_READ_ATTRIBUTES = 0x0000_0080;
const SYNCHRONIZE = 0x0010_0000;
const GENERIC_FILE_READ_SYNC = (GENERIC_READ | FILE_READ_ATTRIBUTES | SYNCHRONIZE) >>> 0;
const GENERIC_FILE_READ_WRITE_SYNC = (GENERIC_READ | GENERIC_WRITE | FILE_READ_ATTRIBUTES | SYNCHRONIZE) >>> 0;
const FILE_SHARE_READ = 0x0000_0001;
const FILE_SHARE_WRITE = 0x0000_0002;
const OPEN_EXISTING = 3;
const FILE_OPEN = 1;
const FILE_CREATE = 2;
const FILE_ATTRIBUTE_NORMAL = 0x0000_0080;
const FILE_ATTRIBUTE_DIRECTORY = 0x0000_0010;
const FILE_ATTRIBUTE_REPARSE_POINT = 0x0000_0400;
const FILE_FLAG_BACKUP_SEMANTICS = 0x0200_0000;
const FILE_FLAG_OPEN_REPARSE_POINT = 0x0020_0000;
const FILE_DIRECTORY_FILE = 0x0000_0001;
const FILE_SYNCHRONOUS_IO_NONALERT = 0x0000_0020;
const FILE_NON_DIRECTORY_FILE = 0x0000_0040;
const FILE_OPEN_FOR_BACKUP_INTENT = 0x0000_4000;
const FILE_OPEN_REPARSE_POINT = 0x0020_0000;
const OBJ_CASE_INSENSITIVE = 0x0000_0040;
const FILE_ATTRIBUTE_TAG_INFO_CLASS = 9;
const FILE_STANDARD_INFO_CLASS = 1;
const FILE_BASIC_INFO_CLASS = 0;
const FILE_ID_INFO_CLASS = 18;
const FILE_DIRECTORY_INFORMATION_CLASS = 1;
const FILE_RENAME_INFORMATION_CLASS = 10;
const FILE_DISPOSITION_INFORMATION_CLASS = 13;
const STATUS_NO_MORE_FILES = 0x8000_0006;
const STATUS_BUFFER_OVERFLOW = 0x8000_0005;
const FILETIME_TO_UNIX_EPOCH_TICKS = 116_444_736_000_000_000n;
const WINDOWS_MAX_RELATIVE_PATH_UNITS = 32_767;
const WINDOWS_MAX_COMPONENT_UNITS = 255;
const WINDOWS_COMPONENT_INVALID = /[<>:"|?*\u0000-\u001f]/;
const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|CLOCK\$|COM[1-9¹²³]|LPT[1-9¹²³])(?:\..*)?$/i;

const NATIVE_DIRECTORY_ACCESS =
  FILE_LIST_DIRECTORY | FILE_ADD_FILE | FILE_ADD_SUBDIRECTORY | FILE_TRAVERSE | FILE_READ_ATTRIBUTES | SYNCHRONIZE;

type Handle = bigint;
type AsyncNativeFunction = ((...args: any[]) => any) & { async: (...args: any[]) => void };
type NativeApi = {
  createFile: (...args: any[]) => any;
  closeHandle: (...args: any[]) => any;
  getLastError: (...args: any[]) => any;
  getInformation: (...args: any[]) => any;
  getFinalPath: (...args: any[]) => any;
  setFilePointer: (...args: any[]) => any;
  setEndOfFile: (...args: any[]) => any;
  readFile: AsyncNativeFunction;
  writeFile: AsyncNativeFunction;
  ntCreateFile: (...args: any[]) => any;
  ntQueryDirectoryFile: (...args: any[]) => any;
  ntSetInformationFile: (...args: any[]) => any;
  ntStatusToDosError: (...args: any[]) => any;
  address: (value: any) => bigint;
};

const requireFromHere = createRequire(import.meta.url);
type KoffiModule = typeof import("koffi").default;
let koffiModule: KoffiModule | undefined;
let nativeApi: NativeApi | undefined;

function api(): NativeApi {
  if (nativeApi) return nativeApi;
  if (process.platform !== "win32" || process.arch !== "x64") {
    throw new Error("The native Windows secure filesystem backend currently supports Windows x64 only");
  }
  const koffi = koffiModule ??= requireFromHere("koffi") as KoffiModule;
  const kernel = koffi.load("kernel32.dll");
  const ntdll = koffi.load("ntdll.dll");
  nativeApi = {
    createFile: kernel.func("void * __stdcall CreateFileW(const char16_t *name, uint32_t access, uint32_t share, void *security, uint32_t disposition, uint32_t flags, void *templateHandle)"),
    closeHandle: kernel.func("bool __stdcall CloseHandle(void *handle)"),
    getLastError: kernel.func("uint32_t __stdcall GetLastError()"),
    getInformation: kernel.func("bool __stdcall GetFileInformationByHandleEx(void *handle, int informationClass, void *buffer, uint32_t bufferSize)"),
    getFinalPath: kernel.func("uint32_t __stdcall GetFinalPathNameByHandleW(void *handle, void *buffer, uint32_t bufferSize, uint32_t flags)"),
    setFilePointer: kernel.func("bool __stdcall SetFilePointerEx(void *handle, int64_t distance, void *newPosition, uint32_t moveMethod)"),
    setEndOfFile: kernel.func("bool __stdcall SetEndOfFile(void *handle)"),
    readFile: kernel.func("bool __stdcall ReadFile(void *handle, _Out_ void *buffer, uint32_t bytesToRead, _Out_ uint32_t *bytesRead, void *overlapped)") as AsyncNativeFunction,
    writeFile: kernel.func("bool __stdcall WriteFile(void *handle, const void *buffer, uint32_t bytesToWrite, _Out_ uint32_t *bytesWritten, void *overlapped)") as AsyncNativeFunction,
    ntCreateFile: ntdll.func("int32_t __stdcall NtCreateFile(void *fileHandle, uint32_t desiredAccess, void *objectAttributes, void *ioStatusBlock, void *allocationSize, uint32_t fileAttributes, uint32_t shareAccess, uint32_t createDisposition, uint32_t createOptions, void *eaBuffer, uint32_t eaLength)"),
    ntQueryDirectoryFile: ntdll.func("int32_t __stdcall NtQueryDirectoryFile(void *handle, void *event, void *apcRoutine, void *apcContext, void *ioStatusBlock, void *fileInformation, uint32_t length, int informationClass, uint8_t returnSingleEntry, void *fileName, uint8_t restartScan)"),
    ntSetInformationFile: ntdll.func("int32_t __stdcall NtSetInformationFile(void *handle, void *ioStatusBlock, void *fileInformation, uint32_t length, int informationClass)"),
    ntStatusToDosError: ntdll.func("uint32_t __stdcall RtlNtStatusToDosError(int32_t status)"),
    address: (value) => koffi.address(value),
  };
  return nativeApi;
}

function win32Error(code: number, action: string): NodeJS.ErrnoException {
  const codeName = code === 2 || code === 3
    ? "ENOENT"
    : code === 5 || code === 1314 || code === 1920
      ? "EACCES"
      : code === 80 || code === 183
        ? "EEXIST"
        : code === 32 || code === 33
          ? "EBUSY"
          : code === 145
            ? "ENOTEMPTY"
            : code === 267
              ? "ENOTDIR"
              : code === 87 || code === 123
                ? "EINVAL"
                : `WIN32_${code}`;
  const error = new Error(`${codeName}: ${action} failed (Windows error ${code})`) as NodeJS.ErrnoException;
  error.code = codeName;
  return error;
}

function fail(action: string): never {
  throw win32Error(Number(api().getLastError()), action);
}

function failNt(status: number, action: string): never {
  const errorCode = Number(api().ntStatusToDosError(status));
  throw win32Error(errorCode, action);
}

function callAsync<T>(nativeFunction: AsyncNativeFunction, ...args: any[]): Promise<T> {
  return new Promise((resolve, reject) => {
    nativeFunction.async(...args, (error: unknown, result: T) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

function isNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT";
}

function isExists(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "EEXIST";
}

function extendedAbsolutePath(path: string): string {
  const absolute = win32.resolve(path);
  if (absolute.startsWith("\\\\?\\")) return absolute;
  if (absolute.startsWith("\\\\")) return `\\\\?\\UNC\\${absolute.slice(2)}`;
  return `\\\\?\\${absolute}`;
}

function normalizedHandlePath(path: string): string {
  return path.replaceAll("/", "\\").replace(/[\\]+$/, "");
}

export function parseWin32RelativePath(local: string): string[] {
  if (local.length > WINDOWS_MAX_RELATIVE_PATH_UNITS) throw new Error("Windows relative path is too long");
  if (local === ".") return [];
  if (!local || local.startsWith("/") || local.includes("\\") || local.includes("\0") || win32.isAbsolute(local)) {
    throw new Error("Path is outside the secure root");
  }
  const components = local.split("/");
  for (const component of components) {
    if (
      !component || component.length > WINDOWS_MAX_COMPONENT_UNITS ||
      component === "." || component === ".." ||
      component.includes(":") || WINDOWS_COMPONENT_INVALID.test(component) ||
      /[. ]$/.test(component) || WINDOWS_RESERVED_NAME.test(component)
    ) {
      throw new Error("Invalid Windows path component");
    }
  }
  return components;
}

interface HandleMetadata {
  isDirectory: boolean;
  isReparsePoint: boolean;
  size: number;
  mtimeNs: number;
  mode: number;
}

interface OpenDirectory {
  handle: Handle;
  path: string;
}

interface DirectoryChain {
  handle: Handle;
  handles: Handle[];
  close: () => void;
}

interface OpenedParent {
  parentHandle: Handle;
  leaf: string;
  handles: Handle[];
}

interface WindowsEntry extends SecureDirectoryEntry {
  isReparsePoint: boolean;
}

/**
 * Handle-anchored Win32 filesystem operations for Windows x64. The configured
 * root is opened once to establish its identity; every later child open, create,
 * delete, rename, and directory enumeration is relative to a pinned directory
 * handle via NtCreateFile/NtSetInformationFile/NtQueryDirectoryFile. Each
 * component is handled separately with FILE_OPEN_REPARSE_POINT, so symlinks,
 * junctions, and other reparse points are never traversed.
 */
export class Win32SecureRoot {
  readonly path: string;
  readonly raceSafe = true;
  readonly #rootFinalPath: string;
  readonly #rootIdentity: string;

  constructor(root: string) {
    if (process.platform !== "win32" || process.arch !== "x64") {
      throw new Error("Win32SecureRoot requires Windows x64");
    }
    this.path = win32.resolve(root);
    const handle = this.#openRootPath();
    try {
      const finalPath = this.#finalPath(handle);
      const metadata = this.#metadata(handle);
      if (!metadata.isDirectory || metadata.isReparsePoint) {
        throw new Error("The secure filesystem root must be a normal directory, not a reparse point");
      }
      this.#rootFinalPath = finalPath;
      this.#rootIdentity = this.#fileIdentity(handle);
    } finally {
      this.#close(handle);
    }
  }

  isCurrentPath(): boolean {
    let handle: Handle | undefined;
    try {
      handle = this.#openRootPath();
      return this.#fileIdentity(handle) === this.#rootIdentity &&
        normalizedHandlePath(this.#finalPath(handle)) === normalizedHandlePath(this.#rootFinalPath);
    } catch {
      return false;
    } finally {
      if (handle !== undefined) this.#close(handle);
    }
  }

  mkdir(local: string, recursive = true, mode = 0o755): void {
    void mode;
    const components = parseWin32RelativePath(local);
    if (!components.length) return;
    const root = this.#openRoot();
    const handles: Handle[] = [root.handle];
    let parentHandle = root.handle;
    try {
      for (let index = 0; index < components.length; index += 1) {
        const component = components[index]!;
        try {
          const child = this.#openDirectoryHandle(parentHandle, component);
          handles.push(child);
          parentHandle = child;
          continue;
        } catch (error) {
          if (!isNotFound(error)) throw error;
          if (!recursive && index < components.length - 1) throw error;
        }

        let child: Handle;
        try {
          child = this.#createDirectoryHandle(parentHandle, component);
        } catch (error) {
          if (!isExists(error)) throw error;
          child = this.#openDirectoryHandle(parentHandle, component);
        }
        handles.push(child);
        parentHandle = child;
      }
    } finally {
      this.#closeMany(handles);
    }
  }

  async readText(local: string): Promise<string> {
    return (await this.readBuffer(local)).toString("utf8");
  }

  async readBuffer(local: string, maxBytes = Number.MAX_SAFE_INTEGER): Promise<Buffer> {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) throw new Error("Invalid maximum file size");
    const { parentHandle, leaf, handles } = this.#openParent(local);
    let handle: Handle | undefined;
    try {
      handle = this.#openRelativeObject(
        parentHandle,
        leaf,
        GENERIC_FILE_READ_SYNC,
        FILE_OPEN,
        FILE_ATTRIBUTE_NORMAL,
        FILE_NON_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
        "openRead",
      );
      this.#assertRegularFile(handle, "openRead");
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      while (true) {
        const buffer = Buffer.alloc(256 * 1024);
        const bytesRead = Buffer.alloc(4);
        const success = await callAsync<boolean>(api().readFile, handle, buffer, buffer.length, bytesRead, null);
        if (!success) throw new Error("EIO: ReadFile failed for a secure Windows file");
        const count = bytesRead.readUInt32LE(0);
        if (count === 0) break;
        if (count > maxBytes - totalBytes) throw new Error("File exceeds the allowed read size");
        chunks.push(buffer.subarray(0, count));
        totalBytes += count;
      }
      return Buffer.concat(chunks, totalBytes);
    } finally {
      if (handle !== undefined) this.#close(handle);
      this.#closeMany(handles);
    }
  }

  async writeFile(local: string, data: string | Buffer, createOnly = false): Promise<void> {
    const { parentHandle, leaf, handles } = this.#openParent(local);
    let handle: Handle | undefined;
    try {
      if (createOnly) {
        handle = this.#openRelativeObject(
          parentHandle,
          leaf,
          GENERIC_FILE_READ_WRITE_SYNC,
          FILE_CREATE,
          FILE_ATTRIBUTE_NORMAL,
          FILE_NON_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
          "create secure file exclusively",
        );
      } else {
        try {
          handle = this.#openRelativeObject(
            parentHandle,
            leaf,
            GENERIC_FILE_READ_WRITE_SYNC,
            FILE_OPEN,
            FILE_ATTRIBUTE_NORMAL,
            FILE_NON_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
            "openWrite",
          );
        } catch (error) {
          if (!isNotFound(error)) throw error;
          handle = this.#openRelativeObject(
            parentHandle,
            leaf,
            GENERIC_FILE_READ_WRITE_SYNC,
            FILE_CREATE,
            FILE_ATTRIBUTE_NORMAL,
            FILE_NON_DIRECTORY_FILE | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
            "create secure file",
          );
        }
      }
      this.#assertRegularFile(handle, "openWrite");
      const native = api();
      if (!native.setFilePointer(handle, 0n, null, 0) || !native.setEndOfFile(handle)) {
        fail("truncate secure file");
      }
      const buffer = typeof data === "string" ? Buffer.from(data) : data;
      let offset = 0;
      while (offset < buffer.length) {
        const chunk = buffer.subarray(offset, Math.min(offset + 256 * 1024, buffer.length));
        const bytesWritten = Buffer.alloc(4);
        const success = await callAsync<boolean>(native.writeFile, handle, chunk, chunk.length, bytesWritten, null);
        if (!success) throw new Error("EIO: WriteFile failed for a secure Windows file");
        const count = bytesWritten.readUInt32LE(0);
        if (count === 0) throw new Error("EIO: WriteFile made no progress for a secure Windows file");
        offset += count;
      }
    } finally {
      if (handle !== undefined) this.#close(handle);
      this.#closeMany(handles);
    }
  }

  #entryMetadata(local: string): HandleMetadata {
    const components = parseWin32RelativePath(local);
    if (!components.length) {
      const root = this.#openRoot();
      try {
        return this.#metadata(root.handle);
      } finally {
        this.#close(root.handle);
      }
    }
    const { parentHandle, leaf, handles } = this.#openParent(local);
    let handle: Handle | undefined;
    try {
      handle = this.#openRelativeObject(
        parentHandle,
        leaf,
        FILE_READ_ATTRIBUTES,
        FILE_OPEN,
        FILE_ATTRIBUTE_NORMAL,
        FILE_OPEN_FOR_BACKUP_INTENT | FILE_OPEN_REPARSE_POINT,
        "stat",
      );
      return this.#metadata(handle);
    } finally {
      if (handle !== undefined) this.#close(handle);
      this.#closeMany(handles);
    }
  }

  stat(local: string): SecureFileStat {
    const metadata = this.#entryMetadata(local);
    if (metadata.isReparsePoint) throw new Error("Reparse points are not followed inside the secure root");
    return { size: metadata.size, mode: metadata.mode, mtimeNs: metadata.mtimeNs };
  }

  readDirectory(local: string): SecureDirectoryEntry[] {
    return this.#listDirectory(local, false).map(({ isReparsePoint: _isReparsePoint, ...entry }) => entry);
  }

  walkDirectory(local: string, options: SecureTreeOptions = {}): SecureTreeEntry[] {
    const maxDepth = options.maxDepth ?? 0;
    if (!Number.isSafeInteger(maxDepth) || maxDepth < 0 || maxDepth > 64) {
      throw new Error("Invalid secure directory walk depth");
    }
    const output: SecureTreeEntry[] = [];
    const walk = (directory: string, prefix: string, depth: number) => {
      for (const entry of this.#listDirectory(directory, false)) {
        const path = prefix ? `${prefix}/${entry.name}` : entry.name;
        const treeEntry: SecureTreeEntry = { ...entry, path };
        if (options.skip?.(treeEntry)) continue;
        output.push(treeEntry);
        if (entry.isDirectory && depth < maxDepth) {
          try {
            walk(directory === "." ? entry.name : `${directory}/${entry.name}`, path, depth + 1);
          } catch {
            // The directory may have been replaced or removed after it was listed.
          }
        }
      }
    };
    walk(local, "", 0);
    return output;
  }

  async rename(source: string, destination: string): Promise<void> {
    this.#move(source, destination, true);
  }

  async renameNoReplace(source: string, destination: string): Promise<void> {
    this.#move(source, destination, false);
  }

  async unlink(local: string): Promise<void> {
    const { parentHandle, leaf, handles } = this.#openParent(local);
    let handle: Handle | undefined;
    try {
      handle = this.#openRelativeObject(
        parentHandle,
        leaf,
        DELETE_ACCESS | FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        FILE_OPEN,
        FILE_ATTRIBUTE_NORMAL,
        FILE_OPEN_FOR_BACKUP_INTENT | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
        "unlink",
      );
      const metadata = this.#metadata(handle);
      if (metadata.isDirectory) throw new Error("Cannot unlink a directory");
      if (metadata.isReparsePoint) throw new Error("Reparse points are not followed inside the secure root");
      this.#markForDeletion(handle, "unlink");
    } finally {
      if (handle !== undefined) this.#close(handle);
      this.#closeMany(handles);
    }
  }

  async rm(local: string, recursive = true, force = true): Promise<void> {
    let metadata: HandleMetadata;
    try {
      metadata = this.#entryMetadata(local);
    } catch (error) {
      if (force && isNotFound(error)) return;
      throw error;
    }
    if (metadata.isReparsePoint || !metadata.isDirectory) {
      await this.#deleteFileEntry(local);
      return;
    }
    if (recursive) {
      for (const entry of this.#listDirectory(local, true)) {
        const child = local === "." ? entry.name : `${local}/${entry.name}`;
        if (entry.isReparsePoint) await this.#deleteFileEntry(child);
        else await this.rm(child, true, force);
      }
    }
    await this.#deleteFileEntry(local);
  }

  #move(source: string, destination: string, replaceExisting: boolean): void {
    const from = this.#openParent(source);
    let to: OpenedParent | undefined;
    let sourceHandle: Handle | undefined;
    try {
      to = this.#openParent(destination);
      sourceHandle = this.#openRelativeObject(
        from.parentHandle,
        from.leaf,
        DELETE_ACCESS | FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        FILE_OPEN,
        FILE_ATTRIBUTE_NORMAL,
        FILE_OPEN_FOR_BACKUP_INTENT | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
        "rename source",
      );
      const name = Buffer.from(to.leaf, "utf16le");
      const renameInfo = Buffer.alloc(20 + name.length);
      renameInfo.writeUInt8(replaceExisting ? 1 : 0, 0);
      renameInfo.writeBigUInt64LE(to.parentHandle, 8);
      renameInfo.writeUInt32LE(name.length, 16);
      name.copy(renameInfo, 20);
      this.#setInformation(sourceHandle, renameInfo, FILE_RENAME_INFORMATION_CLASS, "rename secure path");
    } finally {
      if (sourceHandle !== undefined) this.#close(sourceHandle);
      this.#closeMany(from.handles);
      if (to) this.#closeMany(to.handles);
    }
  }

  async #deleteFileEntry(local: string): Promise<void> {
    const { parentHandle, leaf, handles } = this.#openParent(local);
    let handle: Handle | undefined;
    try {
      handle = this.#openRelativeObject(
        parentHandle,
        leaf,
        DELETE_ACCESS | FILE_READ_ATTRIBUTES | SYNCHRONIZE,
        FILE_OPEN,
        FILE_ATTRIBUTE_NORMAL,
        FILE_OPEN_FOR_BACKUP_INTENT | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
        "remove secure path",
      );
      this.#markForDeletion(handle, "remove secure path");
    } finally {
      if (handle !== undefined) this.#close(handle);
      this.#closeMany(handles);
    }
  }

  #markForDeletion(handle: Handle, action: string): void {
    const disposition = Buffer.from([1]);
    this.#setInformation(handle, disposition, FILE_DISPOSITION_INFORMATION_CLASS, action);
  }

  #setInformation(handle: Handle, information: Buffer, informationClass: number, action: string): void {
    const ioStatusBlock = Buffer.alloc(16);
    const status = Number(api().ntSetInformationFile(
      handle,
      ioStatusBlock,
      information,
      information.length,
      informationClass,
    ));
    if (status < 0) failNt(status, action);
  }

  #listDirectory(local: string, includeReparsePoints: boolean): WindowsEntry[] {
    const chain = this.#openDirectoryChain(parseWin32RelativePath(local));
    try {
      const entries: WindowsEntry[] = [];
      for (const name of this.#enumerateDirectoryNames(chain.handle)) {
        let components: string[];
        try {
          components = parseWin32RelativePath(name);
        } catch {
          continue;
        }
        if (components.length !== 1) continue;
        let handle: Handle | undefined;
        try {
          handle = this.#openRelativeObject(
            chain.handle,
            name,
            FILE_READ_ATTRIBUTES,
            FILE_OPEN,
            FILE_ATTRIBUTE_NORMAL,
            FILE_OPEN_FOR_BACKUP_INTENT | FILE_OPEN_REPARSE_POINT,
            "list directory entry",
          );
          const metadata = this.#metadata(handle);
          if (metadata.isReparsePoint && !includeReparsePoints) continue;
          if (!metadata.isDirectory && (metadata.mode & 0o170000) !== 0o100000) continue;
          entries.push({
            name,
            isDirectory: metadata.isDirectory,
            size: metadata.size,
            mode: metadata.mode,
            mtimeNs: metadata.mtimeNs,
            isReparsePoint: metadata.isReparsePoint,
          });
        } catch {
          // Skip an entry removed or replaced while the directory was enumerated.
        } finally {
          if (handle !== undefined) this.#close(handle);
        }
      }
      return entries;
    } finally {
      chain.close();
    }
  }

  #enumerateDirectoryNames(directoryHandle: Handle): string[] {
    const names: string[] = [];
    let restartScan = true;
    while (true) {
      const information = Buffer.alloc(64 * 1024);
      const ioStatusBlock = Buffer.alloc(16);
      const status = Number(api().ntQueryDirectoryFile(
        directoryHandle,
        null,
        null,
        null,
        ioStatusBlock,
        information,
        information.length,
        FILE_DIRECTORY_INFORMATION_CLASS,
        0,
        null,
        restartScan ? 1 : 0,
      ));
      restartScan = false;
      const unsignedStatus = status >>> 0;
      if (unsignedStatus === STATUS_NO_MORE_FILES) break;
      if (status < 0 && unsignedStatus !== STATUS_BUFFER_OVERFLOW) {
        failNt(status, "enumerate secure directory");
      }
      const bytesReturned = Number(ioStatusBlock.readBigUInt64LE(8));
      if (bytesReturned <= 0) break;
      const boundedLength = Math.min(bytesReturned, information.length);
      let offset = 0;
      while (offset + 64 <= boundedLength) {
        const nextEntryOffset = information.readUInt32LE(offset);
        const nameLength = information.readUInt32LE(offset + 60);
        const nameStart = offset + 64;
        const nameEnd = nameStart + nameLength;
        if (nameLength % 2 !== 0 || nameEnd > boundedLength) {
          throw new Error("Windows returned a malformed directory entry");
        }
        names.push(information.toString("utf16le", nameStart, nameEnd));
        if (nextEntryOffset === 0) break;
        if (nextEntryOffset < 64 || offset + nextEntryOffset > boundedLength) {
          throw new Error("Windows returned an invalid directory entry offset");
        }
        offset += nextEntryOffset;
      }
    }
    return names;
  }

  #openParent(local: string): OpenedParent {
    const components = parseWin32RelativePath(local);
    if (!components.length) throw new Error("The secure root itself cannot be used as a file");
    const chain = this.#openDirectoryChain(components.slice(0, -1));
    return { parentHandle: chain.handle, leaf: components.at(-1)!, handles: chain.handles };
  }

  #openDirectoryChain(components: string[]): DirectoryChain {
    const root = this.#openRoot();
    const handles = [root.handle];
    let handle = root.handle;
    try {
      for (const component of components) {
        handle = this.#openDirectoryHandle(handle, component);
        handles.push(handle);
      }
      return { handle, handles, close: () => this.#closeMany(handles) };
    } catch (error) {
      this.#closeMany(handles);
      throw error;
    }
  }

  #openRoot(): OpenDirectory {
    const handle = this.#openRootPath();
    try {
      if (this.#fileIdentity(handle) !== this.#rootIdentity) {
        throw new Error("The secure filesystem root changed after it was opened");
      }
      const path = this.#finalPath(handle);
      if (normalizedHandlePath(path) !== normalizedHandlePath(this.#rootFinalPath)) {
        throw new Error("The secure filesystem root resolved to a different directory");
      }
      return { handle, path };
    } catch (error) {
      this.#close(handle);
      throw error;
    }
  }

  #openRootPath(): Handle {
    return this.#createRootFile(
      this.path,
      NATIVE_DIRECTORY_ACCESS,
      OPEN_EXISTING,
      FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT,
    );
  }

  #openDirectoryHandle(parentHandle: Handle, component: string): Handle {
    const handle = this.#openRelativeObject(
      parentHandle,
      component,
      NATIVE_DIRECTORY_ACCESS,
      FILE_OPEN,
      FILE_ATTRIBUTE_DIRECTORY,
      FILE_DIRECTORY_FILE | FILE_OPEN_FOR_BACKUP_INTENT | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
      "open directory",
    );
    try {
      const metadata = this.#metadata(handle);
      if (!metadata.isDirectory || metadata.isReparsePoint) {
        throw new Error("Directory traversal through Windows reparse points is refused");
      }
      return handle;
    } catch (error) {
      this.#close(handle);
      throw error;
    }
  }

  #createDirectoryHandle(parentHandle: Handle, component: string): Handle {
    const handle = this.#openRelativeObject(
      parentHandle,
      component,
      NATIVE_DIRECTORY_ACCESS,
      FILE_CREATE,
      FILE_ATTRIBUTE_DIRECTORY,
      FILE_DIRECTORY_FILE | FILE_OPEN_FOR_BACKUP_INTENT | FILE_SYNCHRONOUS_IO_NONALERT | FILE_OPEN_REPARSE_POINT,
      "create directory",
    );
    try {
      const metadata = this.#metadata(handle);
      if (!metadata.isDirectory || metadata.isReparsePoint) {
        throw new Error("Created path is not a normal Windows directory");
      }
      return handle;
    } catch (error) {
      this.#close(handle);
      throw error;
    }
  }

  #openRelativeObject(
    parentHandle: Handle,
    component: string,
    desiredAccess: number,
    disposition: number,
    fileAttributes: number,
    createOptions: number,
    action: string,
  ): Handle {
    const components = parseWin32RelativePath(component);
    if (components.length !== 1) throw new Error("A single safe Windows path component is required");
    const native = api();
    const nameBytes = Buffer.from(`${component}\0`, "utf16le");
    const unicodeString = Buffer.alloc(16);
    unicodeString.writeUInt16LE(component.length * 2, 0);
    unicodeString.writeUInt16LE(nameBytes.length, 2);
    unicodeString.writeBigUInt64LE(native.address(nameBytes), 8);

    const objectAttributes = Buffer.alloc(48);
    objectAttributes.writeUInt32LE(objectAttributes.length, 0);
    objectAttributes.writeBigUInt64LE(parentHandle, 8);
    objectAttributes.writeBigUInt64LE(native.address(unicodeString), 16);
    objectAttributes.writeUInt32LE(OBJ_CASE_INSENSITIVE, 24);

    const fileHandle = Buffer.alloc(8);
    const ioStatusBlock = Buffer.alloc(16);
    const status = Number(native.ntCreateFile(
      fileHandle,
      desiredAccess,
      objectAttributes,
      ioStatusBlock,
      null,
      fileAttributes,
      FILE_SHARE_READ | FILE_SHARE_WRITE,
      disposition,
      createOptions,
      null,
      0,
    ));
    if (status < 0) failNt(status, `${action} (${basename(component)})`);
    const handle = fileHandle.readBigUInt64LE(0);
    if (!handle || handle === -1n || handle === INVALID_HANDLE_VALUE) {
      throw new Error(`Windows returned an invalid handle for ${action}`);
    }
    return handle;
  }

  #assertRegularFile(handle: Handle, action: string): void {
    const metadata = this.#metadata(handle);
    if (metadata.isReparsePoint || metadata.isDirectory || (metadata.mode & 0o170000) !== 0o100000) {
      throw new Error(`${action} requires a regular file inside the secure root`);
    }
  }

  #metadata(handle: Handle): HandleMetadata {
    const native = api();
    const attributes = Buffer.alloc(8);
    if (!native.getInformation(handle, FILE_ATTRIBUTE_TAG_INFO_CLASS, attributes, attributes.length)) {
      fail("GetFileInformationByHandleEx(FileAttributeTagInfo)");
    }
    const fileAttributes = attributes.readUInt32LE(0);
    const reparsePoint = Boolean(fileAttributes & FILE_ATTRIBUTE_REPARSE_POINT);
    const isDirectory = Boolean(fileAttributes & FILE_ATTRIBUTE_DIRECTORY);

    const standard = Buffer.alloc(24);
    if (!native.getInformation(handle, FILE_STANDARD_INFO_CLASS, standard, standard.length)) {
      fail("GetFileInformationByHandleEx(FileStandardInfo)");
    }
    const size = Number(standard.readBigInt64LE(8));
    const basic = Buffer.alloc(40);
    let mtimeNs = 0;
    if (native.getInformation(handle, FILE_BASIC_INFO_CLASS, basic, basic.length)) {
      const windowsTicks = basic.readBigInt64LE(16);
      mtimeNs = Number((windowsTicks - FILETIME_TO_UNIX_EPOCH_TICKS) * 100n);
    }
    const fileType = isDirectory ? 0o040000 : 0o100000;
    const mode = fileType | (isDirectory ? 0o755 : 0o644);
    return { isDirectory, isReparsePoint: reparsePoint, size, mode, mtimeNs };
  }

  #fileIdentity(handle: Handle): string {
    const buffer = Buffer.alloc(24);
    if (!api().getInformation(handle, FILE_ID_INFO_CLASS, buffer, buffer.length)) {
      fail("GetFileInformationByHandleEx(FileIdInfo)");
    }
    return `${buffer.readBigUInt64LE(0)}:${buffer.subarray(8).toString("hex")}`;
  }

  #finalPath(handle: Handle): string {
    const native = api();
    const buffer = Buffer.alloc(65_536);
    const charCount = Number(native.getFinalPath(handle, buffer, buffer.length / 2, 0));
    if (charCount === 0) fail("GetFinalPathNameByHandleW");
    if (charCount >= buffer.length / 2) throw new Error("The resolved Windows path exceeds the supported limit");
    return buffer.toString("utf16le", 0, charCount * 2).replace(/\0+$/, "");
  }

  #createRootFile(path: string, access: number, disposition: number, flags: number): Handle {
    const handle = api().createFile(
      extendedAbsolutePath(path),
      access,
      FILE_SHARE_READ | FILE_SHARE_WRITE,
      null,
      disposition,
      FILE_ATTRIBUTE_NORMAL | flags,
      null,
    ) as Handle;
    if (!handle || handle === -1n || handle === INVALID_HANDLE_VALUE) {
      fail(`CreateFileW(${basename(path)})`);
    }
    return handle;
  }

  #close(handle: Handle): void {
    try { api().closeHandle(handle); } catch { /* best-effort handle cleanup */ }
  }

  #closeMany(handles: Handle[]): void {
    for (let index = handles.length - 1; index >= 0; index -= 1) this.#close(handles[index]!);
  }
}
