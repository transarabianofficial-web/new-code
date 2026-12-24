import { readFile } from "node:fs/promises";
import type { Skill } from "@opencrew/contracts";

export const HIGGSFIELD_REFERENCE_SKILL_IDS = {
  masterCinema: "skill_higgsfield_master_cinema_reference",
  promptWriting: "skill_higgsfield_prompt_writing",
  luxuryEyewearAssets: "skill_higgsfield_luxury_eyewear_assets",
} as const;

const targets: Skill["targets"] = ["agents", "claude", "gemini"];

function referenceSkill(input: Omit<Skill, "builtin" | "targets">): Skill {
  return {
    ...input,
    builtin: true,
    targets: [...targets],
    tags: [...new Set([...(input.tags ?? []), "higgsfield", "ai-film-production", "user-supplied-reference"])],
  };
}

/** User-uploaded Higgsfield references. Their claims are not independently verified by this catalog. */
export const HIGGSFIELD_REFERENCE_SKILLS: Skill[] = [
  referenceSkill({
    id: HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema,
    name: "Higgsfield Studio Cinema & Source Notes",
    description:
      "Progressive reference pack for uploaded Higgsfield notes, fetched target-project and playlist summaries, source-linked segment notes, and evidence-tagged production workflows.",
    category: "research",
    tags: ["higgsfield-studio", "film-reference", "workshop-notes", "source-crosswalk", "cinematography"],
    instructions: `Use the attached \`higgsfield_studio_master_skill.txt\` as a user-supplied reference dossier for film, prompt, workshop, and studio notes. Load only the relevant section when needed; do not inject the full dossier into every task.

Evidence and provenance rules:
- Attribute claims to the uploaded dossier and cite its numbered section, source ID, or prompt heading. The file is not an independent capture of the linked pages or videos, and its use of the word “verified” does not establish verification in this workspace.
- Distinguish fetched public-page text and playlist listings from authenticated project access, media review, full-video playback, or complete transcript review. Never claim private project workspaces or generated media were inspected; cite only the access status recorded in the attached index.
- Cross-check exact IDs against the attached \`higgsfield-source-index.md\`. Target-specific project, segment, and video notes are attached as separate \`source-pack_...md\` files; use only the matching source ID and respect each file's evidence status. The supplied Dark Butterfly target ID returns a B2 Goldfish page with an empty brief; the uploaded dossier's separate ID returns the Dark Butterfly brief. The supplied Love Story ID is a child folder under parent ID \`b6e3c624-233b-4939-be06-21c9973532b8\`, while the upload calls the parent Love Story; and the supplied ZEPHYR: PRIMAL target differs from the dossier's Zephyr Special. Keep those records distinct.
- Dates in the dossier marked December 17–18, 2026 are later than the current date, December 2, 2026. Treat those timestamps and any associated feature claims as unresolved, not verified current facts.
- Distinguish a prompt or method described in the notes from an actual generated asset, observed visual result, or tested workflow. Preserve unknowns and rights/consent status.

Use the production ideas as optional, tool-conditional reference only. Check current tool availability, schema, model support, rights, cost, and user authorization before suggesting an operation. The source file may contain long prompt examples; summarize reusable technique rather than copying expressive source passages into unrelated work.`,
  }),
  referenceSkill({
    id: HIGGSFIELD_REFERENCE_SKILL_IDS.promptWriting,
    name: "Higgsfield Prompt Writing (Uploaded Reference)",
    description:
      "Detailed FAST/PRO prompt-writing guide covering references, scene blocking, camera, lens, acting, continuity, image edits, dialogue, audio, troubleshooting, and audits.",
    category: "design",
    tags: ["prompt-writing", "fast-mode", "pro-mode", "camera", "acting", "continuity"],
    instructions: `Use the attached \`higgsfield-skill-prompt-writing.md\` as the full prompt-writing reference when preparing or revising Higgsfield image/video prompts. Apply its FAST or PRO workflow, explicit reference roles, first-frame/blocking/shot structure, physically coherent camera and lens instructions, acting tasks, audio inventory, continuity checks, and targeted troubleshooting.

The file is user-supplied guidance, not a guarantee about current model behavior. Before generation, inspect the actual connected tool and schema; do not assume a model, parameter, reference syntax, or feature exists. Do not claim a prompt was tested unless a result was generated and reviewed. Follow consent, rights, privacy, and cost gates; prompt writing alone does not authorize a paid run or an external upload.`,
  }),
  referenceSkill({
    id: HIGGSFIELD_REFERENCE_SKILL_IDS.luxuryEyewearAssets,
    name: "Luxury Eyewear Commercial Asset Prompt Library",
    description:
      "Uploaded prompt reference for unbranded eyewear/product shots, character sheets, editorial wardrobe, London location plates, car placement, bedroom, and instant-camera props.",
    category: "design",
    tags: ["asset-prompts", "luxury-eyewear", "product-photography", "character-sheets", "locations"],
    instructions: `Use the attached \`luxury-eyewear-asset-prompts.md\` as an optional, user-supplied prompt library for reference images and production assets. It contains product, character, location, vehicle-placement, and prop prompt entries; it is not a verified inventory of generated files.

The image URLs in that file are references only and were not downloaded or visually inspected. Confirm that referenced inputs are actually attached and authorized before using them; never imply an unavailable reference has been supplied. Preserve the file's unbranded-product guidance, obtain appropriate consent for identity-based imagery, and check the active model's supported inputs/settings. Do not run generation, spend credits, publish, or upload private assets without explicit authorization.`,
  }),
];

