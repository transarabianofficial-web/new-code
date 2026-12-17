import { test } from "node:test";
import assert from "node:assert/strict";
import { redactText, redactValue } from "../src/redact";

test("redacts common secret formats", () => {
  const fakeOpenAiKey = ["sk-", "abcdefghijklmnopqrstuvwxyz"].join("");
  const fakeGoogleKey = ["AIza", "SyABCDEFGHIJKLMNOPQRSTUVWXYZ1234567"].join("");
  const input = `key=${fakeOpenAiKey} and ${fakeGoogleKey} and Bearer abcdefghijklmnopqrstuvwxyz`;
  const out = redactText(input);
  assert.ok(!out.includes(fakeOpenAiKey));
  assert.ok(!out.includes(fakeGoogleKey));
  assert.ok(out.includes("[redacted:"));
});

test("redacts private keys", () => {
  const pem = "-----BEGIN OPENSSH PRIVATE KEY-----\nabc123\n-----END OPENSSH PRIVATE KEY-----";
  assert.ok(!redactText(pem).includes("abc123"));
});

test("redactValue masks sensitive keys", () => {
  const value = redactValue({ apiKey: "secret-value", nested: { token: "tok_123" }, safe: "hello" });
  assert.equal(value.apiKey, "[redacted]");
  assert.equal(value.nested.token, "[redacted]");
  assert.equal(value.safe, "hello");
});
