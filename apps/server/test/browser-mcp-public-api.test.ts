import test from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

test("browser MCP advertises Open-Meteo and rejects invalid coordinates before network access", async () => {
  const entry = fileURLToPath(new URL("../src/browser-mcp.ts", import.meta.url));
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, ["--import", "tsx", entry], {
    cwd: process.cwd(),
    env: { ...process.env, OPENCREW_BROWSER_URL: "http://127.0.0.1:1", OPENCREW_BROWSER_TOKEN: "test-only" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const childExit = once(child, "exit");
  const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  output.on("line", (line) => {
    let value: Record<string, unknown>;
    try {
      value = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    const id = value.id;
    if (typeof id !== "number") return;
    const waiter = pending.get(id);
    if (waiter) {
      pending.delete(id);
      waiter.resolve(value);
    }
  });
  const sendRequest = (id: number, method: string, params?: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`MCP request ${method} timed out`));
      }, 10_000);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) })}\n`);
    });

  try {
    const initialized = await sendRequest(1, "initialize", { protocolVersion: "2024-11-05" });
    assert.equal((initialized.result as { serverInfo?: { name?: string } }).serverInfo?.name, "opencrew-browser");

    const listed = await sendRequest(2, "tools/list");
    const tools = (listed.result as { tools?: { name: string; description?: string }[] }).tools ?? [];
    const openMeteoTool = tools.find((tool) => tool.name === "openmeteo_forecast");
    assert.ok(openMeteoTool);
    assert.match(openMeteoTool.description ?? "", /non-commercial only/);
    assert.match(openMeteoTool.description ?? "", /5,000\/hour/);
    assert.match(openMeteoTool.description ?? "", /coordinates.*90 days/);
    assert.match(openMeteoTool.description ?? "", /no uptime or uninterrupted-availability guarantee/);
    const countryTool = tools.find((tool) => tool.name === "public_api_country_profile");
    assert.ok(countryTool);
    assert.match(countryTool.description ?? "", /fixed HTTPS host/i);
    const worldBankTool = tools.find((tool) => tool.name === "public_api_world_bank_indicator");
    assert.ok(worldBankTool);
    assert.match(worldBankTool.description ?? "", /up to 20/);
    assert.match(worldBankTool.description ?? "", /financial advice/);

    const invalid = await sendRequest(3, "tools/call", {
      name: "openmeteo_forecast",
      arguments: { latitude: 91, longitude: 0 },
    });
    const result = invalid.result as { isError?: boolean; content?: { text?: string }[] };
    assert.equal(result.isError, true);
    assert.match(result.content?.[0]?.text ?? "", /latitude must be a finite number/);

    const invalidCountry = await sendRequest(4, "tools/call", {
      name: "public_api_country_profile",
      arguments: { countryCode: "../../secret" },
    });
    const countryResult = invalidCountry.result as { isError?: boolean; content?: { text?: string }[] };
    assert.equal(countryResult.isError, true);
    assert.match(countryResult.content?.[0]?.text ?? "", /ISO country code/);

    const invalidWorldBank = await sendRequest(5, "tools/call", {
      name: "public_api_world_bank_indicator",
      arguments: { countryCode: "LK", indicatorId: "SP.POP.TOTL" },
    });
    const worldBankResult = invalidWorldBank.result as { isError?: boolean; content?: { text?: string }[] };
    assert.equal(worldBankResult.isError, true);
    assert.match(worldBankResult.content?.[0]?.text ?? "", /three-letter ISO country code/);
  } finally {
    child.stdin.end();
    await childExit;
    output.close();
  }
});
