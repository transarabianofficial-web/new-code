import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { CHALLENGE_EVAL_SCRIPT, parseChallengeEvaluation } from "../src/browser/security-check";

type Frame = { src: string; hidden?: boolean; title?: string };
function evaluate(input: { title?: string; text?: string; frames?: Frame[]; nodes?: Record<string, Record<string, unknown>> }) {
  const elements = (input.frames ?? []).map(frame => ({
    title: frame.title ?? "", hidden: frame.hidden ?? false,
    getAttribute: (key: string) => key === "src" ? frame.src : null,
    getBoundingClientRect: () => ({ width: 300, height: 65, left: 10, top: 10, right: 310, bottom: 75 }),
  }));
  const value = runInNewContext(CHALLENGE_EVAL_SCRIPT, {
    document: { title: input.title ?? "", body: { innerText: input.text ?? "" },
      querySelector: (selector: string) => input.nodes?.[selector] ?? null,
      querySelectorAll: (selector: string) => selector === "iframe" ? elements : [],
    }, innerWidth: 1000, innerHeight: 800,
    getComputedStyle: (node: { hidden?: boolean }) => ({ display: node.hidden ? "none" : "block", visibility: "visible" }),
  });
  return parseChallengeEvaluation(value).detected;
}

test("detects visible vendor challenges without relying on page text", () => {
  for (const [vendor, src] of [
    ["recaptcha", "https://www.google.com/recaptcha/api2/anchor"],
    ["hcaptcha", "https://newassets.hcaptcha.com/captcha/v1/checkbox"],
    ["datadome", "https://geo.captcha-delivery.com/captcha/"],
    ["geetest", "https://static.geetest.com/frame"],
    ["turnstile", "https://challenges.cloudflare.com/turnstile/frame"],
  ]) assert.equal(evaluate({ frames: [{ src }] })?.vendor, vendor, vendor);
});

test("ignores hidden iframes and long prose, avoids allowing a solved different widget to hide another challenge", () => {
  assert.equal(evaluate({ frames: [{ src: "https://www.google.com/recaptcha/api2/anchor", hidden: true }] }), null);
  assert.equal(evaluate({ text: "An article explains verify you are human. ".repeat(80) }), null);
  assert.equal(evaluate({ text: "An article mentions checking your browser. ".repeat(80) }), null);
  assert.equal(evaluate({ frames: [{ src: "https://newassets.hcaptcha.com/captcha" }], nodes: { "input[name='cf-turnstile-response']": { value: "completed" } } })?.vendor, "hcaptcha");
  assert.equal(evaluate({ frames: [{ src: "https://www.google.com/recaptcha/api2/anchor" }], nodes: { "textarea[name='g-recaptcha-response']": { value: "completed" } } }), null);
});

test("detects access blocks, waiting pages and generic interactive prompts", () => {
  assert.equal(evaluate({ title: "Access denied" })?.kind, "block");
  assert.equal(evaluate({ title: "Just a moment..." })?.kind, "non-interactive");
  assert.equal(evaluate({ text: "Please complete the security check" })?.kind, "interactive");
});
