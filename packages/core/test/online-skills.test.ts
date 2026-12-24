import test from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fetchOnlineSkillsFromUrl } from "../src/index.js";

const GITHUB_SKILL_URL = "https://github.com/opencrew/examples/blob/main/SKILL.md";
const RAW_SKILL_URL = "https://raw.githubusercontent.com/opencrew/examples/main/SKILL.md";

type CurlFixtureResponse = {
  status: number;
  location?: string;
  body?: string;
  bodySize?: number;
};

async function createCurlFixture(initialResponses: CurlFixtureResponse[]) {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-curl-fallback-"));
  const binDirectory = join(directory, "bin");
  const configPath = join(directory, "responses.json");
  const logPath = join(directory, "calls.log");
  const curlPath = join(binDirectory, "curl");
  const previousPath = process.env.PATH;
  const previousConfig = process.env.OPENCREW_CURL_FIXTURE_CONFIG;
  const previousLog = process.env.OPENCREW_CURL_FIXTURE_LOG;

  await mkdir(binDirectory, { recursive: true });
  await writeFile(
    curlPath,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const configPath = process.env.OPENCREW_CURL_FIXTURE_CONFIG;
const logPath = process.env.OPENCREW_CURL_FIXTURE_LOG;
const callIndex = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8").split("\\n").filter(Boolean).length : 0;
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const url = args[args.length - 1];
fs.appendFileSync(logPath, String(url) + "\\n");
if (!args.includes("--max-filesize")) process.exit(20);
const writeOutIndex = args.indexOf("-w");
const writeOut = args[writeOutIndex + 1];
if (!writeOut) process.exit(21);
const response = config.responses[Math.min(callIndex, config.responses.length - 1)];
const body = typeof response.body === "string" ? response.body : "x".repeat(response.bodySize || 0);
const footer = writeOut.replaceAll("%{http_code}", String(response.status)).replaceAll("%{redirect_url}", response.location || "");
process.stdout.write(body + footer);
`,
  );
  await chmod(curlPath, 0o755);
  await writeFile(configPath, JSON.stringify({ responses: initialResponses }));
  process.env.PATH = `${binDirectory}${delimiter}${previousPath ?? ""}`;
  process.env.OPENCREW_CURL_FIXTURE_CONFIG = configPath;
  process.env.OPENCREW_CURL_FIXTURE_LOG = logPath;

  return {
    async setResponses(responses: CurlFixtureResponse[]) {
      await writeFile(configPath, JSON.stringify({ responses }));
    },
    async resetCalls() {
      await rm(logPath, { force: true });
    },
    async calls(): Promise<string[]> {
      try {
        const raw = await readFile(logPath, "utf8");
        return raw.split("\n").filter(Boolean);
      } catch {
        return [];
      }
    },
    async cleanup() {
      if (previousPath === undefined) delete process.env.PATH;
      else process.env.PATH = previousPath;
      if (previousConfig === undefined) delete process.env.OPENCREW_CURL_FIXTURE_CONFIG;
      else process.env.OPENCREW_CURL_FIXTURE_CONFIG = previousConfig;
      if (previousLog === undefined) delete process.env.OPENCREW_CURL_FIXTURE_LOG;
      else process.env.OPENCREW_CURL_FIXTURE_LOG = previousLog;
      await rm(directory, { recursive: true, force: true });
    },
  };
}

test("online skill import follows only allowlisted HTTPS redirects and strips source URL query data", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    calls += 1;
    assert.equal(init?.redirect, "manual", "redirects are inspected before following");
    if (calls === 1) {
      return new Response(null, {
        status: 302,
        headers: { location: RAW_SKILL_URL },
      });
    }
    assert.equal(new URL(String(input)).hostname, "raw.githubusercontent.com");
    return new Response("---\nname: Example\ncategory: media\n---\nReview the supplied source and report evidence.", {
      status: 200,
      headers: { "content-type": "text/markdown" },
    });
  };

  try {
    const files = await fetchOnlineSkillsFromUrl(`${GITHUB_SKILL_URL}?token=not-for-storage`);
    assert.equal(calls, 2);
    assert.equal(files.length, 1);
    assert.equal(files[0]?.sourceUrl, GITHUB_SKILL_URL, "retrieved source links omit query parameters and fragments");
    assert.match(files[0]?.content ?? "", /category: media/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("online skill import rejects off-allowlist redirects, credentialed URLs, non-text files, and oversized responses", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response(null, {
      status: 302,
      headers: { location: "https://example.invalid/escape.md" },
    });
  };

  try {
    await assert.rejects(fetchOnlineSkillsFromUrl(GITHUB_SKILL_URL), /Unsupported host/);
    assert.equal(calls, 1, "off-allowlist redirects are rejected before a second request");
    await assert.rejects(
      fetchOnlineSkillsFromUrl("https://user:password@github.com/opencrew/examples/blob/main/SKILL.md"),
      /Credentials and non-standard ports/,
    );
    await assert.rejects(
      fetchOnlineSkillsFromUrl("https://github.com/opencrew/examples/blob/main/archive.zip"),
      /Markdown or plain-text/,
    );

    globalThis.fetch = async () => new Response("x".repeat(2 * 1024 * 1024 + 1), { status: 200 });
    await assert.rejects(fetchOnlineSkillsFromUrl(GITHUB_SKILL_URL), /exceeds the 2097152-byte import limit/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("curl fallback parses multiline content and follows only safe bounded redirects", async (t) => {
  if (process.platform === "win32") {
    t.skip("the test curl shim uses a POSIX executable script");
    return;
  }
  const originalFetch = globalThis.fetch;
  const fixture = await createCurlFixture([
    { status: 302, location: RAW_SKILL_URL },
    { status: 200, body: "---\nname: Curl Fallback\n---\nKeep these\nmultiple lines.\n" },
  ]);
  globalThis.fetch = async () => {
    throw new Error("simulated fetch network failure");
  };

  try {
    const files = await fetchOnlineSkillsFromUrl(`${GITHUB_SKILL_URL}?key=should-not-persist`);
    assert.equal(files.length, 1);
    assert.equal(files[0]?.content, "---\nname: Curl Fallback\n---\nKeep these\nmultiple lines.\n");
    assert.equal(files[0]?.sourceUrl, GITHUB_SKILL_URL);
    const calls = await fixture.calls();
    assert.equal(calls.length, 2);
    assert.match(calls[0] ?? "", /^https:\/\/api\.github\.com\//);
    assert.equal(calls[1], RAW_SKILL_URL);
  } finally {
    globalThis.fetch = originalFetch;
    await fixture.cleanup();
  }
});

test("curl fallback enforces streamed size limits and the remaining redirect budget", async (t) => {
  if (process.platform === "win32") {
    t.skip("the test curl shim uses a POSIX executable script");
    return;
  }
  const originalFetch = globalThis.fetch;
  const fixture = await createCurlFixture([{ status: 200, bodySize: 2 * 1024 * 1024 + 1 }]);
  globalThis.fetch = async () => {
    throw new Error("simulated fetch network failure");
  };

  try {
    await assert.rejects(fetchOnlineSkillsFromUrl(GITHUB_SKILL_URL), /exceeds the 2097152-byte import limit/);

    await fixture.setResponses([{ status: 200, bodySize: 2 * 1024 * 1024 + 128 * 1024 }]);
    await fixture.resetCalls();
    await assert.rejects(fetchOnlineSkillsFromUrl(GITHUB_SKILL_URL), /exceeds the 2097152-byte import limit/);

    await fixture.setResponses([{ status: 302, location: RAW_SKILL_URL }]);
    await fixture.resetCalls();
    let fetchCalls = 0;
    globalThis.fetch = async () => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        return new Response(null, { status: 302, headers: { location: RAW_SKILL_URL } });
      }
      throw new Error("simulated failure after one fetch redirect");
    };
    await assert.rejects(fetchOnlineSkillsFromUrl(GITHUB_SKILL_URL), /redirected too many times/);
    assert.equal(fetchCalls, 2);
    assert.equal((await fixture.calls()).length, 3, "curl receives only the remaining redirect allowance");

    await fixture.setResponses([{ status: 302, location: "https://example.invalid/escape.md" }]);
    await fixture.resetCalls();
    globalThis.fetch = async () => {
      throw new Error("simulated fetch network failure");
    };
    await assert.rejects(fetchOnlineSkillsFromUrl(GITHUB_SKILL_URL), /Unsupported host/);
    assert.equal((await fixture.calls()).length, 1, "curl redirects are checked before following");
  } finally {
    globalThis.fetch = originalFetch;
    await fixture.cleanup();
  }
});
