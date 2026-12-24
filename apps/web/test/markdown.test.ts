import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../src/lib/markdown";

test("markdown renders formatting as React nodes and escapes raw HTML", () => {
  const html = renderToStaticMarkup(React.createElement(Markdown, {
    text: "**bold** *italic* `x<y` <img src=x onerror=alert(1)> [site](https://example.com/a?x=1&y=2)",
  }));
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<code>x&lt;y<\/code>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img\b/i);
  assert.match(html, /href="https:\/\/example\.com\/a\?x=1&amp;y=2"/);
});

test("markdown link quotes cannot inject event-handler attributes", () => {
  const payload = `[Open](https://safe.example/\" onmouseover=\"document.location='https://attacker.example')`;
  const html = renderToStaticMarkup(React.createElement(Markdown, { text: payload }));
  assert.doesNotMatch(html, /\bonmouseover\s*=/i);
  assert.match(html, /href="https:\/\/safe\.example\/%22/);
  assert.match(html, /rel="noreferrer noopener"/);
});
