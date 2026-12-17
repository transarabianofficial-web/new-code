import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AgentRuntime,
  bakeSpringRigMotion,
  buildAllIconVariants,
  buildSvgIconArtifact,
  computeMotionResidue,
  computeSpatialSoundPath,
  computeSpatialStereoCurve,
  findSvgIconCraftPreset,
  FOLEY_MATERIALS,
  keyframesOfSpringLayer,
  renderMonoFoleyCue,
  renderStereoFoleySamples,
  sanitizeSvgFragment,
  validateSvgCraftIconSpec,
  searchSvgCraftPresets,
  Store,
  SVG_ICON_CRAFT_PRESETS,
  SVG_ICON_VARIANTS,
  TeamOrchestrator,
  toFigmaDesignSpec,
  toReactComponentCode,
  toStaticSvgSprite,
  toWebComponentRuntimeCode,
  validateMotionSpec,
  type SvgCraftIconSpec,
} from "../src/index.js";

test("Every built-in preset compiles ALL 5 visual styles natively + collision-safe uid IDs + XSS sanitization", () => {
  assert.equal(SVG_ICON_CRAFT_PRESETS.length, 5);
  for (const preset of SVG_ICON_CRAFT_PRESETS) {
    const all = buildAllIconVariants(preset, { size: 32, title: preset.name, uid: "navA" });
    for (const variant of SVG_ICON_VARIANTS) {
      const builtA = all[variant];
      const builtB = buildSvgIconArtifact(preset, { variant, size: 32, uid: "navB" });
      assert.equal(builtA.variant, variant);
      assert.equal(builtA.derivedVariant, false, `${preset.id} natively defines ${variant}`);
      assert.equal(builtA.validation.valid, true, `${preset.id}/${variant} validates`);
      assert.ok(builtA.svg.includes('width="32" height="32" viewBox="0 0 24 24"'));
      assert.ok(builtA.svg.includes(`aria-label="${preset.name}"`));
      assert.ok(builtB.svg.includes('aria-hidden="true"'));
      assert.ok(builtA.svg.includes('data-rig-layer="0"'));

      if (variant === "glass") {
        assert.ok(builtA.svg.includes(`oc-${preset.id}-glass-navA-m0`));
        assert.ok(builtB.svg.includes(`oc-${preset.id}-glass-navB-m0`));
        assert.ok(!builtA.svg.includes("navB"));
        assert.ok(builtA.svg.includes("feGaussianBlur"));
      }
      if (variant === "duotone") {
        assert.ok(builtA.svg.includes('fill-opacity="0.2"'));
      }
      if (variant === "tonal") {
        assert.ok(builtA.svg.includes('fill-opacity="0.35"'));
      }
    }
  }

  // Outline-only custom icon cleanly auto-derives duotone, glass & tonal
  const minimalOutlineOnly: SvgCraftIconSpec = {
    id: "custom-orb",
    name: "Custom Orb",
    category: "UI",
    svg: {
      outline: {
        layers: [{ layer: 0, parent: -1, origin: [12, 12], inner: '<circle cx="12" cy="12" r="7"/>' }],
      },
    },
    motion: {
      ms: 600,
      outline: [{ parent: -1, ox: 12, oy: 12, channels: { s: { push: [[0.18, 0, 0.2]], spring: [4.2, 0.4] } } }],
    },
  };
  const derivedAll = buildAllIconVariants(minimalOutlineOnly, { uid: "drv" });
  assert.equal(derivedAll.duotone.variant, "duotone");
  assert.equal(derivedAll.duotone.derivedVariant, true);
  assert.ok(derivedAll.duotone.svg.includes('fill-opacity="0.2"'));
  assert.equal(derivedAll.glass.variant, "glass");
  assert.ok(derivedAll.glass.svg.includes("oc-custom-orb-glass-drv-m0"));
  assert.equal(derivedAll.tonal.variant, "tonal");

  // XSS sanitization strips <script>, foreignObject, onload=, javascript: URIs
  const hostile = sanitizeSvgFragment(
    '<path d="M2 2h20v20H2z" onload="alert(1)"/><script>alert(1)</script><foreignObject><div>xss</div></foreignObject><a href="javascript:evil()">bad</a>',
  );
  assert.ok(hostile.includes('<path d="M2 2h20v20H2z"'));
  assert.ok(!hostile.includes("<script"));
  assert.ok(!hostile.includes("onload"));
  assert.ok(!hostile.includes("foreignObject"));
  assert.ok(!hostile.includes("javascript:"));
});

