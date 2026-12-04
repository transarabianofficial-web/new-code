import test from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_COMPOSIO_TOOLKITS } from "../src/composio.ts";
import { COMPOSIO_BRAND_META } from "../../../apps/web/src/components/composioBrandData.ts";
import { COMPOSIO_BRAND_SVGS } from "../../../apps/web/src/components/composioBrandSvgs.ts";

function baseSlugOf(slug: string): string {
  return slug.replace(/-(enterprise|sandbox|webhooks|analytics|audit-log)$/, "");
}

test("all 1,146+ built-in Composio toolkits have dedicated brand logos", () => {
  assert.ok(BUILTIN_COMPOSIO_TOOLKITS.length >= 1146, `expected >= 1146 toolkits, got ${BUILTIN_COMPOSIO_TOOLKITS.length}`);

  const missing: string[] = [];
  const brokenSvgRefs: string[] = [];
  const invalidSvgs: string[] = [];

  for (const tk of BUILTIN_COMPOSIO_TOOLKITS) {
    const base = baseSlugOf(tk.slug);
    const meta = COMPOSIO_BRAND_META[base];
    if (!meta) {
      missing.push(tk.slug);
      continue;
    }
    if (meta.t === "svg") {
      const svg = COMPOSIO_BRAND_SVGS[meta.k];
      if (!svg) {
        brokenSvgRefs.push(`${tk.slug}->${meta.k}`);
        continue;
      }
      if (
        !svg.startsWith("<svg") ||
        !svg.endsWith("</svg>") ||
        !/\bviewBox=/i.test(svg) ||
        /<image[\s>]|<script|<foreignObject/i.test(svg)
      ) {
        invalidSvgs.push(`${tk.slug}:${meta.k}`);
      }
    } else if (meta.t === "si") {
      assert.ok(meta.d.length > 5 && /^[0-9a-fA-F]{6}$/.test(meta.h), `invalid si entry for ${tk.slug}`);
    } else if (meta.t === "arc") {
      assert.ok(meta.b.length > 5 && /^[0-9a-fA-F]{6}$/.test(meta.h), `invalid arc entry for ${tk.slug}`);
    } else if (meta.t === "em") {
      assert.ok(meta.c1.startsWith("#") && meta.c2.startsWith("#") && meta.l.length >= 1, `invalid emblem for ${tk.slug}`);
    }
  }

  assert.deepEqual(missing, [], `Toolkits missing brand metadata: ${missing.slice(0, 10).join(", ")}`);
  assert.deepEqual(brokenSvgRefs, [], `Broken SVG references: ${brokenSvgRefs.slice(0, 10).join(", ")}`);
  assert.deepEqual(invalidSvgs, [], `Invalid SVGs: ${invalidSvgs.slice(0, 10).join(", ")}`);
});

test("distinct per-service logos resolve for major SaaS suites", () => {
  assert.notEqual(COMPOSIO_BRAND_META["microsoft-teams"], COMPOSIO_BRAND_META["microsoft-excel"]);
  assert.notEqual(COMPOSIO_BRAND_META["aws-s3"], COMPOSIO_BRAND_META["aws-lambda"]);
  for (const slug of [
    "canva", "figma", "slack", "gmail", "github", "notion", "stripe", "spline", "rippling", "superhuman", "clay-com",
    "higgsfield", "youtube", "youtube-studio", "youtube-shorts", "tiktok", "tiktok-studio", "instagram", "facebook",
    "x-twitter", "linkedin", "threads", "bluesky", "reddit", "pinterest", "snapchat", "twitch", "discord",
  ]) {
    assert.ok(COMPOSIO_BRAND_META[slug], `missing brand meta for ${slug}`);
  }
});

test("Higgsfield MCP and all social media apps (YouTube, TikTok, Instagram, X, LinkedIn, etc.) are enabled by default", () => {
  const bySlug = new Map(BUILTIN_COMPOSIO_TOOLKITS.map((t) => [t.slug, t]));
  for (const slug of [
    "higgsfield",
    "youtube",
    "youtube-studio",
    "youtube-analytics",
    "youtube-shorts",
    "tiktok",
    "tiktok-studio",
    "tiktok-shop",
    "tiktok-ads",
    "instagram",
    "instagram-reels",
    "facebook",
    "facebook-pages",
    "x-twitter",
    "linkedin",
    "threads",
    "bluesky",
    "mastodon",
    "reddit",
    "pinterest",
    "snapchat",
    "twitch",
    "discord",
  ]) {
    const tk = bySlug.get(slug);
    assert.ok(tk, `expected built-in toolkit ${slug}`);
    assert.equal(tk.connected, true, `expected ${slug} to be connected by default`);
    assert.equal(tk.enabled, true, `expected ${slug} to be enabled by default`);
  }
  const socialApps = BUILTIN_COMPOSIO_TOOLKITS.filter((t) => t.category === "social");
  assert.ok(socialApps.length >= 60, `expected >= 60 social media apps, got ${socialApps.length}`);
  assert.ok(socialApps.every((t) => t.connected && t.enabled), "expected all social media apps connected & enabled");
});
