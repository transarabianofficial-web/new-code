import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BUILTIN_SKILLS } from "../src/catalog";
import { AI_FILM_PRODUCTION_SKILLS, AI_FILM_SKILL_IDS } from "../src/ai-film-production-skills";
import { SOCIAL_MARKETING_ROLE_DEFINITIONS } from "../src/social-marketing-roles";
import { SOCIAL_VIDEO_HANDOFF_SKILL } from "../src/social-video-handoff";
import { PREBUILT_TEAM_BLUEPRINTS } from "../src/team-catalog";
import { Store } from "../src/store";
import { VIDEO_PRODUCTION_ROLE_DEFINITIONS } from "../src/video-production-roles";

const LEGACY_HIGGSFIELD_INSTRUCTIONS = `You have Higgsfield AI MCP (https://mcp.higgsfield.ai/mcp) and Composio Social Media apps (YouTube, YouTube Studio, TikTok, TikTok Studio, Instagram, Reels, X Twitter, LinkedIn, Threads, Bluesky, Facebook, Pinterest, Reddit, Snapchat, Twitch, Discord) attached via MCP.

Workflow:
1. GENERATE MEDIA: Use Higgsfield MCP tools (higgsfield_generate_image, higgsfield_generate_video, higgsfield_cinema_studio, higgsfield_soul_character, higgsfield_remove_background) or CLI (@higgsfield/cli) to create tailored 16:9 widescreen, 9:16 Reels/Shorts/TikTok vertical clips, thumbnails, and product assets.
2. POLL & VERIFY: Poll job status via higgsfield_get_job and download/inspect outputs in the workspace.
3. DISTRIBUTE ACROSS SOCIALS: Use Composio Hosted MCP (COMPOSIO_SEARCH_TOOLS + COMPOSIO_MULTI_EXECUTE_TOOL) to schedule, upload, caption, and analyze posts on YouTube, YouTube Shorts, TikTok, Instagram Reels, Facebook, X Twitter, LinkedIn, Threads, Pinterest, Reddit, and Twitch.`;

