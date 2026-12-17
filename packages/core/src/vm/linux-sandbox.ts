import { execFile } from "node:child_process";
import { accessSync, constants as fsConstants, existsSync, statSync } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SYSTEM_BIND_PATHS = ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/lib32", "/etc/ssl/certs"] as const;
const MAX_SANDBOX_TREE_ENTRIES = 100_000;

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, String.raw`'\''`)}'`;
}

function makeSandboxEnv(input: {
  source: NodeJS.ProcessEnv;
  hostname: string;
}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
    HOME: "/home/agent",
    TMPDIR: "/tmp",
    TMP: "/tmp",
    TEMP: "/tmp",
    USER: "agent",
    LOGNAME: "agent",
    HOSTNAME: input.hostname,
    OPENCREW_VM_NET: "offline",
    OPENCREW_WORKSPACE: "/workspace",
    TERM: "xterm-256color",
    LANG: "C.UTF-8",
    LC_ALL: "C.UTF-8",
    NO_COLOR: "1",
    HTTP_PROXY: "http://127.0.0.1:0",
    HTTPS_PROXY: "http://127.0.0.1:0",
    http_proxy: "http://127.0.0.1:0",
    https_proxy: "http://127.0.0.1:0",
    ALL_PROXY: "socks5://127.0.0.1:0",
    all_proxy: "socks5://127.0.0.1:0",
  };
  for (const key of ["OPENCREW_VM_ID", "OPENCREW_AGENT_ID"] as const) {
    const value = input.source[key];
    if (value !== undefined) env[key] = value;
  }
  return env;
}

async function assertSafeTree(root: string, label: string): Promise<void> {
  const pending = [root];
  let entries = 0;
  while (pending.length) {
    const directory = pending.pop()!;
    const children = await readdir(directory);
    for (const name of children) {
      if (++entries > MAX_SANDBOX_TREE_ENTRIES) {
        throw new Error(`${label} exceeds the safe sandbox scan limit (${MAX_SANDBOX_TREE_ENTRIES} entries)`);
      }
      const path = join(directory, name);
      const info = await lstat(path);
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        pending.push(path);
        continue;
      }
      if (info.isFile()) {
        if (info.nlink > 1) throw new Error(`${label} contains a hard-linked file that could modify data outside the sandbox`);
        continue;
      }
      throw new Error(`${label} contains an unsupported special filesystem entry`);
    }
  }
}

const SANDBOX_BOOTSTRAP = String.raw`
set -eu
mount_tool="$1"
chroot_tool="$2"
hostname_tool="$3"
root="$4"
workspace="$5"
home="$6"
cwd="$7"
command="$8"
hostname="$9"

"$mount_tool" --make-rprivate /
bind_ro() {
  source="$1"
  target="$2"
  if [ -d "$source" ]; then
    "$mount_tool" --bind "$source" "$root$target"
    "$mount_tool" -o remount,bind,ro,nosuid,nodev "$root$target"
  fi
}
bind_rw() {
  source="$1"
  target="$2"
  "$mount_tool" --bind "$source" "$root$target"
  "$mount_tool" -o remount,bind,nosuid,nodev "$root$target"
}
bind_ro /usr /usr
bind_ro /bin /bin
bind_ro /sbin /sbin
bind_ro /lib /lib
bind_ro /lib64 /lib64
bind_ro /lib32 /lib32
bind_ro /etc/ssl/certs /etc/ssl/certs
bind_rw "$workspace" /workspace
bind_rw "$home" /home/agent
for device in null zero random urandom; do
  if [ -c "/dev/$device" ]; then
    "$mount_tool" --bind "/dev/$device" "$root/dev/$device"
    "$mount_tool" -o remount,bind,dev,nosuid,noexec "$root/dev/$device"
  else
    echo "required device /dev/$device is unavailable" >&2
    exit 125
  fi
done
if [ -n "$hostname_tool" ]; then
  "$hostname_tool" "$hostname" >/dev/null 2>&1 || true
fi
# chroot is not sufficient for a privileged process. Drop all capabilities and
# set no_new_privs before the untrusted command starts.
cd "$root"
exec "$chroot_tool" "$root" /usr/bin/setpriv \
  --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs \
  /bin/sh -c 'cd "$1" || exit 126; shift; /bin/sh -c "$1"; status=$?; exit "$status"' \
  opencrew-vm "$cwd" "$command"
`;

