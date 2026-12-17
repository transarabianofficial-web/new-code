import { test, mock } from "node:test";
import assert from "node:assert/strict";
import dns from "node:dns";
import https from "node:https";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { isPrivateOrReservedIp, isSafeHttpUrl, safePublicFetchText } from "../src/path-safety";

test("remote fetch blocks mixed and expanded private DNS answers before connecting", async () => {
  assert.equal(isSafeHttpUrl("/api/files/report.pdf"), true);
  assert.equal(isSafeHttpUrl("/\\attacker.example/path"), false, "slash-backslash paths must not resolve as external URLs");
  assert.equal(isSafeHttpUrl("//attacker.example/path"), false);
  assert.equal(isSafeHttpUrl("https://user:pass@example.com/"), false);
  assert.equal(isPrivateOrReservedIp("0:0:0:0:0:0:0:1"), true);
  assert.equal(isPrivateOrReservedIp("0:0:0:0:0:ffff:7f00:1"), true);
  assert.equal(isPrivateOrReservedIp("::808:808"), true, "deprecated IPv4-compatible IPv6 space is not globally reachable");
  assert.equal(isPrivateOrReservedIp("198.18.0.1"), true, "IPv4 benchmarking space is not globally reachable");
  assert.equal(isPrivateOrReservedIp("198.19.255.254"), true);
  assert.equal(isPrivateOrReservedIp("2001:2::1"), true, "IPv6 benchmarking space is not globally reachable");
  assert.equal(isPrivateOrReservedIp("2001:10::1"), true, "ORCHID space is reserved");
  assert.equal(isPrivateOrReservedIp("2001:20::1"), true, "ORCHIDv2 space is reserved");
  assert.equal(isPrivateOrReservedIp("3fff::1"), true, "IPv6 documentation space is not globally reachable");
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);
  const lookup = mock.method(dns.promises, "lookup", async () => [
    { address: "93.184.216.34", family: 4 }, { address: "127.0.0.1", family: 4 },
  ] as never);
  try {
    await assert.rejects(safePublicFetchText("https://example.com/"), /blocked private/);
    assert.equal(lookup.mock.callCount(), 1);
    await assert.rejects(safePublicFetchText("https://198.18.0.1/"), /Blocked private or reserved IP address/);
    await assert.rejects(safePublicFetchText("https://[2001:2::1]/"), /Blocked private or reserved IP address/);
  } finally { lookup.mock.restore(); }
});

test("remote fetch pins each validated DNS result at connection time across redirects", async () => {
  const lookup = mock.method(dns.promises, "lookup", async (host: string) => [
    { address: host === "first.example" ? "93.184.216.34" : "8.8.8.8", family: 4 },
  ] as never);
  const observed: string[] = [];
  const request = mock.method(https, "request", ((url: URL, options: any, callback: any) => {
    options.lookup(url.hostname, {}, (_err: unknown, address: string) => observed.push(address));
    const req = new EventEmitter() as any;
    req.end = () => {
      const res = new PassThrough() as any;
      res.statusCode = url.hostname === "first.example" ? 302 : 200;
      res.headers = url.hostname === "first.example" ? { location: "https://second.example/data" } : { "content-type": "text/plain" };
      callback(res);
      if (res.statusCode === 200) res.end("verified transport");
      queueMicrotask(() => req.emit("close"));
    };
    req.destroy = (err: Error) => req.emit("error", err);
    return req;
  }) as any);
  try {
    const result = await safePublicFetchText("https://first.example/");
    assert.equal(result.text, "verified transport");
    assert.deepEqual(observed, ["93.184.216.34", "8.8.8.8"]);
    assert.equal(lookup.mock.callCount(), 2);
  } finally { lookup.mock.restore(); request.mock.restore(); }
});

test("redirects to private DNS answers are blocked before a second request", async () => {
  const lookup = mock.method(dns.promises, "lookup", async (host: string) => [
    { address: host === "first.example" ? "93.184.216.34" : "127.0.0.1", family: 4 },
  ] as never);
  const request = mock.method(https, "request", ((_url: URL, _options: any, callback: any) => {
    const req = new EventEmitter() as any;
    req.end = () => {
      const res = new PassThrough() as any;
      res.statusCode = 302;
      res.headers = { location: "https://second.example/private" };
      callback(res);
      queueMicrotask(() => req.emit("close"));
    };
    req.destroy = (err: Error) => req.emit("error", err);
    return req;
  }) as any);
  try {
    await assert.rejects(safePublicFetchText("https://first.example/"), /blocked private/);
    assert.equal(request.mock.callCount(), 1);
  } finally { lookup.mock.restore(); request.mock.restore(); }
});

test("remote DNS lookup is time bounded", async () => {
  const lookup = mock.method(dns.promises, "lookup", (() => new Promise(() => {})) as any);
  try {
    await assert.rejects(safePublicFetchText("https://example.com/", { timeoutMs: 20 }), /DNS lookup timed out/);
  } finally { lookup.mock.restore(); }
});