test("SVG allowlist blocks entity-obfuscated links, remote resources, generated-attribute injection, and unsafe codegen", () => {
  const encodedJavaScript = '<a href="jav&#x61;script:alert(1)">click</a>';
  const whitespaceObfuscatedJavaScript = '<a href="java&#x0a;script:alert(1)">click</a>';
  const remoteResources = '<style>@import url(https://attacker.invalid/css)</style><image href="https://attacker.invalid/pixel.svg"/><path fill="url(https://attacker.invalid/paint)" d="M0 0"/>';
  for (const hostileSvg of [encodedJavaScript, whitespaceObfuscatedJavaScript, remoteResources]) {
    const cleaned = sanitizeSvgFragment(hostileSvg);
    assert.doesNotMatch(cleaned, /(?:javascript:|@import|attacker\.invalid|<style|<image|\bhref=)/i);
  }

  const safeGradient = '<defs><linearGradient id="paint"><stop offset="0" stop-color="#fff"/></linearGradient></defs><path fill="url(#paint)" d="M0 0"/>';
  assert.equal(sanitizeSvgFragment(safeGradient), safeGradient, "safe internal SVG references remain unchanged");

  const bell = findSvgIconCraftPreset("pulse-bell")!;
  const hostileLayerSpec = {
    ...bell,
    svg: {
      outline: {
        layers: [{
          layer: '0" onload="alert(1)',
          parent: -1,
          origin: [12, 12],
          inner: '<circle cx="12" cy="12" r="4"/>',
        }],
      },
    },
  } as unknown as SvgCraftIconSpec;
  assert.equal(validateSvgCraftIconSpec(hostileLayerSpec).valid, false, "HTTP specs reject non-integer layer IDs");
  assert.doesNotMatch(buildSvgIconArtifact(hostileLayerSpec).svg, /onload=/i, "layer IDs never enter generated attributes unescaped");

  const hostileCodegenSpec = {
    ...bell,
    id: 'sample;globalThis.pwned=true;export const runner </script>',
    name: 'Icon\n;globalThis.pwned=true;',
    motion: { ...bell.motion, ms: '1000;globalThis.pwned=true;//' },
  } as unknown as SvgCraftIconSpec;
  const reactCode = toReactComponentCode(hostileCodegenSpec);
  const webComponentCode = toWebComponentRuntimeCode(hostileCodegenSpec);
  assert.match(reactCode, /export const SampleGlobalThisPwnedTrueExportConstRunnerScript =/);
  assert.doesNotMatch(reactCode, /duration: 1000;globalThis\.pwned/);
  assert.match(webComponentCode, /export class OcSampleGlobalThisPwnedTrueExportConstRunnerScriptElement/);
  assert.doesNotMatch(webComponentCode, /<\/script>/i);
  assert.match(webComponentCode, /svg\.setAttribute\('aria-label', label\)/);
  assert.doesNotMatch(webComponentCode, /aria-label="\$\{label\}"/);
  assert.doesNotMatch(webComponentCode, /Web Component for Icon\n/);

  const hostilePreviewSpec = {
    ...bell,
    id: 'preview" onload="globalThis.previewPwned=true',
    name: '</title><script>globalThis.previewPwned=true</script>&"',
    svg: {
      ...bell.svg,
      outline: { rawMarkup: '<path d="M0 0" onload="globalThis.previewPwned=true"/><script>globalThis.previewPwned=true</script>' },
    },
  } as SvgCraftIconSpec;
  const previewHtml = buildSvgIconArtifact(hostilePreviewSpec, {
    title: '</svg><script>globalThis.previewPwned=true</script>',
    className: 'icon" onload="globalThis.previewPwned=true',
  }).previewHtml;
  assert.equal((previewHtml.match(/<script>/g) ?? []).length, 1, "generated preview has only its fixed script block");
  assert.doesNotMatch(previewHtml, /<script>globalThis\.previewPwned|\sonload="|<\/title><script/i, "untrusted metadata and SVG markup cannot inject preview code or attributes");
  assert.match(previewHtml, /&lt;\/title&gt;&lt;script&gt;/i, "preview metadata is emitted as escaped text");

  assert.equal(renderMonoFoleyCue([{ m: "wood", t: 500, v: 1 }], 1).length, 0, "out-of-range onset cannot force a huge audio allocation");
  assert.equal(computeSpatialSoundPath({ ...bell.motion, ms: 1e9 }).times.length, 301, "invalid durations stay bounded to five seconds");
});

test("120 Hz damped spring physics, residue convergence, 21-material foley synthesis & multi-target code emitters work cleanly", () => {
  const bell = findSvgIconCraftPreset("pulse-bell")!;
  const baked = bakeSpringRigMotion(bell.motion.outline, bell.motion.ms);
  assert.equal(baked.length, 2);

  const residue = computeMotionResidue(baked);
  assert.ok(residue < 0.25, `spring converges cleanly near rest pose (residue=${residue})`);

  const bodyFrames = keyframesOfSpringLayer(baked[0]!);
  const clapperFrames = keyframesOfSpringLayer(baked[1]!);
  assert.ok(bodyFrames.length > 15);
  assert.equal(bodyFrames.at(-1)!.offset, 1);
  assert.ok(bodyFrames.at(-1)!.transform.includes("rotate(0.000deg)"));
  assert.ok(clapperFrames.some((f) => f.transform !== bodyFrames[0]!.transform));

  // Spatial trajectory & real stereo foley synthesis across ALL 21 physical materials
  const path = computeSpatialSoundPath(bell.motion, "outline", bell.svg.outline?.mass);
  const curve = computeSpatialStereoCurve(path);
  assert.ok(curve.some((pt) => Math.abs(pt.azimuthDeg) > 1));
  const stereo = renderStereoFoleySamples(bell, "outline");
  assert.ok(stereo.frameCount > 10000);
  assert.ok(Math.abs(stereo.peakPan) > 0.01);
  assert.equal(FOLEY_MATERIALS.length, 21);

  for (const mat of FOLEY_MATERIALS) {
    const testSpec: SvgCraftIconSpec = {
      ...bell,
      id: `test-${mat}`,
      motion: { ...bell.motion, sound: [{ m: mat, t: 0.05, v: 0.9 }] },
    };
    const rendered = renderStereoFoleySamples(testSpec, "outline");
    assert.ok(rendered.frameCount > 1000, `material ${mat} synthesizes stereo audio`);
  }

  // Turn symmetry rejection
  const badTurn = validateMotionSpec({
    ms: 800,
    outline: [{ parent: -1, ox: 12, oy: 12, channels: { r: { turn: [[47, 0, 0.4]] } } }],
  });
  assert.equal(badTurn.valid, false);
  assert.ok(badTurn.errors.some((e) => e.includes("360/n")));

  // Multi-target emitters: React forwardRef, Light-DOM Web Component, Static Sprite, Figma & compact search
  const reactCode = toReactComponentCode(bell);
  assert.ok(reactCode.includes("React.forwardRef"));
  assert.ok(reactCode.includes('"glass"') && reactCode.includes('"tonal"'));

  const wcCode = toWebComponentRuntimeCode(bell);
  assert.ok(wcCode.includes("triggerTarget"));
  assert.ok(wcCode.includes("prefers-reduced-motion: reduce"));

  const sprite = toStaticSvgSprite(SVG_ICON_CRAFT_PRESETS, "solid");
  assert.ok(sprite.spriteSvg.includes('<symbol id="pulse-bell"'));
  assert.ok(sprite.spriteSvg.includes('<symbol id="vital-heart"'));
  assert.ok(sprite.usageExample.includes("<use href="));

  const figma = toFigmaDesignSpec(bell);
  assert.equal(figma.selectionColorCount, 1);
  assert.deepEqual(figma.properties.Style, [...SVG_ICON_VARIANTS]);

  const found = searchSvgCraftPresets("bell");
  assert.equal(found.matches, 1);
  assert.ok(found.lines[0]!.startsWith("pulse-bell — Pulse Bell"));
});

test("Store catalogRevision 24 equips Graphic Design team with skill_gd_svg_icon_craft & Skill Factory design-creative shelf", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-svg-craft-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });

    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    assert.ok(store.catalogRevision >= 24);
    const skill = store.skill("skill_gd_svg_icon_craft");
    assert.ok(skill);
    assert.equal(skill!.category, "design");
    assert.equal(skill!.topic, "design-creative");
    assert.ok(skill!.knowledgeSites?.some((s) => s.url === "https://jiggicons.com/library"));

    const gdTeam = store.team("team_graphic_design");
    assert.ok(gdTeam);
    assert.ok(gdTeam!.resources.some((r) => r.id === "res_site_jiggicons"));

    const ag = store.agent("agent_gd_studio");
    assert.ok(ag?.skills.includes("skill_gd_svg_icon_craft"));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});