export interface HiggsfieldReferenceFile {
  id: string;
  skillId: string;
  name: string;
  format: string;
  mime: string;
  resourcePath: string;
  sourceUrl: URL;
}

const resourceRoot = new URL("../resources/higgsfield/", import.meta.url);
const uploadedReferenceFiles: HiggsfieldReferenceFile[] = [
  {
    id: "sfile_skill_higgsfield_master_cinema_reference_master",
    skillId: HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema,
    name: "higgsfield_studio_master_skill.txt",
    format: "txt",
    mime: "text/plain",
    resourcePath: "higgsfield_studio_master_skill.txt",
    sourceUrl: new URL("higgsfield_studio_master_skill.txt", resourceRoot),
  },
  {
    id: "sfile_skill_higgsfield_master_cinema_reference_source_index",
    skillId: HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema,
    name: "higgsfield-source-index.md",
    format: "md",
    mime: "text/markdown",
    resourcePath: "higgsfield-source-index.md",
    sourceUrl: new URL("higgsfield-source-index.md", resourceRoot),
  },
  {
    id: "sfile_skill_higgsfield_prompt_writing_guide",
    skillId: HIGGSFIELD_REFERENCE_SKILL_IDS.promptWriting,
    name: "higgsfield-skill-prompt-writing.md",
    format: "md",
    mime: "text/markdown",
    resourcePath: "higgsfield-skill-prompt-writing.md",
    sourceUrl: new URL("higgsfield-skill-prompt-writing.md", resourceRoot),
  },
  {
    id: "sfile_skill_higgsfield_luxury_eyewear_assets_prompts",
    skillId: HIGGSFIELD_REFERENCE_SKILL_IDS.luxuryEyewearAssets,
    name: "luxury-eyewear-asset-prompts.md",
    format: "md",
    mime: "text/markdown",
    resourcePath: "luxury-eyewear-asset-prompts.md",
    sourceUrl: new URL("luxury-eyewear-asset-prompts.md", resourceRoot),
  },
];

