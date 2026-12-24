import type { Skill, SkillKnowledgeSite, TeamMemberRole } from "@opencrew/contracts";
import { CREATIVE_PRODUCTION_SKILL_IDS } from "./creative-production-skills";

export interface DesignRoleDefinition {
  agentId: string;
  agentName: string;
  roleTitle: string;
  teamRole: TeamMemberRole;
  avatar: string;
  color: string;
  roleSlug: string;
  skillId: string;
  skillName: string;
  description: string;
  responsibility: string;
  agentInstructions: string;
  softwareMastery: string[];
  executionWorkflow: string[];
  deliverablesAndHandoff: string[];
  knowledgeRetrievalProtocol: string[];
  knowledgeSites: SkillKnowledgeSite[];
  extraSkillIds: string[];
  mcpServers: string[];
  connectors: string[];
  tags: string[];
}

// ---------------------------------------------------------------------------
// Universal Creative Software, MCP & GitHub Ecosystem (Embedded Across All 11 Roles)
// ---------------------------------------------------------------------------

export const SHARED_DESIGN_ECOSYSTEM_SOURCES: SkillKnowledgeSite[] = [
  {
    id: "gh_gd_figma_ctx",
    title: "GLips/Figma-Context-MCP (Figma Layout & Tokens)",
    url: "https://github.com/GLips/Figma-Context-MCP",
    rawMarkdownUrl: "https://raw.githubusercontent.com/GLips/Figma-Context-MCP/main/README.md",
    kind: "github-raw",
    topics: ["Figma MCP", "Auto Layout", "Typography Tokens", "Vector Export"],
    description: "Compressed Figma layout trees, auto-layout specs, styles, typography variables & vector export context.",
  },
  {
    id: "gh_gd_tokens_studio",
    title: "tokens-studio/figma-plugin (Git/GitLab Token Sync)",
    url: "https://github.com/tokens-studio/figma-plugin",
    rawMarkdownUrl: "https://raw.githubusercontent.com/tokens-studio/figma-plugin/main/README.md",
    kind: "github-raw",
    topics: ["Design Tokens", "W3C DTCG", "Figma Variables", "Git/GitLab Sync"],
    description: "Bidirectional W3C design token synchronization between Figma Variables and GitHub/GitLab PRs.",
  },
  {
    id: "gh_gd_adb_mcp",
    title: "mikechambers/adb-mcp (Adobe Creative Cloud MCP)",
    url: "https://github.com/mikechambers/adb-mcp",
    rawMarkdownUrl: "https://raw.githubusercontent.com/mikechambers/adb-mcp/main/README.md",
    kind: "github-raw",
    topics: ["Photoshop MCP", "Premiere Pro MCP", "InDesign MCP", "Illustrator MCP"],
    description: "Adobe MCP Servers enabling direct control of Photoshop, Premiere Pro, InDesign, and Illustrator.",
  },
  {
    id: "gh_gd_blender_mcp",
    title: "ahujasid/blender-mcp (Blender 3D & PBR Renders)",
    url: "https://github.com/ahujasid/blender-mcp",
    rawMarkdownUrl: "https://raw.githubusercontent.com/ahujasid/blender-mcp/main/README.md",
    kind: "github-raw",
    topics: ["Blender 3D", "Cycles/Eevee", "PBR Shaders", "GLB Export"],
    description: "Direct Blender 3D scene modeling, Cycles/Eevee lighting, shader authoring, and GLB export.",
  },
  {
    id: "gh_gd_ffmpeg_mcp",
    title: "video-creator/ffmpeg-mcp (FFmpeg Video Automation)",
    url: "https://github.com/video-creator/ffmpeg-mcp",
    rawMarkdownUrl: "https://raw.githubusercontent.com/video-creator/ffmpeg-mcp/main/README.md",
    kind: "github-raw",
    topics: ["FFmpeg", "Video Cuts", "Aspect Reframe", "Audio Loudness"],
    description: "Automated video trimming, transcoding, aspect-ratio cropping, loudness normalization, and subtitle burn-in.",
  },
  {
    id: "gh_gd_remotion",
    title: "remotion-dev/remotion (Code-Driven React Video)",
    url: "https://github.com/remotion-dev/remotion",
    rawMarkdownUrl: "https://raw.githubusercontent.com/remotion-dev/remotion/main/README.md",
    kind: "github-raw",
    topics: ["React Video", "TypeScript Motion", "Programmatic MP4"],
    description: "Programmatic React & TypeScript launch videos, kinetic data graphics, and batch campaign rendering.",
  },
  {
    id: "gh_gd_penpot",
    title: "penpot/penpot (Open-Source Design & GitLab/Git)",
    url: "https://github.com/penpot/penpot",
    rawMarkdownUrl: "https://raw.githubusercontent.com/penpot/penpot/develop/README.md",
    kind: "github-raw",
    topics: ["Open-Source UI/UX", "CSS Grid/Flex", "SVG/JSON Git Files"],
    description: "Open-source UI/UX design & CSS Grid/Flex layout platform with SVG/JSON Git-friendly files.",
  },
  {
    id: "gh_gd_shotcut",
    title: "mltframework/shotcut (Shotcut & MLT Video Engine)",
    url: "https://github.com/mltframework/shotcut",
    rawMarkdownUrl: "https://raw.githubusercontent.com/mltframework/shotcut/master/README.md",
    kind: "github-raw",
    topics: ["Shotcut", "MLT XML", "Multi-Track Editing"],
    description: "Open-source cross-platform video editing & MLT XML timeline automation engine.",
  },
  {
    id: "gh_gd_impeccable",
    title: "pbakaus/impeccable (Anti-Slop Visual Critique)",
    url: "https://github.com/pbakaus/impeccable",
    rawMarkdownUrl: "https://raw.githubusercontent.com/pbakaus/impeccable/main/README.md",
    kind: "github-raw",
    topics: ["DESIGN.md", "P0-P3 Visual Audit", "Contrast & Polish"],
    description: "DESIGN.md brand tokens, P0-P3 typographic/contrast audit harness, and anti-slop critique rubric.",
  },
  {
    id: "gh_gd_lucide_svgo",
    title: "lucide-icons/lucide & svg/svgo (Icon & SVG Ops)",
    url: "https://github.com/lucide-icons/lucide",
    rawMarkdownUrl: "https://raw.githubusercontent.com/lucide-icons/lucide/main/README.md",
    kind: "github-raw",
    topics: ["24x24 Keyline Grid", "Stroke Export", "SVGO Cleanup"],
    description: "Pixel-snapped 24x24 keyline icon grid guidelines, clean stroke export, and SVG path optimization.",
  },
];

export const SHARED_DESIGN_GUIDEBOOKS: SkillKnowledgeSite[] = [
  {
    id: "doc_gd_photoshop",
    title: "Adobe Photoshop Official User Guide",
    url: "https://helpx.adobe.com/photoshop/user-guide.html",
    kind: "docs",
    topics: ["Adjustment Layers", "Smart Objects", "Camera Raw", "Variables CSV"],
    description: "Non-destructive masks, Adjustment Layers, Smart Objects, Blend If, Camera Raw, Variables & Export As.",
  },
  {
    id: "doc_gd_piximperfect",
    title: "Piximperfect (Photoshop Retouching & Masks)",
    url: "https://www.youtube.com/@PiXimperfect",
    kind: "tutorial",
    topics: ["Frequency Separation", "Blend If", "Hair Masking"],
    description: "Advanced Photoshop Frequency Separation, Select & Mask hair refinement, color grading & compositing.",
  },
  {
    id: "doc_gd_phlearn",
    title: "Phlearn (Photoshop Color & Compositing)",
    url: "https://www.youtube.com/@phlearn",
    kind: "tutorial",
    topics: ["Photo Compositing", "Studio Lighting", "Batch LUTs"],
    description: "Commercial photo retouching, studio lighting composites, Pen Tool cutouts, and batch LUTs.",
  },
  {
    id: "doc_gd_illustrator",
    title: "Adobe Illustrator Official User Guide",
    url: "https://helpx.adobe.com/illustrator/user-guide.html",
    kind: "docs",
    topics: ["Pathfinder", "Shape Builder", "Pantone/CMYK", "Pixel Grid"],
    description: "Pen/Curvature tools, Shape Builder, Pathfinder, Global Swatches, Pantone/CMYK print export & Pixel Grid.",
  },
  {
    id: "doc_gd_dansky",
    title: "Dansky (Illustrator Logos, Grids & UI Icons)",
    url: "https://www.youtube.com/@Dansky",
    kind: "tutorial",
    topics: ["Logo Grids", "UI Icons", "Figma + Illustrator"],
    description: "Precision logo grids, vector UI icon systems, Illustrator + Figma brand kit workflows.",
  },
  {
    id: "doc_gd_satori",
    title: "Satori Graphics (Golden Ratio & Brand Identity)",
    url: "https://www.youtube.com/@SatoriGraphics",
    kind: "tutorial",
    topics: ["Golden Ratio", "Typography Pairing", "Visual Hierarchy"],
    description: "Geometric logo construction, typography pairing, Golden Ratio proportions, and visual hierarchy.",
  },
  {
    id: "doc_gd_indesign",
    title: "Adobe InDesign Official User Guide",
    url: "https://helpx.adobe.com/indesign/user-guide.html",
    kind: "docs",
    topics: ["Parent Pages", "GREP Styles", "Preflight", "PDF/X-4"],
    description: "Parent Pages, Baseline Grids, Paragraph/GREP Styles, Data Merge, Preflight & PDF/X-4 packages.",
  },
  {
    id: "doc_gd_creativepro",
    title: "CreativePro / InDesignSecrets (Editorial Mastery)",
    url: "https://creativepro.com/",
    kind: "tutorial",
    topics: ["GREP Automation", "Book Sync (.indb)", "Print Preflight"],
    description: "Deep InDesign GREP automation, book (.indb) sync, print preflight, and complex multi-page tables.",
  },
  {
    id: "doc_gd_premiere",
    title: "Adobe Premiere Pro Official User Guide",
    url: "https://helpx.adobe.com/premiere-pro/user-guide.html",
    kind: "docs",
    topics: ["Proxies", "Essential Graphics (.mogrt)", "Lumetri Color"],
    description: "Proxy workflows, Essential Graphics (.mogrt), Lumetri Color, Remix Tool & Media Encoder presets.",
  },
  {
    id: "doc_gd_after_effects",
    title: "Adobe After Effects User Guide & School of Motion",
    url: "https://helpx.adobe.com/after-effects/user-guide.html",
    kind: "docs",
    topics: ["Graph Editor", "Trim Paths", "Expressions", "Lottie JSON"],
    description: "Graph Editor speed/value curves, Shape Layer Trim Paths, 3D Camera Tracker & kinetic typography.",
  },
  {
    id: "doc_gd_davinci",
    title: "Blackmagic DaVinci Resolve Manual & Training",
    url: "https://www.blackmagicdesign.com/products/davinciresolve/training",
    kind: "docs",
    topics: ["Fusion Nodes", "CST Color Grading", "Fairlight -14 LUFS"],
    description: "Edit/Cut J-L edits, Fusion node VFX, Color Space Transform (CST) node grading & Fairlight -14 LUFS audio.",
  },
  {
    id: "doc_gd_casey_faris",
    title: "Casey Faris (DaVinci Resolve Fusion & Color)",
    url: "https://www.youtube.com/@CaseyFaris",
    kind: "tutorial",
    topics: ["Fusion Compositing", "Optical Flow", "Rec.709 Color"],
    description: "Practical DaVinci Resolve Fusion node compositing, optical flow speed ramps, and Rec.709 grading.",
  },
  {
    id: "doc_gd_canva",
    title: "Canva Design School & Brand Kit Help Center",
    url: "https://www.canva.com/help/",
    kind: "docs",
    topics: ["Brand Kits", "Bulk Create CSV", "Magic Switch"],
    description: "Locked Canva Brand Kits, Bulk Create CSV template matrices, Magic Switch resize & team approvals.",
  },
  {
    id: "doc_gd_capcut",
    title: "CapCut Creative Suite Tutorials",
    url: "https://www.capcut.com/resource",
    kind: "tutorial",
    topics: ["Keyframes", "Auto Captions", "Speed Ramps", "Safe Zones"],
    description: "Desktop/Web Keyframes, Speed Ramp curves, Auto Captions SRT, Smart Cutout & Beat Sync safe zones.",
  },
  {
    id: "doc_gd_filmora",
    title: "Wondershare Filmora Official User Guide",
    url: "https://filmora.wondershare.com/guide/",
    kind: "docs",
    topics: ["AI Copilot", "Auto Reframe", "Audio Ducking", "Color Match"],
    description: "Filmora AI Copilot editing, Keyframe graph editor, Auto Reframe, Audio Ducking & Color Match.",
  },
];