test("AI-film skills cover source research, formats, story, cinematography, continuity, generation, and audio", () => {
  const ids = Object.values(AI_FILM_SKILL_IDS);
  assert.equal(ids.length, 9);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(AI_FILM_PRODUCTION_SKILLS.length, ids.length);
  assert.deepEqual(new Set(AI_FILM_PRODUCTION_SKILLS.map((skill) => skill.id)), new Set(ids));

  for (const skill of AI_FILM_PRODUCTION_SKILLS) {
    assert.equal(skill.builtin, true);
    assert.deepEqual(skill.targets, ["agents", "claude", "gemini"]);
    assert.ok(skill.description.trim());
    assert.ok(skill.instructions.length > 800, `${skill.id} should contain operational guidance`);
    assert.ok(skill.tags?.includes("ai-film-production"));
    assert.doesNotMatch(skill.instructions, /\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,})\b/);
  }

  const byId = (id: string) => AI_FILM_PRODUCTION_SKILLS.find((skill) => skill.id === id)?.instructions ?? "";
  assert.match(byId(AI_FILM_SKILL_IDS.projectAudit), /A project URL alone does not provide access/);
  assert.match(byId(AI_FILM_SKILL_IDS.projectAudit), /Distinguish facts explicitly recorded/);
  assert.match(byId(AI_FILM_SKILL_IDS.referenceResearch), /playlist title and item order only when verified/);
  assert.match(byId(AI_FILM_SKILL_IDS.referenceResearch), /source URL plus transcript timestamp/);
  assert.match(byId(AI_FILM_SKILL_IDS.referenceResearch), /Never call the research complete/);
  assert.match(byId(AI_FILM_SKILL_IDS.sourceSkillPack), /separate SKILL.md for each evidence-bounded segment/);
  assert.match(byId(AI_FILM_SKILL_IDS.sourceSkillPack), /Never create a source-specific knowledge file/);
  assert.match(byId(AI_FILM_SKILL_IDS.sourceSkillPack), /timestamps\/assets correspond to the source/);
  assert.match(byId(AI_FILM_SKILL_IDS.filmFormats), /vertical microdrama/);
  assert.match(byId(AI_FILM_SKILL_IDS.filmFormats), /documentary or essay/);
  assert.match(byId(AI_FILM_SKILL_IDS.filmFormats), /music video/);
  assert.match(byId(AI_FILM_SKILL_IDS.filmFormats), /aspect ratio/);
  assert.match(byId(AI_FILM_SKILL_IDS.storyDevelopment), /logline/);
  assert.match(byId(AI_FILM_SKILL_IDS.storyDevelopment), /scene cards/);
  assert.match(byId(AI_FILM_SKILL_IDS.shotDesign), /camera angle/);
  assert.match(byId(AI_FILM_SKILL_IDS.shotDesign), /camera movement/);
  assert.match(byId(AI_FILM_SKILL_IDS.characterAssetBible), /character/);
  assert.match(byId(AI_FILM_SKILL_IDS.characterAssetBible), /continuity/);
  assert.match(byId(AI_FILM_SKILL_IDS.generationPipeline), /Check the current workspace/);
  assert.match(byId(AI_FILM_SKILL_IDS.generationPipeline), /If no generator is available/);
  assert.match(byId(AI_FILM_SKILL_IDS.audioDesign), /voice/);
  assert.match(byId(AI_FILM_SKILL_IDS.audioDesign), /music/);
  assert.match(byId(AI_FILM_SKILL_IDS.audioDesign), /sound effects/);
  assert.match(byId(AI_FILM_SKILL_IDS.audioDesign), /consent/);
  const higgsfieldSkill = BUILTIN_SKILLS.find((skill) => skill.id === "skill_higgsfield_social");
  assert.match(higgsfieldSkill?.instructions ?? "", /CHECK CAPABILITY FIRST/);
  assert.match(higgsfieldSkill?.instructions ?? "", /camera\/lens\/movement/);
  assert.doesNotMatch(higgsfieldSkill?.instructions ?? "", /attached via MCP/);
});

test("AI-film skills are assigned across YouTube and social video roles without bypassing handoff gates", () => {
  const youtube = PREBUILT_TEAM_BLUEPRINTS.find((team) => team.id === "team_youtube_video_production");
  const social = PREBUILT_TEAM_BLUEPRINTS.find((team) => team.id === "team_social_media_marketing");
  assert.ok(youtube);
  assert.ok(social);

  const youtubeSkillIds = new Set(youtube!.members.flatMap((member) => member.skills));
  for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
    assert.ok(youtubeSkillIds.has(skillId), `YouTube team includes ${skillId}`);
  }
  const scriptProducer = youtube!.members.find((member) => member.agentId === "agent_ytp_script_production");
  assert.ok(scriptProducer);
  for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
    assert.ok(scriptProducer!.skills.includes(skillId), `Script & Production receives ${skillId}`);
  }
  assert.ok(VIDEO_PRODUCTION_ROLE_DEFINITIONS.every((role) => role.extraSkillIds));
  const filmResearcher = youtube!.members.find((member) => member.agentId === "agent_ytp_research_agent");
  assert.ok(filmResearcher?.skills.includes(AI_FILM_SKILL_IDS.referenceResearch));
  assert.ok(filmResearcher?.skills.includes(AI_FILM_SKILL_IDS.sourceSkillPack));

  const socialSkillIds = new Set(social!.members.flatMap((member) => member.skills));
  for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
    assert.ok(socialSkillIds.has(skillId), `Social video team includes ${skillId}`);
  }
  const ugcLead = social!.members.find((member) => member.agentId === "agent_smm_ugc");
  assert.ok(ugcLead);
  for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
    assert.ok(ugcLead!.skills.includes(skillId), `UGC & Creator Lead receives ${skillId}`);
  }
  const socialLead = SOCIAL_MARKETING_ROLE_DEFINITIONS.find((role) => role.agentId === "agent_smm_strategist");
  assert.ok(socialLead?.extraSkillIds.includes(AI_FILM_SKILL_IDS.shotDesign));
  assert.ok(socialLead?.extraSkillIds.includes(AI_FILM_SKILL_IDS.referenceResearch));
  assert.ok(socialLead?.extraSkillIds.includes(AI_FILM_SKILL_IDS.filmFormats));
  assert.ok(socialLead?.extraSkillIds.includes(AI_FILM_SKILL_IDS.sourceSkillPack));

  assert.ok(social!.members.every((member) => member.skills.includes("skill_smm_video_marketing_handoff")));
  assert.match(SOCIAL_VIDEO_HANDOFF_SKILL.instructions, /customer_publish_approved === true/);
  assert.match(SOCIAL_VIDEO_HANDOFF_SKILL.instructions, /rights|approved asset/i);
  assert.match(ugcLead!.instructions, /explicit consent/i);
  assert.match(ugcLead!.instructions, /human approval/i);
});

