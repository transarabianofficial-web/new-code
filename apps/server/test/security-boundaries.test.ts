import assert from "node:assert/strict";
import test from "node:test";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataPaths } from "@opencrew/core";
import type { Skill } from "@opencrew/contracts";
import {
  decodeBase64Payload,
  dispatch,
  HttpPayloadTooLargeError,
  isTrustedLocalRequest,
  readJsonBody,
  userFileResponseHeaders,
} from "../src/server";

const SAME_ORIGIN = {
  host: "127.0.0.1:4777",
  origin: "http://127.0.0.1:4777",
  "sec-fetch-site": "same-origin",
};

test("local request trust rejects cross-origin and DNS-rebinding-style authorities", () => {
  assert.equal(isTrustedLocalRequest(SAME_ORIGIN, "127.0.0.1"), true);
  assert.equal(isTrustedLocalRequest({ ...SAME_ORIGIN, origin: "http://attacker.example" }, "127.0.0.1"), false);
  assert.equal(isTrustedLocalRequest({ host: "attacker.example", origin: "http://attacker.example" }, "127.0.0.1"), false);
  assert.equal(isTrustedLocalRequest({ ...SAME_ORIGIN, origin: "null" }, "127.0.0.1"), false);
  assert.equal(isTrustedLocalRequest({ ...SAME_ORIGIN, "sec-fetch-site": "cross-site" }, "127.0.0.1"), false);
  assert.equal(isTrustedLocalRequest({ host: "127.0.0.1:4777" }, "127.0.0.1"), true);
  assert.equal(isTrustedLocalRequest({ host: "127.0.0.1:4777" }, "192.168.1.8"), false);
  assert.equal(isTrustedLocalRequest({ host: "127.0.0.1:4777", "sec-fetch-site": "cross-site" }, "127.0.0.1"), false);
});

test("development previews require a matching preview Host and Origin", () => {
  const preview = {
    host: "5173-sandbox.e2b.app",
    origin: "https://5173-sandbox.e2b.app",
    "sec-fetch-site": "same-origin",
  };
  assert.equal(isTrustedLocalRequest(preview, undefined, true), true);
  assert.equal(isTrustedLocalRequest(preview, undefined, false), false);
  assert.equal(isTrustedLocalRequest({ ...preview, origin: "https://attacker.example" }, undefined, true), false);
});

test("base64 uploads are canonical, valid, and size-bounded before decoding", () => {
  assert.deepEqual(decodeBase64Payload("data:image/png;base64,YWJj", 3), Buffer.from("abc"));
  assert.equal(decodeBase64Payload("YW Jj", 10), null);
  assert.equal(decodeBase64Payload("YWJj!", 10), null);
  assert.equal(decodeBase64Payload("YWJj", 2), null);
  assert.equal(decodeBase64Payload("", 10), null);
});

test("JSON request bodies reject an oversized stream without buffering it", async () => {
  const small = Readable.from([Buffer.from('{"ok":true}')]) as IncomingMessage;
  assert.deepEqual(await readJsonBody(small, 32), { ok: true });

  const large = Readable.from([Buffer.from("1234"), Buffer.from("5678")]) as IncomingMessage;
  await assert.rejects(readJsonBody(large, 6), HttpPayloadTooLargeError);
});

test("user-controlled active files are forced to download or sandboxed", () => {
  for (const file of ["unsafe.html", "unsafe.js", "unsafe.xhtml", "unsafe.svgz"]) {
    const headers = userFileResponseHeaders(file);
    assert.equal(headers["content-type"], "application/octet-stream", file);
    assert.match(headers["content-disposition"] ?? "", /^attachment;/, file);
  }
  const svg = userFileResponseHeaders("unsafe.svg");
  assert.equal(svg["content-type"], "image/svg+xml");
  assert.match(svg["content-security-policy"] ?? "", /sandbox/);
  const image = userFileResponseHeaders("picture.png");
  assert.equal(image["content-type"], "image/png");
  assert.equal(image["content-disposition"], undefined);
});

test("skill removal does not unlink paths supplied by an untrusted saved skill", async (t) => {
  if (process.platform === "win32") {
    t.skip("symlink creation may require elevated privileges on Windows");
    return;
  }
  const parent = await mkdtemp(join(tmpdir(), "opencrew-skill-unlink-"));
  const oldDataDir = process.env.OPENCREW_DATA_DIR;
  const dataRoot = join(parent, "data");
  process.env.OPENCREW_DATA_DIR = dataRoot;
  try {
    dataPaths(dataRoot);
    const skillFilesDir = join(dataRoot, "skill-files");
    await mkdir(skillFilesDir, { recursive: true });
    const outside = join(dataRoot, "important.txt");
    const managed = join(skillFilesDir, "managed.txt");
    await writeFile(outside, "keep this data");
    await writeFile(managed, "managed skill data");
    const symlinkPath = join(skillFilesDir, "redirect.txt");
    const managedAliasPath = join(skillFilesDir, "managed-alias.txt");
    await symlink(outside, symlinkPath);
    await symlink(managed, managedAliasPath);

    let currentSkill: Skill = {
      id: "skill_untrusted_file_paths",
      name: "Untrusted paths",
      description: "",
      instructions: "",
      targets: ["agents"],
      builtin: false,
      files: [
        { id: "file-direct", name: "direct", format: "txt", mime: "text/plain", size: 1, url: "", path: outside, addedAt: new Date().toISOString() },
        { id: "file-symlink", name: "symlink", format: "txt", mime: "text/plain", size: 1, url: "", path: symlinkPath, addedAt: new Date().toISOString() },
        { id: "file-alias", name: "alias", format: "txt", mime: "text/plain", size: 1, url: "", path: managedAliasPath, addedAt: new Date().toISOString() },
        { id: "file-managed", name: "managed", format: "txt", mime: "text/plain", size: 1, url: "", path: managed, addedAt: new Date().toISOString() },
      ],
    };
    const store = {
      skill: (id: string) => id === currentSkill.id ? currentSkill : undefined,
      agents: [],
      upsertSkill: (skill: Skill) => { currentSkill = skill; return skill; },
    };
    const deps = { store } as unknown as Parameters<typeof dispatch>[1];
    await dispatch({ type: "skill.removeFile", skillId: currentSkill.id, fileId: "file-direct" }, deps);
    await dispatch({ type: "skill.removeFile", skillId: currentSkill.id, fileId: "file-symlink" }, deps);
    await dispatch({ type: "skill.removeFile", skillId: currentSkill.id, fileId: "file-alias" }, deps);

    assert.equal(await readFile(outside, "utf8"), "keep this data");
    assert.equal(await readFile(managed, "utf8"), "managed skill data");
    await assert.rejects(readFile(managedAliasPath), { code: "ENOENT" });

    await dispatch({ type: "skill.removeFile", skillId: currentSkill.id, fileId: "file-managed" }, deps);
    await assert.rejects(readFile(managed), { code: "ENOENT" });
  } finally {
    if (oldDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = oldDataDir;
    await rm(parent, { recursive: true, force: true });
  }
});
