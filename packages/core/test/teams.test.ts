import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, AgentTask, Message, RunResult } from "@opencrew/contracts";
import {
  ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS,
  ACCOUNTING_ROLE_DEFINITIONS,
  AI_FILM_PRODUCTION_SKILLS,
  AI_FILM_SKILL_IDS,
  CREATIVE_PRODUCTION_SKILLS,
  CREATIVE_PRODUCTION_SKILL_IDS,
  AgentRuntime,
  ALL_APPROVED_KNOWLEDGE_HOSTS,
  DATA_APPROVED_KNOWLEDGE_HOSTS,
  DATA_ROLE_DEFINITIONS,
  DESIGN_APPROVED_KNOWLEDGE_HOSTS,
  DESIGN_ROLE_DEFINITIONS,
  ENGINEERING_ROLE_DEFINITIONS,
  FREEBUFF_LEAN_CONTEXT_SKILL_ID,
  filterOnlineCatalog,
  HIGGSFIELD_REFERENCE_FILES,
  HIGGSFIELD_REFERENCE_SKILL_IDS,
  HIGGSFIELD_REFERENCE_SKILLS,
  HIGGSFIELD_SOURCE_PACK_FILES,
  ONLINE_SKILL_CATALOG,
  OPEN_SOURCE_PRODUCT_SKILLS,
  OPEN_SOURCE_SKILL_IDS,
  importSkillsFromUrl,
  parseQualityVerdict,
  SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS,
  SOCIAL_MARKETING_ROLE_DEFINITIONS,
  SOCIAL_VIDEO_HANDOFF_SKILL_ID,
  VIDEO_PRODUCTION_ROLE_DEFINITIONS,
  Store,
  TeamOrchestrator,
} from "../src/index.js";

test("parseQualityVerdict extracts PASS, NEEDS_FIX, SCORE, ISSUES, and FIXES", () => {
  const fail = parseQualityVerdict(
    [
      "VERDICT: NEEDS_FIX",
      "SCORE: 54/100",
      "ISSUES:",
      "- Missing regression test for edge case",
      "- SQL total does not tie out",
      "FIXES:",
      "- Add test case and rerun DuckDB check",
    ].join("\n"),
  );
  assert.equal(fail.verdict, "needs-fix");
  assert.equal(fail.score, 54);
  assert.equal(fail.issues.length, 2);
  assert.equal(fail.fixes.length, 1);

  const pass = parseQualityVerdict("VERDICT: PASS\nSCORE: 94\nISSUES: NONE\nFIXES: NONE\nAll checks passed cleanly.");
  assert.equal(pass.verdict, "pass");
  assert.equal(pass.score, 94);
  assert.equal(pass.issues.length, 0);

  const crashed = parseQualityVerdict("Error: binary missing", true);
  assert.equal(crashed.verdict, "needs-fix");
  assert.ok(crashed.score <= 35);
});