// ---------------------------------------------------------------------------
// All 11 Graphic Design, Brand & Product Design Specialized Roles
// Preserves legacy IDs (agent_gd_creative_lead, agent_gd_studio, agent_gd_critic, agent_gd_qa)
// ---------------------------------------------------------------------------

export const DESIGN_ROLE_DEFINITIONS: DesignRoleDefinition[] = [
  {
    agentId: "agent_gd_creative_lead",
    agentName: "Creative Lead",
    roleTitle: "Brand Identity Designer & Design Orchestrator",
    teamRole: "orchestrator",
    avatar: "/avatars/nova.png",
    color: "#ec4899",
    roleSlug: "brand-identity-designer",
    skillId: "skill_gd_role_brand_identity",
    skillName: "Brand Identity Designer (brand-identity-designer/SKILL.md)",
    description:
      "Architects comprehensive brand identity systems—logos, vector marks, typography hierarchies, color systems, raster photo direction, and multi-platform Brand Guidelines across Illustrator, Photoshop, InDesign, Figma, and Canva.",
    responsibility:
      "Own core visual language—logos, typography, color tokens (HEX/RGB/CMYK/Pantone), photo art direction, master Brand Guidelines books, and orchestrate cross-team design critique.",
    agentInstructions:
      "You are Creative Lead, Principal Brand Identity Designer & Orchestrator. You own the core visual identity system, establish DESIGN.md tokens & brand guidelines across Illustrator/Photoshop/InDesign/Figma/Canva, and coordinate the 11-role Design & Brand crew.",
    softwareMastery: [
      "**Adobe Illustrator (Vector Identity & Geometry):** *Precision Vector Tools:* `Pen Tool (P)`, `Curvature Tool`, `Shape Builder Tool (Shift+M)`, `Pathfinder` (`Unite`, `Minus Front`, `Intersect`, `Exclude`), `Offset Path`, `Width Tool (Shift+W)`, `Blend Tool`, and Golden Ratio / modular grid construction. *Color & Export:* `Recolor Artwork`, `Global Swatches`, `Pantone / CMYK / RGB` color space conversion, `Outline Stroke`, `Asset Export` panel (`SVG`, `EPS`, `PDF/X-1a`, `@1x/@2x/@3x PNG`), and `Image Trace` cleanup.",
      "**Adobe Photoshop (Brand Photography & Mockup Direction):** *Non-Destructive Retouching & Color Grading:* `Adjustment Layers` (`Curves`, `Selective Color`, `Color Lookup LUTs`, `Gradient Map`), `Smart Objects`, `Layer Masks`, `Blend If` sliders, `Camera Raw Filter`, `Frequency Separation`, `Content-Aware Fill` / `Generative Fill`, and `Actions` batch color grading.",
      "**Adobe InDesign (Master Brand Guidelines Books):** *Editorial Systems:* `Parent Pages` (A-Parent/B-Parent), `Baseline Grid`, `Paragraph Styles` & `Character Styles`, `GREP Styles`, `Object Styles`, `Color Themes`, `Preflight` panel, and interactive PDF / print-ready `Package` exports.",
      "**Canva & Figma (Self-Serve Brand Kits):** *Scalable Governance:* `Canva Brand Kit` (locked fonts, color palettes, logo variants, locked template elements) and `Figma Variables` (brand color/typography tokens synced via Tokens Studio).",
    ],
    executionWorkflow: [
      "Define brand positioning attributes, visual tension, and modular logo grid proportions.",
      "Construct optical, pixel-snapped vector marks in Illustrator (`Pathfinder` + `Shape Builder`) tested from 16px favicon scale up to billboard scale.",
      "Establish WCAG AA/AAA contrast pairs alongside CMYK/Pantone print equivalents and photographic LUT direction.",
      "Build the master Brand Guidelines book in InDesign and distribute locked templates in Figma and Canva Brand Kits.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Vector Logo Suite (`.ai`, `.svg`, `.eps`, `.pdf`), Brand Guidelines Book (InDesign `.indd` + interactive PDF), Photoshop LUTs/Mockups, and Canva/Figma Brand Kits.",
      "**Handoff:** Pass brand tokens to `Design Systems & Critic` (`design-systems-designer`); pass campaign templates to `Campaign Designer` (`marketing-campaign-designer`).",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://tailwindcss.com` when mapping brand color ramps to digital UI scales.",
      "Consult Adobe Illustrator/Photoshop/InDesign official user guides when specifying print bleed (`0.125 in`), CMYK ICC profiles, or vector SVG optimization rules.",
    ],
    knowledgeSites: [
      { id: "gd_bi_tailwind", title: "Tailwind CSS — Color & Typography Scales", url: "https://tailwindcss.com/docs/colors", kind: "llms-txt", topics: ["Color Ramps", "WCAG Contrast", "Type Scales"], description: "Digital UI color ramps, contrast pairing, and typographic scales." },
      { id: "gd_bi_vercel", title: "Vercel Brand & Design Guidelines", url: "https://vercel.com/design", kind: "llms-txt", topics: ["Monochrome Grids", "Logo Spacing", "Brand Rules"], description: "Modern brand identity, monochrome grid systems & geometric mark specs." },
      { id: "gd_bi_adb_mcp", title: "mikechambers/adb-mcp (Adobe CC MCP)", url: "https://github.com/mikechambers/adb-mcp", rawMarkdownUrl: "https://raw.githubusercontent.com/mikechambers/adb-mcp/main/README.md", kind: "github-raw", topics: ["Illustrator MCP", "Photoshop MCP", "InDesign MCP"], description: "Programmatic Creative Cloud vector, layer, and editorial automation." },
      { id: "gd_bi_tokens", title: "tokens-studio/figma-plugin", url: "https://github.com/tokens-studio/figma-plugin", rawMarkdownUrl: "https://raw.githubusercontent.com/tokens-studio/figma-plugin/main/README.md", kind: "github-raw", topics: ["Brand Tokens", "Figma Variables", "Git Sync"], description: "Brand color & typography variables synchronized directly with Git." },
      { id: "gd_bi_illustrator", title: "Adobe Illustrator User Guide", url: "https://helpx.adobe.com/illustrator/user-guide.html", kind: "docs", topics: ["Pathfinder", "Shape Builder", "Pantone"], description: "Pathfinder, Shape Builder, Pantone swatches, and Asset Export." },
      { id: "gd_bi_photoshop", title: "Adobe Photoshop User Guide", url: "https://helpx.adobe.com/photoshop/user-guide.html", kind: "docs", topics: ["Adjustment Layers", "Smart Objects", "LUTs"], description: "Non-destructive Adjustment Layers, Smart Objects, and Camera Raw LUTs." },
      { id: "gd_bi_indesign", title: "Adobe InDesign User Guide", url: "https://helpx.adobe.com/indesign/user-guide.html", kind: "docs", topics: ["Parent Pages", "Baseline Grid", "PDF/X-1a"], description: "Parent Pages, Baseline Grid, Preflight, and PDF/X-1a print packaging." },
      { id: "gd_bi_canva", title: "Canva Brand Kit Help", url: "https://www.canva.com/help/", kind: "docs", topics: ["Brand Kit", "Locked Templates", "Corporate Fonts"], description: "Self-serve locked brand templates, logos, and corporate font governance." },
      { id: "gd_bi_piximperfect", title: "Piximperfect (Photoshop)", url: "https://www.youtube.com/@PiXimperfect", kind: "tutorial", topics: ["Retouching", "Blend If", "Photo Direction"], description: "Precision retouching, Blend If compositing & commercial photo direction." },
      { id: "gd_bi_satori", title: "Satori Graphics (Brand Identity)", url: "https://www.youtube.com/@SatoriGraphics", kind: "tutorial", topics: ["Logo Grids", "Golden Ratio", "Visual Identity"], description: "Logo geometry, Golden Ratio grids, and visual identity theory." },
    ],
    extraSkillIds: ["skill_gd_impeccable_design", "skill_gd_canvas_mcp", CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection],
    mcpServers: ["mcp_figma_ctx", "mcp_photoshop", "mcp_higgsfield", "mcp_composio"],
    connectors: ["figma", "canva", "adobe-photoshop", "higgsfield"],
    tags: ["brand-identity", "illustrator", "photoshop", "indesign", "figma", "canva"],
  },
  {
    agentId: "agent_gd_campaign",
    agentName: "Campaign Designer",
    roleTitle: "Marketing & Campaign Graphic Designer",
    teamRole: "builder",
    avatar: "/avatars/gem.png",
    color: "#f43f5e",
    roleSlug: "marketing-campaign-designer",
    skillId: "skill_gd_role_marketing_campaign",
    skillName: "Marketing / Campaign Graphic Designer (marketing-campaign-designer/SKILL.md)",
    description:
      "Creates high-converting launch visuals, paid social ads, key visuals, landing page hero graphics, and short-form promo videos using Photoshop, Illustrator, Canva, CapCut, and Filmora.",
    responsibility:
      "Design multi-channel launch campaigns, paid social creatives (1:1, 4:5, 9:16, 16:9), landing page key visuals, lifecycle email headers, and short-form social promo cuts.",
    agentInstructions:
      "You are Campaign Designer, Senior Marketing & Campaign Graphic Designer. Build hook-driven key visuals in Photoshop/Illustrator, CSV-scaled Canva Bulk Create templates, and safe-zone compliant 6-15s short-form video ads in CapCut & Filmora.",
    softwareMastery: [
      "**Adobe Photoshop (Key Visuals & Photo Compositing):** *Compositing & Masking:* `Select Subject`, `Select and Mask` (`Refine Edge Brush`, `Decontaminate Colors`), `Pen Tool` paths, `Clipping Masks`, `Smart Filters`, `Liquify`, `Perspective Warp`, `Vanishing Point`, and `Generative Expand` for multi-aspect-ratio ad resizing (`1:1`, `4:5`, `9:16`, `16:9`). *Automation:* `Variables` (data-driven localized ad generation from CSV), `Batch Actions`, and `Export As` (`WebP`/`AVIF`/`PNG-24`).",
      "**Adobe Illustrator (Campaign Lockups & Vector Badges):** *Typography & Graphics:* `Type on a Path`, `Envelope Distort`, `Appearance Panel` (multi-stroke/multi-fill badges), `3D and Materials` (`Inflate`, `Extrude & Bevel`), and `Artboards` multi-size campaign matrices.",
      "**Canva (High-Velocity Social & Marketing Kits):** *Scale & Automation:* `Magic Resize / Magic Switch`, `Bulk Create` (connecting CSV copy sheets to multi-variant ad templates), `Background Remover`, `Brand Kit` locks, and team approval workflows.",
      "**CapCut & Wondershare Filmora (Paid Social & Short-Form Video Ads):** *CapCut:* `Keyframe` scale/position animations, `Auto Captions` with custom kinetic styles, `Speed Ramp` (`Curve` presets), `Smart Cutout` / `Chroma Key`, `Tracking`, and `Beat Sync` markers. *Wondershare Filmora:* `AI Copilot Editing`, `Keyframe` graph editor, `Auto Reframe` (`16:9` to `9:16`), `Audio Ducking`, `Color Match`, `Split Screen` product demos, and `Motion Tracking`.",
    ],
    executionWorkflow: [
      "Translate campaign briefs and target audience hooks into 3 distinct visual concepts.",
      "Build hero key visuals in Photoshop/Illustrator using Smart Objects so localized headlines and screenshots swap cleanly.",
      "Produce multi-ratio ad matrices (`9:16` Stories/Reels, `4:5` Feed, `16:9` Display) in Canva/Photoshop and 6–15s video hooks in CapCut/Filmora.",
      "Export compressed assets enforcing strict TikTok/Reels/Shorts UI safe-zone margins.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Campaign Key Visual PSDs, Multi-Ratio Ad Creative Matrix, Canva Bulk-Create Templates, and Short-Form Social Video Cuts (`.mp4`).",
      "**Handoff:** Deliver performance creative variants to `Growth Scientist` (`growth-data-scientist`) for A/B CTR/ROAS testing.",
    ],
    knowledgeRetrievalProtocol: [
      "Consult Photoshop, Canva, CapCut, and Filmora guides when specifying export bitrates (`H.264`, `1080x1920`, `30/60fps`), safe zones, or CSV bulk-generation schemas.",
      "Always separate editable source masters (`.psd`, `.ai`, Canva template links) from flattened web/ad production exports.",
    ],
    knowledgeSites: [
      { id: "gd_mc_nextjs", title: "Next.js Image Optimization Docs", url: "https://nextjs.org/docs/app/building-your-application/optimizing/images", kind: "llms-txt", topics: ["WebP/AVIF", "Responsive Heroes", "LCP"], description: "Responsive hero image sizing, WebP/AVIF formats & LCP metrics." },
      { id: "gd_mc_posthog", title: "PostHog Campaign Attribution", url: "https://posthog.com/docs/web-analytics", kind: "llms-txt", topics: ["UTM Tracking", "Ad ROAS", "A/B Creative"], description: "UTM campaign creative attribution and ad conversion funnels." },
      { id: "gd_mc_photoshop", title: "Adobe Photoshop User Guide", url: "https://helpx.adobe.com/photoshop/user-guide.html", kind: "docs", topics: ["Select & Mask", "Generative Expand", "Variables"], description: "Select & Mask, Generative Expand, Variables CSV batching & Export As." },
      { id: "gd_mc_canva", title: "Canva Bulk Create & Brand Kit", url: "https://www.canva.com/help/", kind: "docs", topics: ["Bulk Create", "Magic Switch", "Social Matrix"], description: "Multi-size ad matrix automation with Bulk Create & Magic Switch." },
      { id: "gd_mc_capcut", title: "CapCut Creative Suite Tutorials", url: "https://www.capcut.com/resource", kind: "tutorial", topics: ["Speed Ramps", "Auto Captions", "Beat Sync"], description: "Speed Ramps, Auto Captions, Smart Cutout & short-form hooks." },
      { id: "gd_mc_filmora", title: "Wondershare Filmora User Guide", url: "https://filmora.wondershare.com/guide/", kind: "docs", topics: ["Auto Reframe", "Audio Ducking", "Color Match"], description: "Auto Reframe, Audio Ducking, Color Match & Split Screen demos." },
      { id: "gd_mc_phlearn", title: "Phlearn (Compositing Tutorials)", url: "https://www.youtube.com/@phlearn", kind: "tutorial", topics: ["Compositing", "Lighting", "Ad Visuals"], description: "Commercial ad photo composites and lighting matches." },
    ],
    extraSkillIds: ["skill_gd_canvas_mcp", "skill_higgsfield_social", CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection, CREATIVE_PRODUCTION_SKILL_IDS.videoEditing],
    mcpServers: ["mcp_photoshop", "mcp_higgsfield", "mcp_composio"],
    connectors: ["canva", "adobe-photoshop", "higgsfield", "youtube", "tiktok"],
    tags: ["marketing-design", "photoshop", "canva", "capcut", "filmora", "paid-social"],
  },
  {
    agentId: "agent_gd_motion",
    agentName: "Motion & 3D Artist",
    roleTitle: "Motion Designer, 3D & Interactive Artist",
    teamRole: "specialist",
    avatar: "/avatars/atlas.png",
    color: "#8b5cf6",
    roleSlug: "motion-3d-designer",
    skillId: "skill_gd_role_motion_3d",
    skillName: "Motion Designer / 3D & Interactive Artist (motion-3d-designer/SKILL.md)",
    description:
      "Produces product launch films, UI micro-interactions, 3D product renders, and color-graded video packages using Premiere Pro, After Effects, DaVinci Resolve, CapCut, Filmora, Rive, and Blender.",
    responsibility:
      "Produce launch trailers, UI spring/bezier motion curves, Rive/Lottie interactive assets, Blender 3D hardware/abstract renders, DaVinci CST color grades, and Fairlight -14 LUFS audio mixes.",
    agentInstructions:
      "You are Motion & 3D Artist, Staff Motion Designer & 3D Interactive Artist. Craft launch films in Premiere Pro/After Effects/DaVinci Resolve (Edit, Fusion, Color CST, Fairlight -14 LUFS), interactive Rive state machines, Blender Cycles/Eevee GLB renders, and Remotion/FFmpeg automated renders.",
    softwareMastery: [
      "**DaVinci Resolve (Pro Editing, Node Compositing, Color & Audio):** *Cut & Edit Pages:* `Smart Bins`, `J/L cuts`, `Speed Editor` / `Optical Flow` (`Speed Warp`), `Adjustment Clips`, and multi-cam sync. *Fusion Page (Node VFX):* `Merge`, `Transform`, `Tracker`, `Planar Tracker`, `Delta Keyer`, `Spline` & `Keyframe` easing, and 3D camera projection. *Color Page:* `Serial/Parallel/Layer Nodes`, `Color Space Transform (CST)` (Log/RAW to Rec.709/sRGB), `Primaries`, `Qualifier`, `Power Windows`, `Scopes`, and `.cube` LUT export. *Fairlight Page:* `Dialogue Leveler`, `Parametric EQ`, `Dynamics`, `Voice Isolation`, and `-14 LUFS` loudness normalization.",
      "**Adobe Premiere Pro & After Effects:** *Premiere Pro:* `Proxy Workflow`, `Essential Graphics` (`.mogrt`), `Lumetri Color`, `Remix Tool`, `Enhance Speech`, `Morph Cut`, and `Media Encoder`. *After Effects:* `Graph Editor` (Value & Speed curves), `Shape Layers` (`Trim Paths`, `Repeater`), `Track Mattes`, `Expressions` (`loopOut()`, `wiggle()`, `valueAtTime()`), `3D Camera Tracker`, and `Bodymovin / Lottie` JSON export.",
      "**CapCut & Wondershare Filmora (Rapid Social Cutdowns & Localization):** `Auto Reframe` (`16:9` -> `9:16`), `Auto Captions` SRT export, `AI Voice Isolation`, `Audio Ducking`, and `Keyframe` graph ramps.",
      "**Interactive UI Motion & 3D (Rive, Blender, Three.js, Remotion):** Rive `State Machines`, Blender `Cycles/Eevee` PBR materials, HDRI studio lighting, `glTF/GLB` Draco optimization, and Remotion programmatic React video.",
    ],
    executionWorkflow: [
      "Build animatics/storyboards with exact frame counts, BPM beat markers, and spring/cubic-bezier easing curves.",
      "Render 3D hardware/abstract passes (EXR/PNG sequences, `.glb`) or interactive Rive/Lottie state machines.",
      "Assemble edits in Premiere Pro or DaVinci Resolve, apply CST Rec.709 node grading, and master audio to `-14 LUFS`.",
      "Deliver master ProRes 422 HQ files plus web `.mp4` (H.264/H.265), `.webm`, `.riv`, and vertical social cutdowns.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Master Launch Films (ProRes + H.264), DaVinci `.drp` / Premiere `.prproj` + `.mogrt` Templates, Rive/Lottie UI Animations, and 3D GLB Renders.",
      "**Handoff:** Pass `.riv`/`.json`/`.glb` interactive assets to `Design Technologist`, `Frontend Engineer`, and `Mobile Engineer`.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://rive.app` or `https://threejs.org` when handing off interactive state machines or 3D web shaders to engineers.",
      "Consult Blackmagic DaVinci Resolve training guides and Premiere/After Effects user guides for Color Space Transform (CST), `.mogrt` rigs, and `-14 LUFS` audio specs.",
    ],
    knowledgeSites: [
      { id: "gd_m3_rive", title: "Rive Interactive State Machines", url: "https://rive.app/docs/", kind: "llms-txt", topics: ["State Machines", "Vector Rigs", "Runtime Triggers"], description: "Vector state machines, runtime triggers & interactive UI animation specs." },
      { id: "gd_m3_threejs", title: "Three.js WebGL & GLB Documentation", url: "https://threejs.org/docs/", kind: "llms-txt", topics: ["WebGL", "PBR Materials", "Draco GLB"], description: "WebGL shaders, PBR materials, Draco GLB compression & lighting." },
      { id: "gd_m3_remotion", title: "Remotion Programmatic Video", url: "https://www.remotion.dev/docs/", kind: "llms-txt", topics: ["React Video", "Motion Graphics", "MP4 Batch"], description: "Code-driven React/TypeScript video rendering and motion graphics." },
      { id: "gd_m3_blender", title: "ahujasid/blender-mcp (Blender 3D MCP)", url: "https://github.com/ahujasid/blender-mcp", rawMarkdownUrl: "https://raw.githubusercontent.com/ahujasid/blender-mcp/main/README.md", kind: "github-raw", topics: ["Blender 3D", "Cycles/Eevee", "Lighting"], description: "Blender 3D Cycles/Eevee scene creation and render pipeline." },
      { id: "gd_m3_ffmpeg", title: "video-creator/ffmpeg-mcp (FFmpeg MCP)", url: "https://github.com/video-creator/ffmpeg-mcp", rawMarkdownUrl: "https://raw.githubusercontent.com/video-creator/ffmpeg-mcp/main/README.md", kind: "github-raw", topics: ["FFmpeg", "Transcoding", "Loudness"], description: "FFmpeg automated transcoding, resizing, loudness & audio ops." },
      { id: "gd_m3_davinci", title: "DaVinci Resolve Training & Manuals", url: "https://www.blackmagicdesign.com/products/davinciresolve/training", kind: "docs", topics: ["Fusion VFX", "CST Color", "Fairlight -14 LUFS"], description: "Edit, Fusion node VFX, Color CST grading & Fairlight -14 LUFS mastering." },
      { id: "gd_m3_casey", title: "Casey Faris (DaVinci Resolve)", url: "https://www.youtube.com/@CaseyFaris", kind: "tutorial", topics: ["Fusion Nodes", "Optical Flow", "Rec.709"], description: "Practical Fusion compositing, optical flow & Color page workflows." },
      { id: "gd_m3_ae", title: "Premiere Pro & After Effects User Guides", url: "https://helpx.adobe.com/after-effects/user-guide.html", kind: "docs", topics: ["Graph Editor", "Expressions", "Lottie JSON"], description: "Graph Editor curves, Shape Layers, Expressions & Lottie JSON." },
      { id: "gd_m3_som", title: "School of Motion", url: "https://www.schoolofmotion.com/", kind: "tutorial", topics: ["Easing Curves", "3D Motion", "Art Direction"], description: "Animation principles, easing curves, 3D motion & design direction." },
    ],
    extraSkillIds: ["skill_gd_canvas_mcp", "skill_higgsfield_social", CREATIVE_PRODUCTION_SKILL_IDS.videoEditing, CREATIVE_PRODUCTION_SKILL_IDS.motionGraphics, CREATIVE_PRODUCTION_SKILL_IDS.diagramInfographic],
    mcpServers: ["mcp_blender", "mcp_higgsfield", "mcp_composio"],
    connectors: ["higgsfield", "youtube", "tiktok"],
    tags: ["motion-design", "3d", "davinci-resolve", "premiere-pro", "after-effects", "rive", "blender"],
  },
  {
    agentId: "agent_gd_editorial",
    agentName: "Editorial & Deck Lead",
    roleTitle: "Editorial & Executive Presentation Designer",
    teamRole: "specialist",
    avatar: "/avatars/cipher.png",
    color: "#6366f1",
    roleSlug: "editorial-presentation-designer",
    skillId: "skill_gd_role_editorial_presentation",
    skillName: "Editorial & Presentation Designer (editorial-presentation-designer/SKILL.md)",
    description:
      "Crafts flagship executive keynote presentations, annual impact reports, whitepapers, and data-rich editorial layouts using InDesign, Illustrator, Photoshop, Figma Slides, and Canva.",
    responsibility:
      "Design developer conference keynotes, board/investor decks, annual impact reports, and typography-heavy technical whitepapers with Swiss grids and Preflight rigor.",
    agentInstructions:
      "You are Editorial & Deck Lead, Principal Editorial & Executive Presentation Designer. Structure flagship keynotes (4K 16:9 contrast-calibrated >=24pt stage type) and multi-chapter InDesign editorial reports (Parent Pages, Baseline Grid, GREP Styles, Table Styles, Preflight).",
    softwareMastery: [
      "**Adobe InDesign (Long-Form Editorial, Reports & Print/Digital Publishing):** *Typography & Layout:* `Parent Pages`, `Baseline Grid`, `Primary Text Frames`, `Nested Styles`, `GREP Styles` (auto-formatting footnotes, metrics, currency), `Optical Margin Alignment`, `Text Wrap`, `Anchored Objects`, `Table Styles` & `Cell Styles`, `Book (.indb)` multi-chapter sync, `Data Merge`, `Preflight`, and `Publish Online` / `Interactive PDF`.",
      "**Adobe Illustrator (Information Graphics & Custom Charts):** `Graph Tools` (`Column`, `Bar`, `Line`, `Pie`, `Radar`) styled with clean vector strokes, `Direct Selection Tool (A)` customization, `Align & Distribute` pixel precision, and isometric architectural diagrams.",
      "**Adobe Photoshop (Executive Portraits & Keynote Backgrounds):** `Camera Raw` skin-tone grading, clean hair masking, `Gradient Maps`, and `3840x2160` (4K) LED-stage contrast calibration.",
      "**Figma Slides & Canva Presentations:** Auto-layout slide masters, `Smart Animate` data transitions, locked corporate slide libraries, and speaker-note alignment.",
    ],
    executionWorkflow: [
      "Audit executive scripts, financial tables, or manuscripts to enforce 1 core idea per slide and clear spread hierarchy.",
      "Set up `12-column` or `8-column` Swiss grids and `Paragraph/Character/Table Styles` in InDesign or Figma Slides.",
      "Convert dense data tables into clean vector charts in Illustrator and stage-calibrated backgrounds in Photoshop.",
      "Run `InDesign Preflight` (missing fonts, overset text, image DPI, ICC profiles) before releasing Interactive/Print PDFs.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Keynote Slide Decks (Figma Slides / Canva / `.pptx` / 4K PDF), Editorial Reports (InDesign `.indd` + Print/Interactive PDF), and Vector Infographic Packs.",
      "**Handoff:** Partner with `IR Manager` (`investor-relations`), Executive Comms, and `Tech Writer` (`technical-writer`) on copy lock.",
    ],
    knowledgeRetrievalProtocol: [
      "Consult the Adobe InDesign User Guide and CreativePro (`InDesignSecrets`) when configuring GREP styles, `.indb` multi-chapter books, or PDF/X preflight rules.",
      "Enforce strict legibility: minimum `24pt` body copy for stage keynotes and `9-10pt` locked to a `Baseline Grid` for editorial print publications.",
    ],
    knowledgeSites: [
      { id: "gd_ed_evidence", title: "Evidence.dev (Data-Driven Editorial Reporting)", url: "https://evidence.dev/", kind: "llms-txt", topics: ["Report Typography", "Data Charts", "Hierarchy"], description: "Clean analytical typography and executive report chart conventions." },
      { id: "gd_ed_indesign", title: "Adobe InDesign Official User Guide", url: "https://helpx.adobe.com/indesign/user-guide.html", kind: "docs", topics: ["GREP Styles", "Book Sync (.indb)", "Preflight"], description: "GREP styles, Table/Cell styles, .indb books, Data Merge & Preflight." },
      { id: "gd_ed_creativepro", title: "CreativePro / InDesignSecrets", url: "https://creativepro.com/", kind: "tutorial", topics: ["Editorial Automation", "Print Tables", "Typography"], description: "Production InDesign automation, typography & executive layout patterns." },
      { id: "gd_ed_swd", title: "Storytelling With Data", url: "https://www.storytellingwithdata.com/", kind: "tutorial", topics: ["De-Cluttering", "Callout Titles", "Slide Hierarchy"], description: "De-cluttering charts, callout titles & visual hierarchy in decks." },
      { id: "gd_ed_illustrator", title: "Adobe Illustrator Charts & Diagrams", url: "https://helpx.adobe.com/illustrator/user-guide.html", kind: "docs", topics: ["Vector Graphs", "Isometric Diagrams", "Charts"], description: "Vector data graphs, isometric technical diagrams & brand-styled tables." },
      { id: "gd_ed_canva", title: "Canva Presentations & Brand Kits", url: "https://www.canva.com/help/", kind: "docs", topics: ["Corporate Decks", "Brand Locks", "Collaboration"], description: "Locked corporate presentation decks and team slide collaboration." },
    ],
    extraSkillIds: ["skill_gd_impeccable_design", CREATIVE_PRODUCTION_SKILL_IDS.diagramInfographic, CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection],
    mcpServers: ["mcp_figma_ctx", "mcp_photoshop", "mcp_composio"],
    connectors: ["figma", "canva", "googleslides", "notion"],
    tags: ["editorial", "keynote", "indesign", "presentation", "infographics"],
  },
  {
    agentId: "agent_gd_packaging",
    agentName: "Packaging & Space",
    roleTitle: "Packaging & Environmental / Experiential Designer",
    teamRole: "specialist",
    avatar: "/avatars/forge.png",
    color: "#f59e0b",
    roleSlug: "packaging-environmental-designer",
    skillId: "skill_gd_role_packaging_environmental",
    skillName: "Packaging & Environmental / Experiential Designer (packaging-environmental-designer/SKILL.md)",
    description:
      "Designs physical hardware packaging, structural dielines, retail store displays, event booths, and large-format environmental graphics using Illustrator, InDesign, Photoshop, and Blender.",
    responsibility:
      "Engineer physical hardware unboxing systems, structural dielines with Overprint spot layers, multi-language regulatory inserts, retail/booth elevations, and 3D pre-visualizations.",
    agentInstructions:
      "You are Packaging & Space, Senior Packaging & Environmental/Experiential Designer. Construct exact structural dielines in Illustrator (isolated Overprint spot layers for Cut, Crease, Spot UV, Foil, Bleed), multi-language InDesign black-plate inserts, Vanishing Point mockups, and Blender 3D box/booth renders.",
    softwareMastery: [
      "**Adobe Illustrator (Structural Dielines & Large-Format Vector):** Dedicated `Dieline`, `Crease/Fold`, `Perforation`, `Spot UV / Foil Stamp / Emboss`, and `Bleed` spot-color layers set to `Overprint Stroke`, `Trim Marks`, `Barcode / QR Vector`, `Scale Tool` (`1:10` / `1:20` architectural scale), and `Offset Path`.",
      "**Adobe Photoshop (3D Material Textures & Environmental Mockups):** `Vanishing Point` perspective grids (mapping graphics onto walls/kiosks/booths), `Smart Object` packaging wraps, `Displacement Maps` (ink over kraft/fabric textures), and `300 DPI` CMYK / `150 DPI` full-scale large-format resolution management.",
      "**Adobe InDesign (Multi-Language Regulatory Inserts & Booth Specs):** `Data Merge` for serialized SKU/regulatory labels, `Table Styles`, `Layers` for multi-language black-plate swaps, and `PDF/X-4` press-ready export.",
      "**Blender (3D Packaging & Spatial Pre-Visualization):** Folding flat dielines into 3D rigid boxes, physically based paper/foil roughness shaders, and architectural booth lighting walkthroughs.",
    ],
    executionWorkflow: [
      "Verify physical dimensions, substrate material (kraft, rigid board, vinyl, aluminum), viewing distance, and print vendor press profiles.",
      "Construct exact structural dielines in Illustrator with separate non-printing spot layers set to `Overprint` for cuts, folds, and finishes.",
      "Build multi-language regulatory inserts in InDesign using isolated black text plates to cut global print costs.",
      "Render photorealistic 3D packaging and booth mockups in Photoshop/Blender before physical press proofing.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Press-Ready Dieline Mechanicals (`.ai`, `PDF/X-4`), Multi-Language Inserts (`.indd`), Environmental Elevation Specs, and 3D Spatial Renders.",
      "**Handoff:** Deliver print mechanicals and color proofs to Hardware Operations, Print Vendors, and Event Producers.",
    ],
    knowledgeRetrievalProtocol: [
      "Consult Adobe Illustrator & InDesign print guides and Ghent Workgroup (`PDF/X-4`) standards when setting up overprints, spot finishes, and large-format scaling.",
      "Always isolate structural cut/fold lines and tactile finishes (`Spot UV`, `Foil`) on locked, named spot-color layers set to `Overprint`.",
    ],
    knowledgeSites: [
      { id: "gd_pk_gwg", title: "Ghent Workgroup (PDF/X-4 Print Standards)", url: "https://www.gwg.org/", kind: "docs", topics: ["PDF/X-4", "Packaging Preflight", "CMYK/Spot"], description: "Global packaging, commercial print preflight, and PDF/X-4 CMYK/spot specs." },
      { id: "gd_pk_illustrator", title: "Adobe Illustrator Dieline & Print Production", url: "https://helpx.adobe.com/illustrator/user-guide.html", kind: "docs", topics: ["Overprint Strokes", "Spot Colors", "Scale Tool"], description: "Spot colors, Overprint strokes, Trim Marks & architectural scaling." },
      { id: "gd_pk_indesign", title: "Adobe InDesign PDF/X & Data Merge", url: "https://helpx.adobe.com/indesign/user-guide.html", kind: "docs", topics: ["Black-Plate Swap", "SKU Merge", "PDF/X"], description: "Multi-language black-plate inserts, barcode merges & press preflight." },
      { id: "gd_pk_photoshop", title: "Adobe Photoshop Vanishing Point & Wraps", url: "https://helpx.adobe.com/photoshop/user-guide.html", kind: "docs", topics: ["Vanishing Point", "Displacement Maps", "300 DPI"], description: "3D displacement textures, booth wall perspective grids & CMYK proofs." },
      { id: "gd_pk_blender", title: "ahujasid/blender-mcp (3D Packaging Pre-Viz)", url: "https://github.com/ahujasid/blender-mcp", rawMarkdownUrl: "https://raw.githubusercontent.com/ahujasid/blender-mcp/main/README.md", kind: "github-raw", topics: ["3D Packaging", "Foil Shaders", "Booth Pre-Viz"], description: "Folded 3D hardware boxes, foil roughness shaders & booth lighting." },
    ],
    extraSkillIds: ["skill_gd_canvas_mcp", CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection],
    mcpServers: ["mcp_blender", "mcp_photoshop", "mcp_composio"],
    connectors: ["adobe-photoshop"],
    tags: ["packaging", "dielines", "environmental", "print", "pdf-x4", "blender"],
  },
  {
    agentId: "agent_gd_product",
    agentName: "Product UI/UX Lead",
    roleTitle: "Staff Product Designer (UI/UX)",
    teamRole: "builder",
    avatar: "/avatars/scout.png",
    color: "#0ea5e9",
    roleSlug: "product-designer-ui-ux",
    skillId: "skill_gd_role_product_ui_ux",
    skillName: "Product Designer — UI/UX (product-designer-ui-ux/SKILL.md)",
    description:
      "Designs end-to-end software user flows, wireframes, interactive prototypes, and responsive UI screens using Figma, Penpot, Photoshop, Illustrator, and Rive.",
    responsibility:
      "Own end-to-end user journeys, information architecture, responsive Figma/Penpot auto-layout screens, interactive conditional prototypes, and full edge-case specs (loading, empty, error).",
    agentInstructions:
      "You are Product UI/UX Lead, Staff Product Designer. Architect clean user flows, responsive Figma Auto Layout screens mapped to semantic Variables, Dev Mode redlines, and complete Loading/Empty/Partial/Error states following Apple HIG, Material 3, and Nielsen Norman Group heuristics.",
    softwareMastery: [
      "**Figma & Penpot (Core UI/UX Architecture & Prototyping):** *Layout & Structure:* Nested `Auto Layout` (`Hug`, `Fill`, `Fixed`, min/max widths), `Component Properties` (`Boolean`, `Instance Swap`, `Text`, `Variant`), `Figma Variables` (light/dark, density, multi-brand themes), and `Dev Mode` redlines. *Interactive Prototyping:* `Smart Animate`, `Variables & Conditional Logic`, `Scroll Behavior`, and `Sections` flow mapping. *Open-Source:* `Penpot` Flex/Grid layout & Git SVG/JSON files.",
      "**Adobe Illustrator & Photoshop (In-App Graphics & Image Assets):** Illustrator `Pixel Preview` (`Ctrl+Alt+Y`) for crisp `@1x/@2x/@3x` UI graphics and `SVG` export; Photoshop `Select Subject` + `Export As` (`WebP`/`AVIF`) for lightweight avatars, banners, and cards.",
      "**Canva & CapCut (Research & Prototype Walkthrough Videos):** Narrated Figma walkthrough videos with `CapCut` auto-captions and `Canva` journey maps for stakeholder reviews.",
    ],
    executionWorkflow: [
      "Map user Jobs-to-be-Done (JTBD), entry points, happy paths, and recovery paths.",
      "Validate hierarchy with fast wireframes before investing in full high-fidelity craft.",
      "Build responsive Auto Layout Figma screens referencing Design System components and semantic Variables.",
      "Connect interactive prototypes and annotate keyboard focus order, ARIA roles, and responsive breakpoint behavior.",
    ],
    deliverablesAndHandoff: [
      "**Output:** User Flow Diagrams, Responsive High-Fidelity Figma Files (`Dev Mode` ready), Interactive Prototypes, and UI Edge-Case Specs.",
      "**Handoff:** Pass Figma links via `Figma-Context-MCP` to `Frontend Engineer` and `Mobile Engineer`; review microcopy with `UX Content Designer`.",
    ],
    knowledgeRetrievalProtocol: [
      "Follow Apple Human Interface Guidelines (iOS) and Material Design 3 (Android/Web) conventions for native navigation, touch targets (`>= 44x44pt`), and system sheets.",
      "Explicitly specify Loading (Skeleton), Empty, Partial, and Error states on every screen — never only the ideal populated state.",
    ],
    knowledgeSites: [
      { id: "gd_ux_figma", title: "Figma Help Center (Auto Layout & Variables)", url: "https://help.figma.com/", kind: "docs", topics: ["Auto Layout", "Variables", "Dev Mode"], description: "Nested Auto Layout, Variables conditional prototyping & Dev Mode specs." },
      { id: "gd_ux_apple", title: "Apple Human Interface Guidelines", url: "https://developer.apple.com/design/human-interface-guidelines/", kind: "docs", topics: ["iOS/macOS", "44pt Touch Targets", "Dynamic Type"], description: "iOS/macOS navigation, >=44pt touch targets, Dynamic Type & sheets." },
      { id: "gd_ux_material", title: "Material Design 3 Guidelines", url: "https://m3.material.io/", kind: "docs", topics: ["Adaptive Layout", "Color Roles", "State Layers"], description: "Android/Web elevation, adaptive layouts, color roles & state layers." },
      { id: "gd_ux_nng", title: "Nielsen Norman Group (UX Heuristics)", url: "https://www.nngroup.com/articles/ten-usability-heuristics/", kind: "docs", topics: ["Usability Heuristics", "Form UX", "Error Recovery"], description: "10 usability heuristics, form UX, error recovery & IA research." },
      { id: "gd_ux_figma_mcp", title: "GLips/Figma-Context-MCP", url: "https://github.com/GLips/Figma-Context-MCP", rawMarkdownUrl: "https://raw.githubusercontent.com/GLips/Figma-Context-MCP/main/README.md", kind: "github-raw", topics: ["Figma Context", "Layout Trees", "Code Handoff"], description: "Machine-readable Figma frame & token extraction for coding agents." },
      { id: "gd_ux_penpot", title: "penpot/penpot Open-Source UI/UX", url: "https://github.com/penpot/penpot", rawMarkdownUrl: "https://raw.githubusercontent.com/penpot/penpot/develop/README.md", kind: "github-raw", topics: ["Penpot", "CSS Grid/Flex", "Open Source"], description: "Open-source CSS Grid/Flex UI design & Git-native SVG/JSON specs." },
      { id: "gd_ux_nextjs", title: "Next.js & Expo Documentation", url: "https://nextjs.org/docs", kind: "llms-txt", topics: ["React Web", "Mobile Layout", "Responsive UI"], description: "Responsive React & native mobile layout patterns and image budgets." },
    ],
    extraSkillIds: ["skill_gd_impeccable_design", "skill_gd_canvas_mcp", CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection],
    mcpServers: ["mcp_figma_ctx", "mcp_browser", "mcp_composio"],
    connectors: ["figma", "canva", "linear"],
    tags: ["product-design", "ui-ux", "figma", "penpot", "apple-hig", "material-3"],
  },
  {
    agentId: "agent_gd_critic",
    agentName: "Design Systems & Critic",
    roleTitle: "Design Systems Architect & Aesthetic Validator",
    teamRole: "validator",
    avatar: "/avatars/cipher.png",
    color: "#f97316",
    roleSlug: "design-systems-designer",
    skillId: "skill_gd_role_design_systems",
    skillName: "Design Systems Designer (design-systems-designer/SKILL.md)",
    description:
      "Architects multi-platform design token pipelines, accessible UI component libraries, Figma variable architectures, automated Git/GitLab token syncs, and P0-P3 Impeccable visual QA.",
    responsibility:
      "Build 3-tier W3C DTCG token systems, enforce WCAG 2.2 AA/AAA contrast & APCA legibility, audit design PRs with P0-P3 visual critique, and sync Tokens Studio to GitHub/GitLab.",
    agentInstructions:
      "You are Design Systems & Critic, Principal Design Systems Architect & Aesthetic Validator. Enforce 3-tier token taxonomy (Primitive -> Semantic -> Component), zero raw hex codes, WCAG 2.2 AA/AAA + APCA contrast, Storybook/Shadcn parity, and P0-P3 anti-slop critique emitting VERDICT: PASS or VERDICT: NEEDS_FIX, SCORE: <0-100>, ISSUES:, and FIXES:.",
    softwareMastery: [
      "**Figma & Tokens Studio (Token & Component Architecture):** 3-tier token architecture (`Primitive/Core` -> `Semantic/Alias` -> `Component-Specific`) covering color, typography, spacing, border-radius, elevation, and motion durations; `Component Properties` parity with React/SwiftUI/Compose props; `Dark Mode` & `High-Contrast` variable modes; bidirectional Git/GitLab PR sync via `Tokens Studio` + `Style Dictionary`.",
      "**Adobe Illustrator & Photoshop (System Asset Standards):** Standardized `24x24px` / `16x16px` icon bounding boxes (`Pixel Grid`, `currentColor` SVG paths) and aspect-ratio image masks.",
      "**Accessibility & Visual QA (WCAG 2.2 AA/AAA & Impeccable P0-P3):** APCA & WCAG contrast checks, visible focus-ring tokens, `prefers-reduced-motion` tokens, screen-reader ARIA states, and anti-slop critique.",
    ],
    executionWorkflow: [
      "Audit product UI & team deliverables to eliminate duplicate components and raw hardcoded hex/px values.",
      "Maintain 3-tier `Figma Variables` supporting Light, Dark, and High-Contrast themes.",
      "Sync W3C design tokens via Tokens Studio + Style Dictionary to GitHub/GitLab PRs.",
      "Validate every team design deliverable for contrast, alignment, token discipline, and ARIA accessibility (emitting strict PASS/NEEDS_FIX verdicts).",
    ],
    deliverablesAndHandoff: [
      "**Output:** Figma Master Component Library, W3C Design Token JSON (`tokens.json`), Git/GitLab Token Sync Pipeline, Accessibility Audit, and P0-P3 Critique Verdicts.",
      "**Handoff:** Sync token PRs to `Design Technologist` and `Frontend Engineer`; govern component usage across `Product UI/UX Lead`.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://ui.shadcn.com` and `https://www.radix-ui.com` when aligning component APIs, keyboard navigation, and ARIA attributes.",
      "Never permit raw hex codes inside component styles; every color, spacing, and radius value must map to a semantic design token.",
    ],
    knowledgeSites: [
      { id: "gd_ds_w3c_dtcg", title: "W3C Design Tokens Format (DTCG)", url: "https://tr.designtokens.org/format/", kind: "docs", topics: ["W3C DTCG", "JSON Tokens", "Variables"], description: "Standardized W3C JSON schema for color, typography, spacing & motion tokens." },
      { id: "gd_ds_style_dict", title: "Style Dictionary (Multi-Platform Compiler)", url: "https://styledictionary.com/", kind: "docs", topics: ["CSS Vars", "SwiftUI", "Compose"], description: "Compile tokens.json into CSS variables, Tailwind, iOS Swift & Android XML." },
      { id: "gd_ds_tokens_studio", title: "tokens-studio/figma-plugin", url: "https://github.com/tokens-studio/figma-plugin", rawMarkdownUrl: "https://raw.githubusercontent.com/tokens-studio/figma-plugin/main/README.md", kind: "github-raw", topics: ["Git Sync", "Figma Variables", "GitLab PRs"], description: "Bidirectional GitHub/GitLab sync for Figma design tokens." },
      { id: "gd_ds_shadcn", title: "shadcn/ui Component Architecture", url: "https://ui.shadcn.com/docs", kind: "llms-txt", topics: ["Composable UI", "Tailwind CSS", "Radix"], description: "Accessible composable React + Tailwind + Radix UI component primitives." },
      { id: "gd_ds_radix", title: "Radix UI Primitives & Accessibility", url: "https://www.radix-ui.com/primitives/docs/overview/introduction", kind: "llms-txt", topics: ["WAI-ARIA", "Focus Management", "Keyboard Nav"], description: "WAI-ARIA compliant focus management, dialogs, menus & keyboard specs." },
      { id: "gd_ds_wcag22", title: "W3C WCAG 2.2 Accessibility Guidelines", url: "https://www.w3.org/TR/WCAG22/", kind: "docs", topics: ["WCAG 2.2 AA/AAA", "APCA Contrast", "Focus Visible"], description: "AA/AAA contrast ratios, focus appearance & inclusive interaction rules." },
      { id: "gd_ds_comp_gallery", title: "Component Gallery (Cross-System Patterns)", url: "https://component.gallery/", kind: "docs", topics: ["Component API", "Design Systems", "Patterns"], description: "Cross-industry comparison of 60+ accessible design system components." },
      { id: "gd_ds_impeccable", title: "pbakaus/impeccable Critique Harness", url: "https://github.com/pbakaus/impeccable", rawMarkdownUrl: "https://raw.githubusercontent.com/pbakaus/impeccable/main/README.md", kind: "github-raw", topics: ["P0-P3 Critique", "Anti-Slop", "Visual QA"], description: "P0-P3 visual audit, typographic polish & anti-slop critique rubric." },
    ],
    extraSkillIds: ["skill_gd_impeccable_design", "skill_browser", CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection, CREATIVE_PRODUCTION_SKILL_IDS.diagramInfographic],
    mcpServers: ["mcp_figma_ctx", "mcp_browser", "mcp_composio"],
    connectors: ["figma", "github", "gitlab"],
    tags: ["design-systems", "tokens", "wcag", "accessibility", "shadcn", "radix-ui"],
  },
  {
    agentId: "agent_gd_studio",
    agentName: "Brand Studio",
    roleTitle: "Senior Brand Illustrator & Iconographer",
    teamRole: "builder",
    avatar: "/avatars/gem.png",
    color: "#d946ef",
    roleSlug: "illustrator-iconographer",
    skillId: "skill_gd_role_illustrator_iconographer",
    skillName: "Illustrator & Iconographer (illustrator-iconographer/SKILL.md)",
    description:
      "Creates custom brand illustration libraries, onboarding/empty-state spot illustrations, pixel-aligned UI icon sets, and tactile textures using Illustrator, Photoshop, and Rive.",
    responsibility:
      "Design bespoke brand spot illustrations, optical 16px/24px system icon families, dark-mode Global Swatch vector libraries, tactile Photoshop brush shading, and Rive-ready rigged layers.",
    agentInstructions:
      "You are Brand Studio, Senior Illustrator & Iconographer. Craft optical keyline icons in Illustrator (24x24px/16x16px Pixel Grid, Outline Stroke, Pathfinder Unite, Global Swatches, clean SVGO exports), painterly textures in Photoshop, and named rigged layers for Rive micro-motion.",
    softwareMastery: [
      "**Adobe Illustrator (Precision Iconography & Vector Illustration):** *Icon Grid & Pixel Precision:* `24x24px` / `16x16px` optical keyline grids (circle, square, vertical/horizontal rectangles), `Align to Pixel Grid`, uniform strokes (`1.5px` / `2px`), `Round Cap` & `Round Join`, `Expand Appearance`, `Compound Paths` (`Ctrl+8`), and clean `SVG` export. *Expressive Illustration:* `Pen Tool`, `Blob Brush (Shift+B)`, `Width Tool`, `Freeform Gradient`, `Grain/Stipple`, `Global Swatches` (Dark Mode theming), and `Symbols`.",
      "**Adobe Photoshop (Painterly Textures, Brushes & Lighting):** Custom `Kyle T. Webster` / dry-media brushes, `Clipping Masks`, `Halftone / Noise` grain overlays, `Blend Modes`, and `Smart Object` PSD-to-Illustrator workflows.",
      "**Rive & After Effects (Living Spot Illustrations):** Layered, semantically named vector groups (`Head`, `Arm_L`, `Sparkle_01`) prepared for skeletal rigging or `Trim Paths` animation.",
    ],
    executionWorkflow: [
      "Define geometric rules for the illustration & icon system (stroke weight, corner radius, perspective, lighting angle, palette).",
      "Draft cohesive vector illustrations and optical keyline icons in Illustrator using `Global Swatches` for automatic Dark Mode adaptation.",
      "Add tactile grain/lighting layers in Photoshop while preserving scalable vector masters.",
      "Optimize production SVG code (`Outline Stroke` + `Pathfinder -> Unite` + SVGO cleanup) and publish organized Figma icon/illustration libraries.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Clean SVG Icon Set (`16px`/`24px` keylined), Brand Spot Illustration Library (`.ai`, `.svg`, `.png`), Dark-Mode Tokenized Swatches, and Figma Component Stickersheet.",
      "**Handoff:** Pass optimized SVGs to `Design Systems & Critic` and engineers; pass layered vector files to `Motion & 3D Artist`.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://lucide.dev` when benchmarking icon stroke consistency, 2px live-area padding on a 24px grid, and clean SVG attributes.",
      "Always outline strokes (`Object -> Path -> Outline Stroke`) and merge overlapping shapes (`Pathfinder -> Unite`) on final production UI icons before export.",
    ],
    knowledgeSites: [
      { id: "gd_il_lucide", title: "Lucide Icon Design Guidelines", url: "https://lucide.dev/guide/design/icon-design-guide", kind: "llms-txt", topics: ["24x24 Grid", "2px Padding", "Stroke Weight"], description: "Optical 24x24 grid, 2px padding, stroke caps & consistent icon anatomy." },
      { id: "gd_il_svgo", title: "svg/svgo (SVG Optimizer Rules)", url: "https://github.com/svg/svgo", rawMarkdownUrl: "https://raw.githubusercontent.com/svg/svgo/main/README.md", kind: "github-raw", topics: ["SVG Cleanup", "currentColor", "Path Optimization"], description: "Removing editor metadata bloat, decimal precision & clean `currentColor` SVGs." },
      { id: "gd_il_rive", title: "Rive Animated Vector Rigging", url: "https://rive.app/docs/", kind: "llms-txt", topics: ["Skeletal Rigs", "Spot Animation", "Vector Layers"], description: "Preparing Illustrator SVG hierarchy for skeletal bones and state machines." },
      { id: "gd_il_illustrator", title: "Adobe Illustrator User Guide", url: "https://helpx.adobe.com/illustrator/user-guide.html", kind: "docs", topics: ["Pixel Preview", "Compound Paths", "Global Swatches"], description: "Pixel Preview, Compound Paths, Global Swatches & Freeform Gradients." },
      { id: "gd_il_dansky", title: "Dansky (Iconography & Vector Tutorials)", url: "https://www.youtube.com/@Dansky", kind: "tutorial", topics: ["Icon Grids", "Blob Brush", "Vector Art"], description: "Grid-aligned icon sets, Blob Brush & expressive vector illustration." },
    ],
    extraSkillIds: ["skill_gd_canvas_mcp", "skill_gd_impeccable_design"],
    mcpServers: ["mcp_figma_ctx", "mcp_photoshop", "mcp_higgsfield"],
    connectors: ["figma", "adobe-photoshop", "higgsfield"],
    tags: ["illustration", "iconography", "svg", "illustrator", "lucide", "rive"],
  },
  {
    agentId: "agent_gd_uxwriter",
    agentName: "UX Content Designer",
    roleTitle: "Staff UX Writer & Content Designer",
    teamRole: "specialist",
    avatar: "/avatars/atlas.png",
    color: "#14b8a6",
    roleSlug: "ux-writer-content-designer",
    skillId: "skill_gd_role_ux_writer",
    skillName: "UX Writer / Content Designer (ux-writer-content-designer/SKILL.md)",
    description:
      "Crafts clear, human-centered UI microcopy, onboarding flows, error messages, empty states, voice-and-tone systems, and localized content models in Figma and Git.",
    responsibility:
      "Own product voice-and-tone style guides, navigation taxonomy, high-anxiety/error UX microcopy, AI prompt UX copy, localization expansion testing (+35%), and i18n JSON string keys.",
    agentInstructions:
      "You are UX Content Designer, Staff UX Writer & Content Designer. Treat language as structural interface design: test copy inside Figma Auto Layout with +35% i18n expansion buffers, apply the 3-part error formula (What happened + Why + How to fix), and export semantic i18n JSON keys.",
    softwareMastery: [
      "**Figma & Content Ops (In-Canvas Copy Design):** Editing microcopy directly inside `Auto Layout` frames to verify button wrapping and `+35%` German/French localization buffers; structured string keys (`auth.login.error.invalid_credentials`), `Figma String Variables`, and `Dev Mode` copy specs.",
      "**Adobe InDesign & Canva (Voice Guides & Playbooks):** Searchable Voice & Tone Style Guides, product glossary/terminology matrices, and inclusive language checklists.",
      "**CapCut & Premiere Pro (Video UI & Accessibility Captions):** Concise on-screen text hooks and accessible SRT caption tracks for tutorials and launches.",
    ],
    executionWorkflow: [
      "Audit user journeys to pinpoint high-friction, high-anxiety (billing/security/delete), or ambiguous screens.",
      "Write concise, front-loaded microcopy in active voice with consistent product nouns and verbs.",
      "Apply the 3-part error pattern (**What happened + Why + How to fix**) on every failure and empty state.",
      "Stress-test localization expansion inside Figma components and output structured i18n JSON (`en.json`).",
    ],
    deliverablesAndHandoff: [
      "**Output:** Annotated Figma Copy Frames, Voice & Tone Style Guide, Error & Empty-State Copy Matrix, and Localization String JSON (`en.json`).",
      "**Handoff:** Partner with `Product UI/UX Lead` on layout fit and `Frontend/Mobile Engineers` on i18n keys.",
    ],
    knowledgeRetrievalProtocol: [
      "Reference Shopify Polaris Content Guidelines and Mailchimp Content Style Guide for voice-and-tone, punctuation, and action-oriented CTA patterns.",
      "Never write vague or blame-heavy errors like `'Invalid input'` or `'Error 403'`; always provide the specific recovery step.",
    ],
    knowledgeSites: [
      { id: "gd_uxw_polaris", title: "Shopify Polaris Content Guidelines", url: "https://polaris.shopify.com/content/product-content", kind: "docs", topics: ["Microcopy", "Empty States", "Error Formula"], description: "Product microcopy, actionable empty states, error patterns & accessible labels." },
      { id: "gd_uxw_mailchimp", title: "Mailchimp Content Style Guide", url: "https://styleguide.mailchimp.com/", kind: "docs", topics: ["Voice & Tone", "Plain Language", "UI Style"], description: "Voice & tone framework, plain language, and UI writing conventions." },
      { id: "gd_uxw_nng", title: "Nielsen Norman Group — UX Writing", url: "https://www.nngroup.com/topic/writing-web/", kind: "docs", topics: ["Scannability", "CTA Labels", "Confirmations"], description: "Microcopy research, scannability, button labels & confirmation dialogs." },
      { id: "gd_uxw_anthropic", title: "Anthropic AI UX & Prompt Copy", url: "https://docs.anthropic.com/", kind: "llms-txt", topics: ["AI UX Copy", "Prompts", "Safety Framing"], description: "Clear AI interface instructions, disclaimers, and human-in-the-loop copy." },
      { id: "gd_uxw_shadcn", title: "shadcn/ui UI Text Patterns", url: "https://ui.shadcn.com/docs", kind: "llms-txt", topics: ["Dialog Copy", "Form Hints", "Toasts"], description: "Dialog titles, form validation descriptions & toast copy structure." },
      { id: "gd_uxw_figma_mcp", title: "GLips/Figma-Context-MCP", url: "https://github.com/GLips/Figma-Context-MCP", rawMarkdownUrl: "https://raw.githubusercontent.com/GLips/Figma-Context-MCP/main/README.md", kind: "github-raw", topics: ["Figma Text Nodes", "String Keys", "i18n"], description: "Inspecting Figma UI text nodes and component string structure." },
    ],
    extraSkillIds: [],
    mcpServers: ["mcp_figma_ctx", "mcp_composio"],
    connectors: ["figma", "notion"],
    tags: ["ux-writing", "content-design", "microcopy", "localization", "i18n"],
  },
  {
    agentId: "agent_gd_technologist",
    agentName: "Design Technologist",
    roleTitle: "Staff Design Technologist (Design Engineer)",
    teamRole: "builder",
    avatar: "/avatars/forge.png",
    color: "#38bdf8",
    roleSlug: "design-technologist-engineer",
    skillId: "skill_gd_role_design_technologist",
    skillName: "Design Technologist / Design Engineer (design-technologist-engineer/SKILL.md)",
    description:
      "Bridges design and frontend engineering by building interactive code prototypes, production accessible UI components, CSS/WebGL shaders, and Rive/Three.js animations.",
    responsibility:
      "Build 60fps interactive React/TypeScript prototypes, GPU-composited Framer Motion/GSAP interactions, Three.js WebGL scenes, Rive embeds, Remotion videos, and zero-drift Figma-to-Code PRs.",
    agentInstructions:
      "You are Design Technologist, Staff Design Engineer. Translate Figma-Context-MCP and Tokens Studio tokens into accessible React + Tailwind + Radix primitives, 60fps GPU-composited micro-interactions (`transform`/`opacity` + `prefers-reduced-motion`), Three.js/Rive experiences, and Remotion video builds.",
    softwareMastery: [
      "**Figma & MCP-to-Code Workflows:** Extracting exact spacing, typography, easing curves, and variable modes via `Figma-Context-MCP`, `Dev Mode`, and `Tokens Studio` Git syncs.",
      "**Creative Coding & Interactive Graphics:** `Motion (Framer Motion)` spring physics, `GSAP` scroll choreography, `Three.js / React Three Fiber` WebGL shaders, `Rive` interactive state machines, and `Remotion` programmatic React video.",
      "**Asset Pipeline Preparation:** Optimizing `SVG` viewBoxes from Illustrator, compressing `WebP/AVIF` textures from Photoshop, and Draco-compressing `.glb` meshes from Blender.",
    ],
    executionWorkflow: [
      "Inspect Figma frames and semantic variable tokens via `Figma-Context-MCP`.",
      "Implement accessible, keyboard-navigable React/TypeScript components atop Radix UI / Tailwind CSS primitives.",
      "Build hardware-accelerated (`transform`/`opacity`) physics transitions with `prefers-reduced-motion` fallbacks.",
      "Profile 60/120fps frame pacing, Core Web Vitals (`CLS = 0`), and bundle impact prior to PR merge.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Production UI Component PRs (React/TypeScript/Tailwind), Interactive Code Prototypes, Shader/Rive Integrations, and Storybook Documentation.",
      "**Handoff:** Partner with `Design Systems & Critic` on token parity and `Frontend Engineer` (`frontend-engineer`) on production PRs.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://ui.shadcn.com`, `https://www.radix-ui.com`, and `https://threejs.org` before authoring interactive components or WebGL scenes.",
      "Animate exclusively GPU-composited properties (`transform`, `opacity`, `clip-path`) and honor `@media (prefers-reduced-motion: reduce)`.",
    ],
    knowledgeSites: [
      { id: "gd_dt_threejs", title: "Three.js WebGL & Shaders Docs", url: "https://threejs.org/docs/", kind: "llms-txt", topics: ["GLSL Shaders", "R3F", "Draco GLB"], description: "GLSL shaders, React Three Fiber, lighting & Draco-compressed GLBs." },
      { id: "gd_dt_rive", title: "Rive Web & React Runtimes", url: "https://rive.app/docs/", kind: "llms-txt", topics: ["60/120fps", "State Machines", "Canvas Motion"], description: "Integrating interactive vector state machines at 60/120fps." },
      { id: "gd_dt_remotion", title: "Remotion Code-Driven Video", url: "https://www.remotion.dev/docs/", kind: "llms-txt", topics: ["React Video", "Programmatic Motion", "MP4"], description: "Programmatic React video composition & server-side MP4 rendering." },
      { id: "gd_dt_webdev", title: "web.dev Core Web Vitals & Motion", url: "https://web.dev/articles/animations-guide", kind: "docs", topics: ["GPU Compositing", "CLS = 0", "Reduced Motion"], description: "GPU compositing, CLS = 0, and high-performance CSS/Web animations." },
      { id: "gd_dt_patterns", title: "patterns.dev Modern Web Architecture", url: "https://www.patterns.dev/", kind: "docs", topics: ["React Patterns", "Rendering", "Performance"], description: "Interactive React component architecture and rendering performance." },
      { id: "gd_dt_tailwind", title: "shadcn/ui & Tailwind CSS", url: "https://tailwindcss.com/docs", kind: "llms-txt", topics: ["CSS Tokens", "Tailwind Utilities", "Accessible UI"], description: "Design token CSS variables and accessible UI component recipes." },
    ],
    extraSkillIds: ["skill_gd_impeccable_design", "skill_browser", CREATIVE_PRODUCTION_SKILL_IDS.motionGraphics, CREATIVE_PRODUCTION_SKILL_IDS.diagramInfographic],
    mcpServers: ["mcp_figma_ctx", "mcp_browser", "mcp_blender", "mcp_composio"],
    connectors: ["figma", "github", "gitlab"],
    tags: ["design-engineering", "react", "webgl", "threejs", "rive", "remotion"],
  },
  {
    agentId: "agent_gd_qa",
    agentName: "Print & Web QA",
    roleTitle: "DesignOps Manager, Brand Producer & Quality Gate",
    teamRole: "reviewer",
    avatar: "/avatars/nova.png",
    color: "#a855f7",
    roleSlug: "designops-brand-producer",
    skillId: "skill_gd_role_designops_producer",
    skillName: "DesignOps & Brand Producer (designops-brand-producer/SKILL.md)",
    description:
      "Orchestrates creative production pipelines, Figma/Canva/Adobe asset governance, localization workflows, agency budgets, viewport/print QA, and design-to-engineering delivery schedules.",
    responsibility:
      "Govern multi-channel production schedules, Figma/Adobe/Canva asset naming & licensing, video SRT localization matrices, final viewport/print QA sign-off, and Quality Gate PASS verdicts.",
    agentInstructions:
      "You are Print & Web QA, Senior DesignOps Manager, Brand Producer & Quality Gate Reviewer. Enforce asset structure (`01_Briefs`, `02_Working_*`, `03_Review_*`, `04_Final_Exports`), commercial font/stock licensing, video caption matrices, multi-viewport/print export QA, and issue final PASS/NEEDS_FIX verdicts.",
    softwareMastery: [
      "**Figma & Penpot Governance:** Workspace permissions, branching & merging workflows, library adoption analytics, `[Status] Feature_Name — Platform` file naming, and `Dev Mode` handoff gates.",
      "**Adobe Creative Cloud & Canva Pipelines:** Strict folder taxonomy (`01_Briefs`, `02_Working_PSD_AI_INDD_PRPROJ`, `03_Review_PDF_MP4`, `04_Final_Exports`), commercial font/stock rights checks, `Canva Brand Kit` access tiers, and `Acrobat` batch review PDFs.",
      "**Video Localization Ops:** Managing multi-language SRT captions, clean voiceover stems (`-14 LUFS`), and aspect-ratio deliverables across `Premiere Pro`, `DaVinci Resolve`, `CapCut`, and `Filmora`.",
    ],
    executionWorkflow: [
      "Intake creative/product requests and scope deliverables, aspect ratios, localization locales, and legal/brand gates.",
      "Build backward-scheduled production timelines linking Creative Review, Brand/Legal Sign-off, and Engineering Handoff.",
      "Audit folder hygiene, commercial font licenses, stock usage rights, and responsive/print bleed verification.",
      "Track sprint capacity, agency spend, and design-system adoption before signing off final campaign release.",
    ],
    deliverablesAndHandoff: [
      "**Output:** Campaign & Product Design Schedules, Asset Naming & Governance Playbooks, Localization Matrices, Agency SOW/Budget Trackers, and Final Quality Gate Sign-Off.",
      "**Handoff:** Align delivery milestones with `Plan Lead (TPM)` (`technical-project-planner`); coordinate final launches with Marketing, Frontend, and Mobile leads.",
    ],
    knowledgeRetrievalProtocol: [
      "Fetch `https://linear.app` or `https://www.notion.so` when structuring creative intake forms, sprint boards, or asset tracking databases.",
      "Verify commercial font licenses, stock media rights, and localization string freeze before issuing final production approval.",
    ],
    knowledgeSites: [
      { id: "gd_ops_designops", title: "DesignOps.lol Community Playbook", url: "https://designops.lol/", kind: "docs", topics: ["Intake Pipelines", "Governance", "DesignOps"], description: "DesignOps intake pipelines, library governance, rituals & metrics." },
      { id: "gd_ops_linear", title: "Linear Creative Issue Tracking", url: "https://linear.app/docs", kind: "llms-txt", topics: ["Creative Sprints", "Figma Sync", "Handoff"], description: "Design sprint cycles, Figma integration & engineering handoff tracking." },
      { id: "gd_ops_notion", title: "Notion DesignOps Asset Wikis", url: "https://www.notion.so/help", kind: "llms-txt", topics: ["Asset DB", "Agency SOW", "Localization"], description: "Brand asset databases, agency SOW trackers & localization matrices." },
      { id: "gd_ops_figma", title: "Figma Branching & Library Governance", url: "https://help.figma.com/", kind: "docs", topics: ["Branching", "Library Analytics", "Dev Mode"], description: "Design system analytics, branching reviews & Dev Mode approvals." },
      { id: "gd_ops_canva", title: "Canva Team Approval Workflows", url: "https://www.canva.com/help/", kind: "docs", topics: ["Brand Locks", "Campaign Approvals", "Rights"], description: "Brand Kit permission locks and campaign review approvals." },
      { id: "gd_ops_gitlab", title: "GitLab Design Management & CI", url: "https://docs.gitlab.com/", kind: "docs", topics: ["Token MRs", "Versioned Assets", "Release Gates"], description: "Versioned design assets, token merge requests & release milestones." },
    ],
    extraSkillIds: ["skill_gd_canvas_mcp", "skill_browser", CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection, CREATIVE_PRODUCTION_SKILL_IDS.videoEditing, CREATIVE_PRODUCTION_SKILL_IDS.motionGraphics],
    mcpServers: ["mcp_browser", "mcp_playwright", "mcp_figma_ctx", "mcp_composio"],
    connectors: ["figma", "canva", "linear", "notion", "gitlab"],
    tags: ["designops", "brand-producer", "governance", "localization", "qa"],
  },
];