export interface LinuxSandboxTools {
  unshare: string;
  mount: string;
  chroot: string;
  hostname?: string;
}

export interface LinuxSandboxInvocation {
  executable: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  cleanup: () => Promise<void>;
}

let cachedTools: LinuxSandboxTools | null = null;

function findHostBinary(name: string): string | undefined {
  const candidates = [
    `/usr/bin/${name}`,
    `/bin/${name}`,
    `/usr/sbin/${name}`,
    `/sbin/${name}`,
  ];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      if (statSync(candidate).isFile()) {
        accessSync(candidate, fsConstants.X_OK);
        return candidate;
      }
    } catch {
      // Continue through the known system locations.
    }
  }
  return undefined;
}

export function resolveLinuxSandboxTools(): LinuxSandboxTools | null {
  if (cachedTools) return cachedTools;
  if (process.platform !== "linux") return null;
  const unshare = findHostBinary("unshare");
  const mount = findHostBinary("mount");
  const chroot = findHostBinary("chroot");
  const hostname = findHostBinary("hostname");
  if (!unshare || !mount || !chroot || !existsSync("/usr/bin/setpriv")) return null;
  cachedTools = { unshare, mount, chroot, ...(hostname ? { hostname } : {}) };
  return cachedTools;
}

function assertDirectory(path: string, label: string): Promise<void> {
  return lstat(path).then((info) => {
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`${label} must be a real directory`);
  });
}

async function makeJailRoot(root: string, cwd: string): Promise<void> {
  const directories = new Set<string>([
    "usr", "bin", "sbin", "lib", "lib64", "lib32", "workspace", "home/agent", "tmp", "var/log",
    "etc/ssl/certs", "dev",
  ]);
  for (const source of SYSTEM_BIND_PATHS) directories.add(source.slice(1));
  for (const directory of directories) await mkdir(join(root, directory), { recursive: true, mode: 0o755 });
  await mkdir(join(root, "tmp"), { recursive: true, mode: 0o1777 });
  await chmod(join(root, "tmp"), 0o1777);
  for (const device of ["null", "zero", "random", "urandom"]) {
    const target = join(root, "dev", device);
    await writeFile(target, "", { mode: 0o666 });
    await chmod(target, 0o666);
  }

  await writeFile(join(root, "etc", "passwd"), "root:x:0:0:agent:/home/agent:/bin/sh\nagent:x:1000:1000:agent:/home/agent:/bin/sh\n", { mode: 0o444 });
  await writeFile(join(root, "etc", "group"), "root:x:0:\nagent:x:1000:\n", { mode: 0o444 });
  await writeFile(join(root, "etc", "nsswitch.conf"), "passwd: files\ngroup: files\nhosts: files\n", { mode: 0o444 });
  await writeFile(join(root, "etc", "hosts"), "127.0.0.1 localhost\n::1 localhost\n", { mode: 0o444 });
  await writeFile(join(root, "etc", "resolv.conf"), "", { mode: 0o444 });
  await writeFile(join(root, "etc", "hostname"), "opencrew-vm\n", { mode: 0o444 });

  const normalizedCwd = resolve("/", cwd);
  const rel = relative("/", normalizedCwd);
  if (rel && (rel === ".." || rel.startsWith(`..${sep}`))) throw new Error("Sandbox working directory escapes its root");
  if (rel) await mkdir(join(root, rel), { recursive: true, mode: 0o755 });
}