test("TeamOrchestrator provisions 6 prebuilt domain teams, all specialized role SKILL.md files, MCP presets, and team workspace context", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-seed-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    assert.ok(store.settings.pinnedNavItems.includes("teams"));
    assert.ok(!store.settings.pinnedNavItems.includes("composio"));

    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    const provisioned = await teams.ensurePrebuiltTeams();

    assert.equal(provisioned.length, 6);
    const suppliedRepositories = [
      "Nutlope/hallmark",
      "pbakaus/impeccable",
      "tt-a1i/archify",
      "ai-job-search-dev/ai-job-search",
      "wonderwhy-er/DesktopCommanderMCP",
      "iOfficeAI/OfficeCLI",
      "stablyai/orca",
      "TencentCloud/CubeSandbox",
      "cheaper-inference/OmniRoute",
      "bradautomates/claude-video",
      "heygen-com/hyperframes",
      "remotion-dev/remotion",
      "firecrawl/firecrawl",
      "teamchong/pxpipe",
      "baidu/Unlimited-OCR",
      "JuliusBrussee/caveman",
      "browser-use/browser-use",
      "Graphify-Labs/graphify",
      "block/buzz",
      "TencentCloud/TencentDB-Agent-Memory",
      "virgiliojr94/book-to-skill",
      "different-ai/openwork",
      "CodebuffAI/freebuff",
    ];
    for (const repo of suppliedRepositories) {
      const reference = ONLINE_SKILL_CATALOG.find((resource) => resource.sourceUrl.toLowerCase() === `https://github.com/${repo}`.toLowerCase());
      assert.equal(reference?.kind, "github-reference", `${repo} is catalogued as a reference, not an installable repository`);
    }
    assert.equal(new Set(ONLINE_SKILL_CATALOG.map((resource) => resource.id)).size, ONLINE_SKILL_CATALOG.length, "online catalog resource IDs are unique");
    assert.ok(filterOnlineCatalog("video", "media").length >= 5, "the Video & Media category filters relevant references and tools");
    for (const skill of AI_FILM_PRODUCTION_SKILLS) {
      const seeded = store.skill(skill.id);
      assert.ok(seeded, `${skill.id} is seeded`);
      assert.ok(seeded!.files?.some((file) => file.name === "SKILL.md" && existsSync(file.path)), `${skill.id} has an attached SKILL.md`);
    }
    for (const skill of CREATIVE_PRODUCTION_SKILLS) {
      const seeded = store.skill(skill.id);
      assert.ok(seeded, `${skill.id} is registered in Skill Factory`);
      assert.ok(seeded!.files?.some((file) => file.name === "SKILL.md" && existsSync(file.path)), `${skill.id} has a provisioned SKILL.md`);
    }
    for (const skill of OPEN_SOURCE_PRODUCT_SKILLS) {
      const seeded = store.skill(skill.id);
      assert.ok(seeded, `${skill.id} is registered in Skill Factory`);
      const file = seeded!.files?.find((attachment) => attachment.name === "SKILL.md");
      assert.ok(file && existsSync(file.path), `${skill.id} has a materialized, OpenCrew-authored SKILL.md`);
      assert.ok(readFileSync(file!.path, "utf8").includes(skill.instructions), `${skill.id} SKILL.md contains its instructions`);
    }
    for (const template of HIGGSFIELD_REFERENCE_SKILLS) {
      const seeded = store.skill(template.id);
      assert.ok(seeded, `${template.id} is seeded`);
      const attachments = HIGGSFIELD_REFERENCE_FILES.filter((file) => file.skillId === template.id);
      const expectedAttachmentCount = template.id === HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema
        ? 2 + HIGGSFIELD_SOURCE_PACK_FILES.length
        : 1;
      assert.equal(attachments.length, expectedAttachmentCount, `${template.id} has its bundled reference documents`);
      for (const attachment of attachments) {
        const savedFile = seeded!.files?.find((file) => file.id === attachment.id);
        assert.ok(savedFile && existsSync(savedFile.path), `${attachment.name} is materialized in the managed skill store`);
      }
    }
    const scriptProducer = store.agent("agent_ytp_script_production")!;
    for (const skillId of [CREATIVE_PRODUCTION_SKILL_IDS.videoEditing, CREATIVE_PRODUCTION_SKILL_IDS.motionGraphics, CREATIVE_PRODUCTION_SKILL_IDS.diagramInfographic]) {
      assert.ok(scriptProducer.skills.includes(skillId), `YouTube Script & Production receives ${skillId}`);
    }
    const packagingDesigner = store.agent("agent_gd_packaging")!;
    assert.ok(packagingDesigner.skills.includes(CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection));
    const sourceResearcher = store.agent("agent_ytp_research_agent")!;
    assert.ok(sourceResearcher.skills.includes("skill_ai_knowledge_to_skill"));
    assert.ok(store.skill(FREEBUFF_LEAN_CONTEXT_SKILL_ID), "the Freebuff-inspired skill is seeded in the managed catalog");
    for (const agent of store.agents) {
      assert.ok(agent.skills.includes(FREEBUFF_LEAN_CONTEXT_SKILL_ID), `${agent.name} receives the shared lean-context skill`);
    }
    const devrelGuide = store.agent("agent_se_devrel")!;
    assert.ok(devrelGuide.skills.includes("skill_ai_knowledge_to_skill"));
    assert.ok(devrelGuide.skills.includes("skill_ai_provider_efficiency"));
    assert.ok(devrelGuide.skills.includes("skill_github_repo_research"));
    assert.ok(devrelGuide.skills.includes("skill_public_api_discovery"));
    assert.ok(devrelGuide.skills.includes(FREEBUFF_LEAN_CONTEXT_SKILL_ID));
    assert.ok(devrelGuide.skills.includes(OPEN_SOURCE_SKILL_IDS.productResearch));
    assert.ok(devrelGuide.skills.includes(OPEN_SOURCE_SKILL_IDS.saasWorkflowArchitecture));
    const dataLead = store.agent("agent_da_lead")!;
    assert.ok(dataLead.skills.includes(OPEN_SOURCE_SKILL_IDS.workbookEngineering));
    assert.ok(dataLead.skills.includes(OPEN_SOURCE_SKILL_IDS.excelAgentAutomation));
    assert.ok(dataLead.skills.includes(OPEN_SOURCE_SKILL_IDS.spreadsheetProductDesign));
    assert.ok(store.agent("agent_acc_fpa")?.skills.includes(OPEN_SOURCE_SKILL_IDS.workbookEngineering));
    assert.ok(store.agent("agent_gd_product")?.skills.includes(OPEN_SOURCE_SKILL_IDS.spreadsheetProductDesign));
    assert.ok(store.agent("agent_smm_whatsapp")?.skills.includes(OPEN_SOURCE_SKILL_IDS.saasWorkflowArchitecture));
    assert.ok(store.agent("agent_da_applied")?.skills.includes("skill_public_api_discovery"));
    assert.ok(store.agent("agent_da_applied")?.skills.includes(FREEBUFF_LEAN_CONTEXT_SKILL_ID));
    for (const skillId of Object.values(HIGGSFIELD_REFERENCE_SKILL_IDS)) {
      assert.ok(scriptProducer.skills.includes(skillId), `YouTube Script & Production receives ${skillId}`);
    }
    assert.ok(sourceResearcher.skills.includes(HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema));
    const scriptWorkspace = runtime.workspaceFor(scriptProducer);
    for (const file of HIGGSFIELD_REFERENCE_FILES) {
      const folder = file.skillId === HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema
        ? "higgsfield-studio-cinema-source-notes"
        : file.skillId === HIGGSFIELD_REFERENCE_SKILL_IDS.promptWriting
          ? "higgsfield-prompt-writing-uploaded-reference"
          : "luxury-eyewear-commercial-asset-prompt-library";
      const workspaceCopy = join(scriptWorkspace, "skill-files", folder, file.name);
      assert.ok(existsSync(workspaceCopy), `${file.name} is copied into the Script & Production workspace`);
      assert.equal(
        readFileSync(workspaceCopy, "utf8"),
        readFileSync(file.sourceUrl, "utf8"),
        `${file.name} matches the bundled source byte-for-byte as UTF-8 text`,
      );
    }
    for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
      assert.ok(scriptProducer.skills.includes(skillId), `YouTube Script & Production receives ${skillId}`);
    }
    const ugcProducer = store.agent("agent_smm_ugc")!;
    for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
      assert.ok(ugcProducer.skills.includes(skillId), `Social UGC & Creator Lead receives ${skillId}`);
    }
    for (const skillId of Object.values(HIGGSFIELD_REFERENCE_SKILL_IDS)) {
      assert.ok(ugcProducer.skills.includes(skillId), `Social UGC & Creator Lead receives ${skillId}`);
    }
    const socialChannelLead = store.agent("agent_smm_strategist")!;
    for (const skillId of Object.values(HIGGSFIELD_REFERENCE_SKILL_IDS)) {
      assert.ok(socialChannelLead.skills.includes(skillId), `Social Channel Lead receives ${skillId}`);
    }
    assert.ok(socialChannelLead.skills.includes(AI_FILM_SKILL_IDS.projectAudit));
    assert.ok(socialChannelLead.skills.includes(AI_FILM_SKILL_IDS.shotDesign));
    assert.deepEqual(
      provisioned.map((t) => t.domain).sort(),
      ["accounting", "data-analysis", "graphic-design", "social-media-marketing", "software-engineering", "video-production"],
    );
    assert.deepEqual(
      provisioned.map((t) => t.category).sort(),
      ["Accounting & Finance", "Data Analysis", "Graphic Design & Brand", "Social Media Marketing & Managing", "Software Engineering", "YouTube Video Production"],
    );

    const seTeam = store.team("team_software_eng")!;
    assert.equal(seTeam.members.length, 14);
    const daTeam = store.team("team_data_analysis")!;
    assert.equal(daTeam.members.length, 8);
    const accTeam = store.team("team_accounting")!;
    assert.equal(accTeam.members.length, 13);
    const gdTeam = store.team("team_graphic_design")!;
    assert.equal(gdTeam.members.length, 11);
    const smmTeam = store.team("team_social_media_marketing")!;
    assert.equal(smmTeam.members.length, 9);
    assert.equal(smmTeam.name, "Social Media Marketing & Social Media Managing");
    const unassignedDataAgent = store.agent("agent_da_lead")!;
    const unassignedDataSkills = [...unassignedDataAgent.skills];
    const skillIdsBeforeReference = new Set(store.skills.map((skill) => skill.id));
    const passiveReferenceResult = await teams.installResource({
      teamId: daTeam.id,
      resourceId: "res_ref_ai_job_search",
      agentIds: [unassignedDataAgent.id],
    });
    assert.equal(passiveReferenceResult.installedSkills.length, 0, "a GitHub reference with no mapped skill does not import or install repository code");
    assert.deepEqual(store.agent(unassignedDataAgent.id)?.skills, unassignedDataSkills, "a passive reference does not assign any skill");
    assert.deepEqual(new Set(store.skills.map((skill) => skill.id)), skillIdsBeforeReference, "a passive reference does not add an imported skill");
    assert.ok(store.team(daTeam.id)?.resources.some((resource) => resource.id === "res_ref_ai_job_search"));

    const uxWriter = store.agent("agent_gd_uxwriter")!;
    assert.ok(!uxWriter.skills.includes(CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection));
    const nativeReferenceResult = await teams.installResource({
      teamId: gdTeam.id,
      resourceId: "res_ref_hallmark",
      agentIds: [uxWriter.id],
    });
    assert.equal(nativeReferenceResult.installedSkills[0]?.id, CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection);
    assert.ok(store.agent(uxWriter.id)?.skills.includes(CREATIVE_PRODUCTION_SKILL_IDS.graphicArtDirection), "a curated reference can explicitly equip its OpenCrew-authored skill");

    const ugcMember = smmTeam.members.find((member) => member.agentId === "agent_smm_ugc")!;
    for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
      assert.ok(ugcMember.focusSkillIds.includes(skillId), `UGC member focus skills include ${skillId}`);
    }
    for (const skillId of Object.values(HIGGSFIELD_REFERENCE_SKILL_IDS)) {
      assert.ok(ugcMember.focusSkillIds.includes(skillId), `UGC member focus skills include ${skillId}`);
    }
    const sharedVideoSkill = store.skill(SOCIAL_VIDEO_HANDOFF_SKILL_ID);
    assert.ok(sharedVideoSkill, "the shared video handoff skill is seeded in the app skill catalog");
    assert.match(sharedVideoSkill!.instructions, /customer_publish_approved === true/);
    assert.match(sharedVideoSkill!.instructions, /utmUrl/i);
    assert.match(sharedVideoSkill!.instructions, /Analytics & Attribution QA/i);
    assert.ok(smmTeam.members.every((member) => member.focusSkillIds.includes(SOCIAL_VIDEO_HANDOFF_SKILL_ID)));
    for (const def of SOCIAL_MARKETING_ROLE_DEFINITIONS) {
      const agent = store.agent(def.agentId)!;
      assert.ok(agent.skills.includes(SOCIAL_VIDEO_HANDOFF_SKILL_ID), `${def.agentName} receives the shared video handoff skill`);
      assert.match(agent.instructions, /INTEGRATED VIDEO SKILL/);
      assert.match(agent.instructions, /customer_publish_approved === true/);
      assert.match(store.skill(def.skillId)!.instructions, /Your role-specific video handoff/);
      assert.match(store.skill(def.skillId)!.instructions, /Role-specific deliverables:/);
    }
    const youtubeTeam = store.team("team_youtube_video_production")!;
    assert.equal(youtubeTeam.name, "YouTube Video Production Team");
    assert.equal(youtubeTeam.members.length, 6);
    const scriptProducerMember = youtubeTeam.members.find((member) => member.agentId === "agent_ytp_script_production")!;
    for (const skillId of Object.values(AI_FILM_SKILL_IDS)) {
      assert.ok(scriptProducerMember.focusSkillIds.includes(skillId), `YouTube member focus skills include ${skillId}`);
    }
    for (const skillId of Object.values(HIGGSFIELD_REFERENCE_SKILL_IDS)) {
      assert.ok(scriptProducerMember.focusSkillIds.includes(skillId), `YouTube member focus skills include ${skillId}`);
    }
    const researcherMember = youtubeTeam.members.find((member) => member.agentId === "agent_ytp_research_agent")!;
    assert.ok(researcherMember.focusSkillIds.includes(HIGGSFIELD_REFERENCE_SKILL_IDS.masterCinema));
    assert.deepEqual(youtubeTeam.members.map((member) => member.agentId), VIDEO_PRODUCTION_ROLE_DEFINITIONS.map((def) => def.agentId));
    assert.deepEqual(
      VIDEO_PRODUCTION_ROLE_DEFINITIONS.map((def) => store.agent(def.agentId)?.avatar),
      VIDEO_PRODUCTION_ROLE_DEFINITIONS.map((def) => def.avatar),
    );
    assert.ok(VIDEO_PRODUCTION_ROLE_DEFINITIONS.every((def) => def.avatar.startsWith("/avatars/") && def.avatar.endsWith(".png")));
    assert.ok(youtubeTeam.channelBrief);
    assert.equal(youtubeTeam.channelBrief?.niche, "");
    assert.equal(store.agents.length, 61);
    assert.deepEqual(
      VIDEO_PRODUCTION_ROLE_DEFINITIONS.filter((def) => store.agent(def.agentId)?.mcpServers.includes("mcp_browser")).map((def) => def.agentId),
      ["agent_ytp_research_agent"],
    );
    assert.ok(VIDEO_PRODUCTION_ROLE_DEFINITIONS.every((def) => store.agent(def.agentId)?.temperature === def.temperature));

    // Every built-in role has its own agent, SKILL.md on disk, and role workspace copy.
    for (const def of [...ENGINEERING_ROLE_DEFINITIONS, ...DATA_ROLE_DEFINITIONS, ...ACCOUNTING_ROLE_DEFINITIONS, ...DESIGN_ROLE_DEFINITIONS, ...SOCIAL_MARKETING_ROLE_DEFINITIONS]) {
      const ag = store.agent(def.agentId);
      assert.ok(ag, `Agent ${def.agentId} exists`);
      const sk = store.skill(def.skillId);
      assert.ok(sk, `Skill ${def.skillId} exists`);
      assert.equal(sk!.roleSlug, def.roleSlug);
      assert.ok(sk!.knowledgeSites && sk!.knowledgeSites.length >= 3, `${def.roleSlug} lists knowledge sites`);
      assert.ok(sk!.files?.some((f) => f.name === "SKILL.md" && existsSync(f.path)), `${def.roleSlug} SKILL.md exists on disk`);
      const roleCopy = join(runtime.workspaceFor(ag!), "skill-files", def.roleSlug, "SKILL.md");
      assert.ok(existsSync(roleCopy), `${def.roleSlug} workspace copy exists at skill-files/${def.roleSlug}/SKILL.md`);
    }

    for (const def of VIDEO_PRODUCTION_ROLE_DEFINITIONS) {
      const agent = store.agent(def.agentId);
      const skill = store.skill(def.skillId);
      assert.ok(agent, `Video production agent ${def.agentId} exists`);
      assert.ok(skill, `Video production skill ${def.skillId} exists`);
      assert.equal(skill!.roleSlug, def.roleSlug);
      assert.match(skill!.instructions, /human|approval|handoff/i);
      assert.ok(skill!.files?.some((file) => file.name === "SKILL.md" && existsSync(file.path)), `${def.roleSlug} SKILL.md exists`);
      const roleCopy = join(runtime.workspaceFor(agent!), "skill-files", def.roleSlug, "SKILL.md");
      assert.ok(existsSync(roleCopy), `${def.roleSlug} workspace copy exists`);
      if (def.agentId === "agent_ytp_research_agent") assert.ok(agent!.mcpServers.includes("mcp_browser"));
      else assert.ok(!agent!.mcpServers.includes("mcp_browser"), `${def.roleSlug} must not have browser/search access`);
    }
    const customInstructions = "Keep this WhatsApp role customization during a video-skill sync.";
    const whatsappAgent = store.agent("agent_smm_whatsapp")!;
    whatsappAgent.instructions = customInstructions;
    store.upsertAgent(whatsappAgent);
    const socialTeamBeforeSkillSync = store.team("team_social_media_marketing")!;
    const socialLeadBeforeSkillSync = socialTeamBeforeSkillSync.members.find((member) => member.agentId === "agent_smm_strategist")!;
    socialLeadBeforeSkillSync.focusSkillIds = socialLeadBeforeSkillSync.focusSkillIds.filter((skillId) => skillId !== AI_FILM_SKILL_IDS.projectAudit);
    store.upsertTeam(socialTeamBeforeSkillSync);
    await teams.ensurePrebuiltTeams();
    assert.equal(store.agent("agent_smm_whatsapp")?.instructions, customInstructions, "a member's skill sync does not reset unrelated custom instructions");
    assert.ok(
      store.team("team_social_media_marketing")!.members.find((member) => member.agentId === "agent_smm_strategist")!.focusSkillIds.includes(AI_FILM_SKILL_IDS.projectAudit),
      "the member's missing AI-film skill is merged",
    );

    const provisionedAgain = await teams.ensurePrebuiltTeams();
    assert.equal(provisionedAgain.length, 6);
    assert.equal(store.agents.length, 61, "re-sync is idempotent");

    const legacySnapshot = structuredClone(store.snapshotBase());
    const legacyVideoTeam = legacySnapshot.teams.find((team) => team.id === "team_youtube_video_production");
    assert.ok(legacyVideoTeam);
    legacyVideoTeam!.name = "YouTube Video Production";
    const legacyVideoConversation = legacySnapshot.conversations.find((conversation) => conversation.id === legacyVideoTeam!.conversationId);
    assert.ok(legacyVideoConversation);
    legacyVideoConversation!.title = "YouTube Video Production";
    const legacyVideoAvatars = ["💡", "🖼️", "🧭", "🔎", "✍️", "📈"] as const;
    VIDEO_PRODUCTION_ROLE_DEFINITIONS.forEach((def, index) => {
      const agent = legacySnapshot.agents.find((row) => row.id === def.agentId);
      assert.ok(agent);
      agent!.avatar = legacyVideoAvatars[index]!;
    });
    const repoResearchAndApiSkills = {
      agent_se_devrel: ["skill_github_repo_research", "skill_public_api_discovery", FREEBUFF_LEAN_CONTEXT_SKILL_ID],
      agent_da_applied: ["skill_public_api_discovery", FREEBUFF_LEAN_CONTEXT_SKILL_ID],
    };
    for (const [agentId, skillIds] of Object.entries(repoResearchAndApiSkills)) {
      const agent = legacySnapshot.agents.find((row) => row.id === agentId);
      assert.ok(agent);
      agent!.skills = agent!.skills.filter((skillId) => !skillIds.includes(skillId));
      for (const team of legacySnapshot.teams) {
        const member = team.members.find((row) => row.agentId === agentId);
        if (member) member.focusSkillIds = member.focusSkillIds.filter((skillId) => !skillIds.includes(skillId));
      }
    }
    const legacyDbPath = join(dir, "legacy-catalog-13.json");
    writeFileSync(
      legacyDbPath,
      JSON.stringify(
        {
          ...legacySnapshot,
          meta: {
            version: 1,
            createdAt: new Date().toISOString(),
            catalogRevision: 13,
            teamsProvisioned: true,
          },
        },
        null,
        2,
      ),
    );
    const migratedStore = new Store(legacyDbPath);
    await migratedStore.ready;
    assert.equal(migratedStore.teamsProvisioned, false, "catalog revision 14 triggers a built-in team refresh");
    migratedStore.updateSettings({ workspacesRoot: join(dir, "migrated-ws") });
    const migratedRuntime = new AgentRuntime(migratedStore);
    const migratedTeams = new TeamOrchestrator(migratedStore, migratedRuntime);
    await migratedTeams.ensurePrebuiltTeams({ refreshVideoDefaults: true });
    for (const [agentId, skillIds] of Object.entries(repoResearchAndApiSkills)) {
      assert.ok(skillIds.every((skillId) => migratedStore.agent(agentId)?.skills.includes(skillId)), `${agentId} receives catalog-revision-25 skills`);
      const member = migratedStore.teams.flatMap((team) => team.members).find((row) => row.agentId === agentId);
      assert.ok(member && skillIds.every((skillId) => member.focusSkillIds.includes(skillId)), `${agentId} focus skills include catalog-revision-25 skills`);
    }
    const migratedYoutubeTeam = migratedStore.team("team_youtube_video_production")!;
    assert.equal(migratedYoutubeTeam.name, "YouTube Video Production Team");
    assert.equal(migratedStore.conversation(migratedYoutubeTeam.conversationId)?.title, "YouTube Video Production Team");
    assert.deepEqual(
      VIDEO_PRODUCTION_ROLE_DEFINITIONS.map((def) => migratedStore.agent(def.agentId)?.avatar),
      VIDEO_PRODUCTION_ROLE_DEFINITIONS.map((def) => def.avatar),
    );
    assert.equal(migratedStore.teamsProvisioned, true);
    const customizedAvatarAgent = migratedStore.agent("agent_ytp_idea_strategist")!;
    customizedAvatarAgent.avatar = "/avatars/cipher.png";
    migratedStore.upsertAgent(customizedAvatarAgent);
    await migratedTeams.ensurePrebuiltTeams();
    assert.equal(migratedStore.agent(customizedAvatarAgent.id)?.avatar, "/avatars/cipher.png", "normal team sync preserves user-customized avatars");

    for (const smmHost of [
      "developers.google.com",
      "schema.org",
      "learningseo.io",
      "llmstxt.org",
      "modelcontextprotocol.io",
      "developers.facebook.com",
      "ads.tiktok.com",
      "ftc.gov",
      "arxiv.org",
      "n8n.io",
    ]) {
      assert.ok(SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS.has(smmHost), `Social/SEO host ${smmHost} in SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS`);
    }

    for (const gdHost of [
      "helpx.adobe.com",
      "blackmagicdesign.com",
      "www.blackmagicdesign.com",
      "canva.com",
      "capcut.com",
      "filmora.wondershare.com",
      "creativepro.com",
      "rive.app",
      "threejs.org",
      "remotion.dev",
      "tr.designtokens.org",
      "styledictionary.com",
      "lucide.dev",
      "gwg.org",
      "designops.lol",
    ]) {
      assert.ok(DESIGN_APPROVED_KNOWLEDGE_HOSTS.has(gdHost), `Design host ${gdHost} in DESIGN_APPROVED_KNOWLEDGE_HOSTS`);
    }

    for (const accHost of [
      "corporatefinanceinstitute.com",
      "wallstreetprep.com",
      "finops.org",
      "asc.fasb.org",
      "ifrs.org",
      "sec.gov",
      "irs.gov",
      "oecd.org",
      "home.treasury.gov",
      "pcaobus.org",
      "coso.org",
      "niri.org",
      "iofm.com",
      "accountingcoach.com",
      "stripe.com",
    ]) {
      assert.ok(ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS.has(accHost), `Accounting host ${accHost} in ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS`);
    }

    for (const dataHost of [
      "exceljet.net",
      "gorilla.bi",
      "exceloffthegrid.com",
      "goodly.co.in",
      "sqlbi.com",
      "duckdb.org",
      "pymc-marketing.io",
      "cvxpy.org",
      "nngroup.com",
      "amplitude.com",
    ]) {
      assert.ok(DATA_APPROVED_KNOWLEDGE_HOSTS.has(dataHost), `Data host ${dataHost} in DATA_APPROVED_KNOWLEDGE_HOSTS`);
    }

    // Approved hosts include W3Schools, Tpoint Tech, GeeksforGeeks, MDN, roadmap.sh, OWASP, PortSwigger, etc.
    for (const host of [
      "www.w3schools.com",
      "www.tpointtech.com",
      "www.geeksforgeeks.org",
      "developer.mozilla.org",
      "roadmap.sh",
      "cheatsheetseries.owasp.org",
      "portswigger.net",
      "kodekloud.com",
      "www.kaggle.com",
      "huggingface.co",
      "www.atlassian.com",
      "www.pmi.org",
      "github.com",
    ]) {
      assert.ok(ALL_APPROVED_KNOWLEDGE_HOSTS.has(host), `Host ${host} in ALL_APPROVED_KNOWLEDGE_HOSTS`);
    }

    // Every AI principle & domain skill has a live SKILL.md file attachment
    const ctxSkill = store.skill("skill_ai_context");
    assert.ok(ctxSkill?.files?.length, "skill_ai_context has SKILL.md file");
    assert.ok(existsSync(ctxSkill!.files![0]!.path), "SKILL.md exists on disk");

    // Prebuilt MCP servers registered (GitHub, GitLab, DuckDB, DBHub, Beancount, Figma, Blender, GA4, GSC, Meta Ads, WhatsApp, Firecrawl)
    for (const mcpId of [
      "mcp_github",
      "mcp_gitlab",
      "mcp_duckdb",
      "mcp_dbhub",
      "mcp_beancount",
      "mcp_figma_ctx",
      "mcp_blender",
      "mcp_google_analytics",
      "mcp_gsc",
      "mcp_meta_ads",
      "mcp_whatsapp",
      "mcp_firecrawl",
    ]) {
      assert.ok(store.mcpServer(mcpId), `MCP ${mcpId} registered`);
    }

    // Team workspaces include AI Engineering Principles, Role & Approved Knowledge Base Sites inside AGENTS.md & CLAUDE.md
    const archLead = store.agent("agent_se_arch_lead")!;
    const ws = runtime.workspaceFor(archLead);
    const agentsMd = readFileSync(join(ws, "AGENTS.md"), "utf8");
    const claudeMd = readFileSync(join(ws, "CLAUDE.md"), "utf8");
    assert.match(agentsMd, /Agent Teams & AI Engineering Principles/);
    assert.match(agentsMd, /Software Engineering Team/);
    assert.match(agentsMd, /Approved Knowledge Base Sites & Live Retrieval/);
    assert.match(claudeMd, /Integrated Connectors: github, gitlab, linear/);
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("TeamOrchestrator executes Context -> Orchestrate -> Create -> Trial & Error -> Validate -> Recheck -> Quality Gate recovery loop", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-loop-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });

    class MockTeamRuntime extends AgentRuntime {
      builderTrials = 0;
      validatorRounds = 0;

      override async executeTurn(
        agent: Agent,
        task: AgentTask,
        reply: Message,
        workspace: string,
      ): Promise<RunResult> {
        if (task.prompt.includes("[TEAM_PHASE: ORCHESTRATE")) {
          return {
            text: "Plan: Implement double-entry ledger adjustment and tie out trial balance.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: CREATE")) {
          this.builderTrials += 1;
          return {
            text: "Drafted initial journal entry v1 (missing credit adjustment).",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: TRIAL-ERROR")) {
          this.builderTrials += 1;
          assert.match(task.prompt, /Missing balancing accrual posting/);
          return {
            text: "Fixed journal entry v2 with balancing accrual posting and verified bean-check === 0.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: VALIDATE")) {
          this.validatorRounds += 1;
          if (this.validatorRounds === 1) {
            return {
              text: "VERDICT: NEEDS_FIX\nSCORE: 52\nISSUES:\n- Missing balancing accrual posting\nFIXES:\n- Add balancing accrual credit line and recheck.",
              exitCode: 0,
              stoppedEarly: false,
            };
          }
          return {
            text: "VERDICT: PASS\nSCORE: 96\nISSUES: NONE\nFIXES: NONE\nBalanced strictly to zero.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: QUALITY_GATE")) {
          return {
            text: "VERDICT: PASS\nSCORE: 98\nISSUES: NONE\nFIXES: NONE\nCFO close gate approved.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        return { text: `Ack from ${agent.name} in ${workspace}`, exitCode: 0, stoppedEarly: false };
      }
    }

    const runtime = new MockTeamRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    const run = teams.startRun("team_accounting", "Close Q4 revenue accrual ledger", { maxRounds: 4 });
    // Wait for async loop completion
    for (let i = 0; i < 60; i += 1) {
      const latest = store.teamRun(run.id);
      if (latest && latest.status !== "running") break;
      await new Promise((r) => setTimeout(r, 30));
    }

    const finished = store.teamRun(run.id)!;
    assert.equal(finished.status, "passed");
    assert.equal(finished.currentRound, 2);
    assert.ok((finished.qualityScore ?? 0) >= 95);
    assert.equal(finished.lessonsLearned.length, 1);
    assert.ok(finished.entries.some((e) => e.phase === "orchestrate"));
    assert.ok(finished.entries.some((e) => e.phase === "create"));
    assert.ok(finished.entries.some((e) => e.phase === "trial-error"));
    assert.ok(finished.entries.some((e) => e.phase === "validate"));
    assert.ok(finished.entries.some((e) => e.phase === "quality-gate"));

    // Verify shared CONTEXT.md was written inside teammate workspace
    const leadWs = runtime.workspaceFor(store.agent("agent_acc_controller")!);
    assert.ok(existsSync(join(leadWs, ".team-runs", run.id, "CONTEXT.md")));

    // Verify no-progress circuit breaker halts early instead of spinning forever
    class StuckRuntime extends AgentRuntime {
      override async executeTurn(agent: Agent, task: AgentTask): Promise<RunResult> {
        if (task.prompt.includes("[TEAM_PHASE: VALIDATE")) {
          return {
            text: "VERDICT: NEEDS_FIX\nSCORE: 45\nISSUES:\n- Identical unresolved defect\nFIXES:\n- Fix defect",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        return { text: `${agent.name} attempt`, exitCode: 0, stoppedEarly: false };
      }
    }
    const stuckRt = new StuckRuntime(store);
    const stuckTeams = new TeamOrchestrator(store, stuckRt);
    const stuckRun = stuckTeams.startRun("team_software_eng", "Attempt impossible fix", { maxRounds: 5 });
    for (let i = 0; i < 60; i += 1) {
      const latest = store.teamRun(stuckRun.id);
      if (latest && latest.status !== "running") break;
      await new Promise((r) => setTimeout(r, 30));
    }
    const halted = store.teamRun(stuckRun.id)!;
    assert.equal(halted.status, "needs-attention");
    assert.equal(halted.currentRound, 2, "Halted on Round 2 due to no-progress circuit breaker instead of burning all 5 rounds");

    // Custom team + add/remove existing agent + installResource
    const customAgent = await runtime.createAgent({ name: "Custom Scout", role: "Data Scout" });
    const customTeam = await teams.createTeam({
      name: "Growth Pod",
      domain: "custom",
      agentIds: [customAgent.id],
    });
    assert.equal(customTeam.members.length, 1);
    await teams.installResource({ teamId: customTeam.id, resourceId: "res_mcp_duckdb" });
    assert.equal(store.mcpServer("mcp_duckdb")?.enabled, true);
    assert.ok(store.agent(customAgent.id)?.mcpServers.includes("mcp_duckdb"));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("filterOnlineCatalog, live GitHub SKILL.md importer & on-demand role knowledge fetcher work end to end", async () => {
  const acctItems = filterOnlineCatalog("beancount", "accounting");
  assert.ok(acctItems.some((i) => i.sourceUrl.includes("beancount-io")));

  const dir = mkdtempSync(join(tmpdir(), "opencrew-online-skill-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const imported = await importSkillsFromUrl({
      url: "https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md",
      category: "engineering",
    });
    assert.equal(imported.skills.length, 1);
    const skill = imported.skills[0]!;
    assert.match(skill.name.toLowerCase(), /test-driven-development/);
    assert.ok(skill.files?.[0]?.path && existsSync(skill.files[0].path));
    assert.equal(skill.files?.[0]?.sourceUrl, "https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md");
    assert.ok(skill.files?.[0]?.retrievedAt, "online imports retain their retrieval timestamp");
    assert.ok(skill.tags?.includes("online-import"));

    // Live role knowledge retrieval from approved GitHub raw cheat sheet + workspace sync
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    const fetched = await teams.fetchRoleKnowledge({
      skillId: "skill_se_role_security",
      url: "https://github.com/OWASP/CheatSheetSeries/blob/master/cheatsheets/Authentication_Cheat_Sheet.md",
      teamId: "team_software_eng",
    });
    assert.match(fetched.title, /Authentication_Cheat_Sheet\.md/);
    assert.ok(existsSync(fetched.attachment.path), "Fetched knowledge Markdown written to disk");
    const sentinelWs = runtime.workspaceFor(store.agent("agent_se_sentinel")!);
    assert.ok(
      existsSync(join(sentinelWs, "skill-files", "security-engineer", fetched.attachment.name)),
      "Fetched knowledge mirrored to security-engineer agent workspace",
    );

    // Non-approved hosts are rejected safely
    await assert.rejects(
      teams.fetchRoleKnowledge({
        skillId: "skill_se_role_security",
        url: "https://untrusted-example.invalid/evil",
      }),
      /not in the approved/,
    );
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("upgrading a legacy 4-member Software Engineering team idempotently merges all 14 specialized role agents and categories", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-upgrade-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);

    // Seed a legacy 4-member Software Engineering team + custom team
    const legacyArch = await runtime.createAgent({ id: "agent_se_arch_lead", name: "Arch Lead", role: "Engineering Orchestrator" });
    const legacyConv = store.upsertConversation({
      id: "conv_team_software_eng",
      kind: "channel",
      title: "Software Engineering Team",
      agentIds: [legacyArch.id],
      memberIds: ["me"],
      pinned: true,
      archived: false,
      unread: 0,
      createdAt: new Date().toISOString(),
      sortIndex: 0,
    });
    store.upsertTeam({
      id: "team_software_eng",
      name: "Software Engineering Team",
      slug: "software-engineering",
      domain: "software-engineering",
      description: "Legacy 4-agent team",
      icon: "💻",
      color: "#38bdf8",
      builtin: true,
      conversationId: legacyConv.id,
      members: [
        {
          agentId: legacyArch.id,
          teamRole: "orchestrator",
          responsibility: "Legacy orchestration",
          connectors: ["github"],
          focusSkillIds: ["skill_ai_context"],
        },
      ],
      principles: {
        contextStrategy: "Custom preserved strategy",
        loopMode: "create-trial-validate-recheck",
        harnessRules: ["Custom rule"],
        orchestratorPolicy: "Custom policy",
        maxRounds: 4,
        qualityThreshold: 90,
      },
      resources: [],
      qualityChecklist: ["Custom check"],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await teams.ensurePrebuiltTeams();
    const upgraded = store.team("team_software_eng")!;
    assert.equal(upgraded.category, "Software Engineering");
    assert.equal(upgraded.members.length, 14, "All 14 role agents merged into existing team");
    assert.equal(upgraded.principles.maxRounds, 4, "Existing team principle customization preserved");
    assert.ok(store.conversation("conv_team_software_eng")!.agentIds.length >= 14);
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Team agents are strictly scoped (teamOnly), open 1-on-1 member chats cleanly, and run interconnected problem huddles", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-interconnect-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "opencrew.json"));
    await store.load();
    const runtime = new AgentRuntime(store);
    const recordedPrompts: { agentId: string; prompt: string }[] = [];

    // Spy runtime capturing prompts passed to each teammate during interconnected problem huddle
    const spyRuntime = {
      createAgent: (input: Parameters<AgentRuntime["createAgent"]>[0]) => runtime.createAgent(input),
      ensureWorkspace: (agent: Agent) => runtime.ensureWorkspace(agent),
      async enqueueTaskAndWait(input: { agentId: string; conversationId: string; title: string; prompt: string }) {
        recordedPrompts.push({ agentId: input.agentId, prompt: input.prompt });
        const ag = store.agent(input.agentId)!;
        const replyText = input.prompt.includes("[TEAM_PHASE: PROBLEM_HUDDLE_CONSENSUS")
          ? "Agreed Root Cause: Auth token expiry skew between @Core API and @Pixel UI. Fix: refresh JWT gracefully."
          : `@${ag.name} checked domain diagnostics and coordinated with teammates on auth timeout.`;
        const msg: Message = {
          id: `msg_${recordedPrompts.length}`,
          conversationId: input.conversationId,
          role: "agent",
          authorId: ag.id,
          authorName: ag.name,
          text: replyText,
          steps: [],
          attachments: [],
          queued: false,
          createdAt: new Date().toISOString(),
          reactions: {},
        };
        store.upsertMessage(msg);
        return {
          task: {
            id: `t_${recordedPrompts.length}`,
            agentId: ag.id,
            conversationId: input.conversationId,
            title: input.title,
            prompt: input.prompt,
            status: "done",
            steps: [],
            attachments: [],
            createdAt: new Date().toISOString(),
          } satisfies AgentTask,
          message: msg,
          replyText,
        };
      },
    } as unknown as AgentRuntime;

    const standalone = await runtime.createAgent({ name: "Standalone Hero", role: "Generalist" });
    assert.equal(standalone.teamOnly, false);

    const teams = new TeamOrchestrator(store, spyRuntime);
    await teams.ensurePrebuiltTeams();

    // 1. Strict separation: ALL 55 prebuilt team agents are teamOnly: true & never get leaked standalone DMs
    const prebuiltTeamAgents = store.agents.filter((a) => /^agent_(se|da|acc|gd|smm)_/.test(a.id));
    assert.equal(prebuiltTeamAgents.length, 55);
    assert.ok(prebuiltTeamAgents.every((a) => a.teamOnly === true));
    assert.equal(
      store.conversations.filter((c) => c.kind === "dm" && prebuiltTeamAgents.some((a) => a.id === c.agentIds[0])).length,
      0,
      "Team agents must not clutter standalone DMs by default",
    );

    // 2. Peer interconnection written into workspace AGENTS.md
    const coreApi = store.agent("agent_se_backend")!;
    const coreInstructionsPath = join(coreApi.workspacePath, coreApi.instructionFile);
    const coreMd = readFileSync(coreInstructionsPath, "utf8");
    assert.ok(coreMd.includes("Interconnected Peers & Problem-Solving Huddle Protocol"));
    assert.ok(coreMd.includes("@Pixel UI") && coreMd.includes("@Arch Lead"));

    // 3. Individual 1-on-1 member chat inside Teams creates a teamId-scoped DM
    const memberChat = await teams.openMemberChat("team_software_eng", "agent_se_frontend");
    assert.equal(memberChat.conversation.kind, "dm");
    assert.equal(memberChat.conversation.teamId, "team_software_eng");
    assert.deepEqual(memberChat.conversation.agentIds, ["agent_se_frontend"]);

    // 4. Interconnected Problem Huddle: sequential context sharing + orchestrator consensus + memory
    const daTeam = store.team("team_data_analysis")!;
    assert.equal(daTeam.members.length, 8);
    // Verify all 8 Data Role SKILL.md specs + Complete 10-Tab Excel Ribbon Mastery skill are synced
    const excelSkill = store.skill("skill_da_excel_ribbon_mastery");
    assert.ok(excelSkill && excelSkill.instructions.includes("Acrobat Tab") && excelSkill.instructions.includes("Power Query"));
    for (const slug of [
      "data-analyst-bi",
      "product-data-scientist",
      "growth-data-scientist",
      "decision-scientist",
      "applied-scientist",
      "experimentation-scientist",
      "operations-research-scientist",
      "quant-ux-researcher",
    ]) {
      const sk = store.skills.find((s) => s.roleSlug === slug);
      assert.ok(sk, `Expected Data role SKILL.md for ${slug}`);
      assert.ok(sk.files?.some((f) => f.name === "SKILL.md"), `Expected synced SKILL.md attachment for ${slug}`);
    }
    const huddle = await teams.discussProblem({
      teamId: daTeam.id,
      problem: "DuckDB revenue query drops null customer rows after left join",
      mode: "all",
    });
    assert.equal(huddle.contributions.length, 8, "All 8 DA teammates joined the problem discussion");
    assert.ok(huddle.consensus.includes("Agreed Root Cause"));
    // Second and later participants saw prior teammates' findings!
    const daPrompts = recordedPrompts.filter((p) => p.agentId.startsWith("agent_da_"));
    assert.equal(daPrompts.length, 8);
    assert.ok(daPrompts[1]!.prompt.includes("What Your Teammates Already Said in This Huddle"));
    assert.ok(daPrompts[daPrompts.length - 1]!.prompt.includes("TEAM_PHASE: PROBLEM_HUDDLE_CONSENSUS"));
    assert.ok(
      store.memories.some((m) => m.agentId === daPrompts[daPrompts.length - 1]!.agentId && m.topic.includes("Team Huddle Consensus")),
      "Consensus saved into team persistent memory",
    );
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