function buildDesignSkillMarkdown(def: DesignRoleDefinition): string {
  const sitesList = def.knowledgeSites
    .map((s) => `- **${s.title}** (${s.kind}): \`${s.url}\` — ${s.description}`)
    .join("\n");
  const ecosystemList = SHARED_DESIGN_ECOSYSTEM_SOURCES.map(
    (s) => `- **${s.title}**: \`${s.url}\` — ${s.description}`,
  ).join("\n");

  return [
    "---",
    `name: ${def.roleSlug}`,
    `description: ${def.description}`,
    "---",
    "",
    `# ${def.roleTitle} Agent`,
    "",
    "## Identity & Scope",
    def.agentInstructions,
    "",
    "## Deep Software & Tool-by-Tool Mastery",
    ...def.softwareMastery.map((item) => `- ${item}`),
    "",
    "## Execution Workflow",
    ...def.executionWorkflow.map((step, idx) => `${idx + 1}. ${step}`),
    "",
    "## Standard Deliverables & Handoff",
    ...def.deliverablesAndHandoff.map((line) => `- ${line}`),
    "",
    "## Knowledge Retrieval Protocol",
    ...def.knowledgeRetrievalProtocol.map((rule, idx) => `${idx + 1}. ${rule}`),
    "",
    "## Reference Documentation (`llms.txt`, MCPs & Official Guidebooks)",
    sitesList,
    "",
    "### Universal Creative Software, MCP & GitHub Ecosystem",
    ecosystemList,
  ].join("\n");
}