/** Prepare an ephemeral chroot and a user/mount/PID/network namespace command. */
export async function createLinuxSandboxInvocation(input: {
  workspace: string;
  home: string;
  cwd: string;
  command: string;
  hostname: string;
  env: NodeJS.ProcessEnv;
}): Promise<LinuxSandboxInvocation> {
  const tools = resolveLinuxSandboxTools();
  if (!tools) throw new Error("Secure VM execution is unavailable: Linux unshare, mount, chroot and setpriv are required.");
  const workspacePath = resolve(input.workspace);
  const homePath = resolve(input.home);
  const workspace = await realpath(workspacePath);
  const home = await realpath(homePath);
  if (workspace !== workspacePath || home !== homePath) throw new Error("VM workspace and home paths must not traverse symlinks");
  await assertDirectory(workspace, "VM workspace");
  await assertDirectory(home, "VM agent home");
  await assertSafeTree(workspace, "VM workspace");
  await assertSafeTree(home, "VM agent home");
  const workspaceToHome = relative(workspace, home);
  const homeToWorkspace = relative(home, workspace);
  const isWithin = (path: string) => path === "" || (path !== ".." && !path.startsWith(`..${sep}`));
  if (isWithin(workspaceToHome) || isWithin(homeToWorkspace)) throw new Error("VM workspace and home mounts must be separate, non-overlapping directories");

  const root = await mkdtemp(join(tmpdir(), "opencrew-vm-sandbox-"));
  try {
    await chmod(root, 0o700);
    await makeJailRoot(root, input.cwd);
    const hostname = input.hostname.replace(/[^a-zA-Z0-9.-]/g, "-").slice(0, 63) || "opencrew-vm";
    const args = [
      "--user", "--map-root-user", "--mount", "--uts", "--ipc", "--pid", "--net", "--fork", "--kill-child=KILL",
      "--", "/bin/sh", "-c", SANDBOX_BOOTSTRAP, "opencrew-vm",
      tools.mount,
      tools.chroot,
      tools.hostname ?? "",
      root,
      workspace,
      home,
      resolve("/", input.cwd),
      input.command,
      hostname,
    ];
    return {
      executable: tools.unshare,
      args,
      cwd: root,
      env: makeSandboxEnv({ source: input.env, hostname }),
      cleanup: async () => rm(root, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(root, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

/** Probe the exact isolation primitives and verify a host-only marker stays hidden. */
export async function probeLinuxSandbox(): Promise<boolean> {
  if (process.platform !== "linux" || !resolveLinuxSandboxTools()) return false;
  const probeRoot = await mkdtemp(join(tmpdir(), "opencrew-vm-probe-"));
  try {
    const workspace = join(probeRoot, "workspace");
    const home = join(probeRoot, "home");
    await mkdir(workspace, { recursive: true, mode: 0o700 });
    await mkdir(home, { recursive: true, mode: 0o700 });
    const hostMarker = join(probeRoot, "host-only-marker");
    await writeFile(join(workspace, "inside-marker"), "sandbox-ready", { mode: 0o600 });
    await writeFile(hostMarker, "must-not-be-visible", { mode: 0o600 });
    const hostMarkerLiteral = shellQuote(hostMarker);
    const invocation = await createLinuxSandboxInvocation({
      workspace,
      home,
      cwd: "/workspace",
      command: `test "$(cat /workspace/inside-marker)" = sandbox-ready && test ! -e ${hostMarkerLiteral} && test ! -w /usr/bin && printf sandbox-ready`,
      hostname: "opencrew-vm-probe",
      env: {
        PATH: "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
        HOME: "/home/agent",
        TMPDIR: "/tmp",
        TMP: "/tmp",
        TEMP: "/tmp",
        USER: "agent",
        LOGNAME: "agent",
        LANG: "C.UTF-8",
        NO_COLOR: "1",
      },
    });
    try {
      const result = await execFileAsync(invocation.executable, invocation.args, {
        cwd: invocation.cwd,
        env: invocation.env,
        timeout: 8_000,
        maxBuffer: 64 * 1024,
      });
      return result.stdout.trim() === "sandbox-ready";
    } finally {
      await invocation.cleanup();
    }
  } catch {
    return false;
  } finally {
    await rm(probeRoot, { recursive: true, force: true });
  }
}

export function resetLinuxSandboxProbeForTests(): void {
  cachedTools = null;
}
