import assert from "node:assert/strict";
import test from "node:test";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { AgentRuntime } from "../src/runtime";
import { dataPaths } from "../src/paths";
import { Store } from "../src/store";
import { isPathWithin, safePathWithin } from "../src/path-safety";

test("workspace paths enforce lexical boundaries instead of string-prefix matches", async () => {
  const parent = await mkdtemp(join(tmpdir(), "opencrew-path-safe-"));
  const root = join(parent, "workspace");
  const sibling = join(parent, "workspace-elsewhere");
  try {
    await mkdir(root);
    await mkdir(sibling);
    await writeFile(join(root, "inside.txt"), "inside");
    await writeFile(join(sibling, "secret.txt"), "outside");

    assert.equal(isPathWithin(root, join(root, "inside.txt")), true);
    assert.equal(isPathWithin(root, sibling), false);
    assert.equal(await safePathWithin(root, "inside.txt"), await realpath(join(root, "inside.txt")));
    assert.equal(await safePathWithin(root, "../workspace-elsewhere/secret.txt"), null);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("runtime workspace listing and reads ignore symlink escapes and traversal", async (t) => {
  if (process.platform === "win32") {
    t.skip("directory symlink creation may require elevated privileges on Windows");
    return;
  }

  const parent = await mkdtemp(join(tmpdir(), "opencrew-runtime-path-"));
  const outside = join(parent, "outside");
  try {
    await mkdir(outside);
    await writeFile(join(outside, "secret.txt"), "outside secret");
    const store = new Store(join(parent, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(parent, "workspaces") });
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({ name: "Path Guard", provider: "opencode", model: "opencode/big-pickle" });
    const workspace = runtime.workspaceFor(agent);
    await symlink(outside, join(workspace, "escape"), "dir");

    assert.equal(await runtime.readWorkspaceFile(agent.id, "escape/secret.txt"), null);
    assert.equal(await runtime.readWorkspaceFile(agent.id, "../../outside/secret.txt"), null);
    const files = await runtime.listWorkspace(agent.id);
    assert.equal(files.some((file) => file.name === "escape"), false);

    const linkedWorkspace = join(parent, "workspace-link");
    await symlink(outside, linkedWorkspace, "dir");
    const linkedAgent = store.upsertAgent({ ...agent, id: "agent_linked_workspace", workspacePath: linkedWorkspace });
    assert.deepEqual(await runtime.listWorkspace(linkedAgent.id), []);
    assert.equal(await runtime.readWorkspaceFile(linkedAgent.id, "secret.txt"), null);
    await assert.rejects(runtime.ensureWorkspace(linkedAgent), /secure|symlink|directory|ELOOP/i);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("workspace materialization contains instruction paths and untrusted attachment names", async () => {
  const parent = await mkdtemp(join(tmpdir(), "opencrew-workspace-materialize-"));
  const oldDataDir = process.env.OPENCREW_DATA_DIR;
  const dataRoot = join(parent, "data");
  process.env.OPENCREW_DATA_DIR = dataRoot;
  try {
    dataPaths(dataRoot);
    const skillFilesRoot = join(dataRoot, "skill-files");
    await mkdir(skillFilesRoot, { recursive: true });
    const source = join(skillFilesRoot, "source.txt");
    await writeFile(source, "trusted source file");

    const workspacesRoot = join(parent, "workspaces");
    const store = new Store(join(parent, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot });
    const runtime = new AgentRuntime(store);
    const agent = await runtime.createAgent({
      name: "Materializer",
      provider: "opencode",
      model: "opencode/big-pickle",
      skills: [],
    });
    const workspace = runtime.workspaceFor(agent);
    const outsideInstruction = join(parent, "outside-instruction.txt");
    const outsideAttachment = join(workspacesRoot, "outside.txt");
    await writeFile(outsideInstruction, "keep instruction target");
    await writeFile(outsideAttachment, "keep attachment target");
    store.upsertSkill({
      id: "skill_untrusted_path_test",
      name: "Untrusted",
      description: "",
      instructions: "",
      targets: ["agents"],
      builtin: false,
      files: [{
        id: "sfile_untrusted_path_test",
        name: "../../../outside.txt",
        format: "txt",
        mime: "text/plain",
        size: 19,
        url: "/api/skills/files/source.txt",
        path: source,
        addedAt: new Date().toISOString(),
      }],
    });
    agent.skills = ["skill_untrusted_path_test"];
    agent.providerMode = "pinned";
    agent.instructionFile = relative(workspace, outsideInstruction) as typeof agent.instructionFile;
    agent.instructions = "must not overwrite an outside path";
    store.upsertAgent(agent);

    await runtime.ensureWorkspace(agent);

    assert.equal(await readFile(outsideInstruction, "utf8"), "keep instruction target");
    assert.equal(await readFile(outsideAttachment, "utf8"), "keep attachment target");
    assert.equal(
      await readFile(join(workspace, "skill-files", "untrusted", ".._.._.._outside.txt"), "utf8"),
      "trusted source file",
    );
  } finally {
    if (oldDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = oldDataDir;
    await rm(parent, { recursive: true, force: true });
  }
});

test("workspace paths reject symlink escapes and check existing ancestors for new files", async (t) => {
  if (process.platform === "win32") {
    t.skip("directory symlink creation may require elevated privileges on Windows");
    return;
  }

  const parent = await mkdtemp(join(tmpdir(), "opencrew-path-symlink-"));
  const root = join(parent, "workspace");
  const outside = join(parent, "outside");
  try {
    await mkdir(root);
    await mkdir(outside);
    await writeFile(join(outside, "secret.txt"), "outside");
    await symlink(outside, join(root, "escape"), "dir");

    assert.equal(await safePathWithin(root, "escape/secret.txt"), null);
    assert.equal(await safePathWithin(root, "escape/new.txt", true), null);
    assert.equal(await safePathWithin(root, "safe/new.txt", true), resolve(root, "safe/new.txt"));
    assert.equal(await safePathWithin(root, "../outside/secret.txt", true), null);
    assert.equal((await lstat(join(root, "escape"))).isSymbolicLink(), true);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