const sourcePackEntries = [
  { id: "source_project_dark_butterfly_target", name: "source-pack_project_dark-butterfly-target_SKILL.md", resourcePath: "source-pack/projects/dark-butterfly-target/SKILL.md" },
  { id: "source_project_dark_butterfly_master_upload", name: "source-pack_project_dark-butterfly-master-upload-source_SKILL.md", resourcePath: "source-pack/projects/dark-butterfly-master-upload-source/SKILL.md" },
  { id: "source_project_zephyr_primal", name: "source-pack_project_zephyr-primal_SKILL.md", resourcePath: "source-pack/projects/zephyr-primal/SKILL.md" },
  { id: "source_project_good_boy", name: "source-pack_project_good-boy_SKILL.md", resourcePath: "source-pack/projects/good-boy/SKILL.md" },
  { id: "source_project_good_boy_sequence_map", name: "source-pack_project_good-boy_sequence-map.md", resourcePath: "source-pack/projects/good-boy/sequence-map.md" },
  { id: "source_project_good_boy_boss_scene", name: "source-pack_project_good-boy_segment_boss-back-room_SKILL.md", resourcePath: "source-pack/projects/good-boy/segments/boss-back-room/SKILL.md" },
  { id: "source_project_close_enough", name: "source-pack_project_close-enough-new-york_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/SKILL.md" },
  { id: "source_project_close_enough_k01", name: "source-pack_segment_close-enough_K01-studio_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K01-studio/SKILL.md" },
  { id: "source_project_close_enough_k02", name: "source-pack_segment_close-enough_K02-the-shot_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K02-the-shot/SKILL.md" },
  { id: "source_project_close_enough_k03", name: "source-pack_segment_close-enough_K03-darkroom_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K03-darkroom/SKILL.md" },
  { id: "source_project_close_enough_k04", name: "source-pack_segment_close-enough_K04-night-ride_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K04-night-ride/SKILL.md" },
  { id: "source_project_close_enough_k05_k06", name: "source-pack_segment_close-enough_K05-K06-six-nights_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K05-K06-six-nights/SKILL.md" },
  { id: "source_project_close_enough_k07", name: "source-pack_segment_close-enough_K07-the-phone_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K07-the-phone/SKILL.md" },
  { id: "source_project_close_enough_k08", name: "source-pack_segment_close-enough_K08-apartment_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K08-apartment/SKILL.md" },
  { id: "source_project_close_enough_k09_k10", name: "source-pack_segment_close-enough_K09-K10-floor-ending_SKILL.md", resourcePath: "source-pack/projects/close-enough-new-york/segments/K09-K10-floor-ending/SKILL.md" },
  { id: "source_project_neon_cinema_car_folder", name: "source-pack_project_neon-cinema-09-car-folder_SKILL.md", resourcePath: "source-pack/projects/neon-cinema-09-car-folder/SKILL.md" },
  { id: "source_video_38f14vHSCFo", name: "source-pack_video_38f14vHSCFo_SKILL.md", resourcePath: "source-pack/videos/38f14vHSCFo/SKILL.md" },
  { id: "source_video_1BzzdY_nK9A", name: "source-pack_video_1BzzdY-nK9A_SKILL.md", resourcePath: "source-pack/videos/1BzzdY-nK9A/SKILL.md" },
  { id: "source_video_cBxKZcalwkM", name: "source-pack_video_cBxKZcalwkM_SKILL.md", resourcePath: "source-pack/videos/cBxKZcalwkM/SKILL.md" },
  { id: "source_video_HSON_SoFz7s", name: "source-pack_video_HSON-SoFz7s_SKILL.md", resourcePath: "source-pack/videos/HSON-SoFz7s/SKILL.md" },
  { id: "source_video_CHHH8tNioSc", name: "source-pack_video_CHHH8tNioSc_SKILL.md", resourcePath: "source-pack/videos/CHHH8tNioSc/SKILL.md" },
  { id: "source_video_ktGkJfxNN9M", name: "source-pack_video_ktGkJfxNN9M_SKILL.md", resourcePath: "source-pack/videos/ktGkJfxNN9M/SKILL.md" },
  { id: "source_video_mu_8D93Dkik", name: "source-pack_video_mu_8D93Dkik_SKILL.md", resourcePath: "source-pack/videos/mu_8D93Dkik/SKILL.md" },
  { id: "source_video_sCukTWZEt7Q", name: "source-pack_video_sCukTWZEt7Q_SKILL.md", resourcePath: "source-pack/videos/sCukTWZEt7Q/SKILL.md" },
  { id: "source_video_FRukXPBqlNo", name: "source-pack_video_FRukXPBqlNo_SKILL.md", resourcePath: "source-pack/videos/FRukXPBqlNo/SKILL.md" },
] as const;

export const HIGGSFIELD_SOURCE_PACK_FILES: HiggsfieldReferenceFile[] = sourcePackEntries.map((file) => ({
  id: `sfile_skill_higgsfield_master_cinema_reference_${file.id}`,
  skillId: HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema,
  name: file.name,
  format: "md",
  mime: "text/markdown",
  resourcePath: file.resourcePath,
  sourceUrl: new URL(file.resourcePath, resourceRoot),
}));

export const HIGGSFIELD_REFERENCE_FILES: HiggsfieldReferenceFile[] = [
  ...uploadedReferenceFiles,
  ...HIGGSFIELD_SOURCE_PACK_FILES,
];

const compiledResourceRoot = new URL("../../../../resources/higgsfield/", import.meta.url);

export async function readHiggsfieldReferenceFile(file: HiggsfieldReferenceFile): Promise<string> {
  const registered = HIGGSFIELD_REFERENCE_FILES.find((candidate) => candidate.id === file.id);
  if (!registered || registered.name !== file.name) {
    throw new Error(`Unknown Higgsfield reference file: ${file.id}`);
  }

  // TypeScript's package build preserves the repository-root path under dist/, while source mode
  // resolves one level up. Try both locations so the bundled runtime can read packaged resources.
  const candidates = [registered.sourceUrl, new URL(registered.resourcePath, compiledResourceRoot)];
  let missingError: unknown;
  for (const candidate of candidates) {
    try {
      return await readFile(candidate, "utf8");
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
      missingError = error;
    }
  }
  throw new Error(`Higgsfield reference file is missing from the runtime bundle: ${registered.name}`, {
    cause: missingError,
  });
}