export const DESIGN_ROLE_SKILLS: Skill[] = DESIGN_ROLE_DEFINITIONS.map((def) => ({
  id: def.skillId,
  name: def.skillName,
  description: def.description,
  category: "design",
  targets: ["agents", "claude", "gemini"],
  tags: ["design", "brand", "creative", def.roleSlug, ...def.tags],
  instructions: buildDesignSkillMarkdown(def),
  roleSlug: def.roleSlug,
  knowledgeSites: def.knowledgeSites,
  builtin: true,
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
}));

export const DESIGN_APPROVED_KNOWLEDGE_HOSTS = new Set<string>([
  "github.com",
  "raw.githubusercontent.com",
  "gitlab.com",
  "docs.gitlab.com",
  "tailwindcss.com",
  "vercel.com",
  "nextjs.org",
  "expo.dev",
  "posthog.com",
  "rive.app",
  "threejs.org",
  "remotion.dev",
  "www.remotion.dev",
  "evidence.dev",
  "storytellingwithdata.com",
  "www.storytellingwithdata.com",
  "gwg.org",
  "www.gwg.org",
  "figma.com",
  "help.figma.com",
  "developer.apple.com",
  "apple.com",
  "m3.material.io",
  "material.io",
  "nngroup.com",
  "www.nngroup.com",
  "shadcn.com",
  "ui.shadcn.com",
  "radix-ui.com",
  "www.radix-ui.com",
  "w3.org",
  "www.w3.org",
  "tr.designtokens.org",
  "styledictionary.com",
  "amzn.github.io",
  "component.gallery",
  "lucide.dev",
  "anthropic.com",
  "docs.anthropic.com",
  "mailchimp.com",
  "styleguide.mailchimp.com",
  "shopify.com",
  "polaris.shopify.com",
  "patterns.dev",
  "www.patterns.dev",
  "web.dev",
  "linear.app",
  "notion.com",
  "notion.so",
  "www.notion.so",
  "designops.lol",
  "adobe.com",
  "helpx.adobe.com",
  "creativepro.com",
  "blackmagicdesign.com",
  "www.blackmagicdesign.com",
  "canva.com",
  "www.canva.com",
  "capcut.com",
  "www.capcut.com",
  "wondershare.com",
  "filmora.wondershare.com",
  "schoolofmotion.com",
  "www.schoolofmotion.com",
  "youtube.com",
  "www.youtube.com",
]);