test("catalog upgrade adds film skills and updates only the stock Higgsfield integration prompt", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "opencrew-ai-film-skills-"));
  const file = join(directory, "opencrew.json");
  t.after(async () => {
    await new Promise((resolve) => setTimeout(resolve, 220));
    await rm(directory, { recursive: true, force: true });
  });

  const initial = new Store(file);
  await initial.ready;
  await initial.persist();
  await new Promise((resolve) => setTimeout(resolve, 180));
  const saved = JSON.parse(await readFile(file, "utf8")) as {
    meta: { catalogRevision: number; teamsProvisioned?: boolean };
    skills: { id: string; description: string; instructions: string; builtin: boolean }[];
  };

  saved.meta.catalogRevision = 18;
  saved.meta.teamsProvisioned = true;
  const filmIds = new Set(Object.values(AI_FILM_SKILL_IDS));
  saved.skills = saved.skills.filter((skill) => !filmIds.has(skill.id));
  const defaultHiggsfield = saved.skills.find((skill) => skill.id === "skill_higgsfield_social");
  assert.ok(defaultHiggsfield);
  defaultHiggsfield!.description = "Generate AI videos and publish to social apps.";
  defaultHiggsfield!.instructions = LEGACY_HIGGSFIELD_INSTRUCTIONS;
  await writeFile(file, JSON.stringify(saved), "utf8");

  const upgraded = new Store(file);
  await upgraded.ready;
  for (const skillId of filmIds) assert.ok(upgraded.skill(skillId), `${skillId} is seeded`);
  const currentHiggsfield = BUILTIN_SKILLS.find((skill) => skill.id === "skill_higgsfield_social");
  assert.equal(upgraded.skill("skill_higgsfield_social")?.instructions, currentHiggsfield?.instructions);
  assert.match(upgraded.skill("skill_higgsfield_social")?.instructions ?? "", /CHECK CAPABILITY FIRST/);
  assert.equal(upgraded.teamsProvisioned, false, "the prebuilt-team merge will add new member skill assignments");

  const customFile = join(directory, "custom.json");
  const customSnapshot = structuredClone(saved);
  customSnapshot.skills.find((skill) => skill.id === "skill_higgsfield_social")!.instructions = "User-customized Higgsfield policy stays untouched.";
  await writeFile(customFile, JSON.stringify(customSnapshot), "utf8");
  const customUpgrade = new Store(customFile);
  await customUpgrade.ready;
  assert.equal(customUpgrade.skill("skill_higgsfield_social")?.instructions, "User-customized Higgsfield policy stays untouched.");
  await customUpgrade.persist();

  await upgraded.persist();
  await new Promise((resolve) => setTimeout(resolve, 180));
  const upgradedSnapshot = JSON.parse(await readFile(file, "utf8")) as { meta: { catalogRevision: number } };
  assert.equal(upgradedSnapshot.meta.catalogRevision, 26);
});
