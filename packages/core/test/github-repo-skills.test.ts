import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_SKILLS,
  filterOnlineCatalog,
  FREEBUFF_LEAN_CONTEXT_SKILL_ID,
  GITHUB_REPO_RESEARCH_SKILL_ID,
  GITHUB_REPO_SKILLS,
  GITHUB_REPOSITORY_KNOWLEDGE_SITES,
  GITHUB_REPOSITORY_RESOURCES,
  ONLINE_SKILL_CATALOG,
  OPEN_SOURCE_PRODUCT_SKILLS,
  OPEN_SOURCE_REPOSITORY_SITES,
  OPEN_SOURCE_SKILL_IDS,
  EXCEL_DISCOVERY_SITES,
  PREBUILT_TEAM_BLUEPRINTS,
  REST_COUNTRIES_API_DOCS_SITE,
  WORLD_BANK_API_DOCS_SITE,
  OPEN_METEO_API_DOCS_SITE,
  OPEN_METEO_DATA_LICENSE_SITE,
  OPEN_METEO_KNOWLEDGE_SITE,
  OPEN_METEO_PRICING_SITE,
  PUBLIC_API_DISCOVERY_SKILL_ID,
  PUBLIC_API_RESOURCES,
  TEAM_PRINCIPLE_SKILLS,
} from "../src/index.js";

const USER_REPOSITORIES = [
  "different-ai/openwork",
  "ayghri/i-have-adhd",
  "public-apis/public-apis",
  "tt-a1i/archify",
  "THU-MAIC/OpenMAIC",
  "JetBrains/go-modern-guidelines",
  "Twigpine/openclaude",
  "K-Dense-AI/scientific-agent-skills",
  "jingyaogong/minimind",
  "every-app/open-seo",
  "google-research/timesfm",
  "microsoft/markitdown",
  "akitaonrails/ai-memory",
  "Kayforkind/reimagine-it",
  "radiant/radiant",
  "debpalash/VoiceStudio",
  "odysseus-dev/odysseus",
  "tashfeenahmed/freellmapi",
  "ItzCrazyKns/Vane",
  "invoke-ai/InvokeAI",
  "ACE-Music/ACE-Step-1.5",
  "mutonby/openshorts",
  "dyad-sh/dyad",
];

const REQUESTED_ADDITIONAL_REPOSITORIES = ["CodebuffAI/freebuff"];

const REQUESTED_PRODUCT_AND_EXCEL_REPOSITORIES = [
  "AppFlowy-IO/AppFlowy",
  "immich-app/immich",
  "documenso/documenso",
  "excalidraw/excalidraw",
  "penpot/penpot",
  "calcom/cal.diy",
  "knadh/listmonk",
  "dubinc/dub.link",
  "rustdesk/rustdesk",
  "altic-dev/FluidVoice",
  "chatwoot/chatwoot",
  "mautic/mautic",
  "frappe/crm",
  "baptisteArno/typebot.io",
  "invoiceninja/invoiceninja",
  "every-app/open-seo",
  "PostHog/posthog",
  "elie222/inbox-zero",
  "elie222/rakazo",
  "elie222/botdirectory.ai",
  "elie222/learn-from-open-source",
  "public-apis/public-apis",
  "awelist/awesome-excel",
  "mikeprivette/exceltricks",
  "EvanLi/Github-Ranking",
  "haris-musa/excel-mcp-server",
  "sbroenne/mcp-server-excel",
  "skillsaas/microsoft-excel",
  "OfficeDev/office-scripts-docs",
  "sumurthy/officescripts-projects",
  "xlwings/xlwings",
  "pandas-dev/pandas",
  "nocodb/nocodb",
  "SheetJS/sheetjs",
  "dream-num/univer",
  "teableio/teable",
  "handsontable/handsontable",
  "qax-os/excelize",
  "genspark-ai/genoffice",
  "PHPOffice/PhpSpreadsheet",
  "gristlabs/grist-core",
  "brandonhimpfen/awesome-excel",
];

function repoFromUrl(rawUrl: string): string | undefined {
  const url = new URL(rawUrl);
  if (url.hostname.toLowerCase() !== "github.com") return undefined;
  const parts = url.pathname.split("/").filter(Boolean);
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}`.toLowerCase() : undefined;
}

test("the catalog covers the original 23 repositories plus the explicitly requested Freebuff source", () => {
  const catalogRepos = new Set(
    ONLINE_SKILL_CATALOG.map((resource) => repoFromUrl(resource.sourceUrl)).filter((repo): repo is string => Boolean(repo)),
  );
  const expectedRepositories = [...USER_REPOSITORIES, ...REQUESTED_ADDITIONAL_REPOSITORIES];
  for (const repo of expectedRepositories) {
    assert.ok(catalogRepos.has(repo.toLowerCase()), `${repo} has a curated catalog resource`);
    assert.ok(
      GITHUB_REPOSITORY_KNOWLEDGE_SITES.some((site) => repoFromUrl(site.url) === repo.toLowerCase()),
      `${repo} has an approved knowledge source`,
    );
  }
  assert.ok(GITHUB_REPOSITORY_KNOWLEDGE_SITES.length >= expectedRepositories.length);
  assert.equal(new Set(GITHUB_REPOSITORY_KNOWLEDGE_SITES.map((site) => site.id)).size, GITHUB_REPOSITORY_KNOWLEDGE_SITES.length);
  assert.equal(new Set(ONLINE_SKILL_CATALOG.map((resource) => resource.id)).size, ONLINE_SKILL_CATALOG.length);
  assert.ok(!catalogRepos.has("upscayl/upscayl"), "no unrequested repository was added");

  const freebuff = ONLINE_SKILL_CATALOG.find((resource) => repoFromUrl(resource.sourceUrl) === "codebuffai/freebuff");
  assert.equal(freebuff?.license, "Apache-2.0");
  assert.equal(freebuff?.skillId, FREEBUFF_LEAN_CONTEXT_SKILL_ID);
  assert.match(freebuff?.description ?? "", /no upstream runtime/);

  const openMeteo = ONLINE_SKILL_CATALOG.find((resource) => resource.id === "res_ref_open_meteo");
  assert.equal(repoFromUrl(openMeteo!.sourceUrl), "open-meteo/open-meteo");
  assert.equal(openMeteo?.skillId, PUBLIC_API_DISCOVERY_SKILL_ID);

  const chatwoot = ONLINE_SKILL_CATALOG.find((resource) => resource.id === "res_repo_chatwoot");
  assert.match(chatwoot?.license ?? "", /MIT core; enterprise\//);
  assert.match(chatwoot?.description ?? "", /root LICENSE applies MIT only outside enterprise\//);
});

test("OpenCrew-authored source skills cover the complete 42-repository request and reach relevant agents", () => {
  assert.equal(new Set(REQUESTED_PRODUCT_AND_EXCEL_REPOSITORIES.map((repo) => repo.toLowerCase())).size, 42);
  assert.equal(OPEN_SOURCE_REPOSITORY_SITES.length, 39, "the brandonhimpfen URL is a verified alias of awelist/awesome-excel; two sources already had dedicated references");
  assert.equal(EXCEL_DISCOVERY_SITES.length, 7, "all seven GitHub topic hubs are included as dynamic discovery pages");
  const repositoryAliases: Record<string, string> = {
    "brandonhimpfen/awesome-excel": "awelist/awesome-excel",
  };
  const canonicalRequestedRepos = new Set(REQUESTED_PRODUCT_AND_EXCEL_REPOSITORIES.map((repo) => repositoryAliases[repo.toLowerCase()] ?? repo.toLowerCase()));
  assert.equal(canonicalRequestedRepos.size, 41, "all 42 supplied URLs resolve to 41 canonical repositories after the verified alias is deduplicated");
  const knowledgeRepos = new Set(
    GITHUB_REPOSITORY_KNOWLEDGE_SITES.map((site) => repoFromUrl(site.url)).filter((repo): repo is string => Boolean(repo)),
  );
  const catalogRepos = new Set(
    ONLINE_SKILL_CATALOG.map((resource) => repoFromUrl(resource.sourceUrl)).filter((repo): repo is string => Boolean(repo)),
  );
  for (const repo of REQUESTED_PRODUCT_AND_EXCEL_REPOSITORIES) {
    const canonicalRepo = repositoryAliases[repo.toLowerCase()] ?? repo.toLowerCase();
    assert.ok(knowledgeRepos.has(canonicalRepo), `${repo} resolves to approved knowledge source ${canonicalRepo}`);
    assert.ok(catalogRepos.has(canonicalRepo), `${repo} resolves to online catalog resource ${canonicalRepo}`);
  }
  const awesomeExcel = OPEN_SOURCE_REPOSITORY_SITES.find((site) => site.id === "site_repo_awelist_excel");
  assert.match(awesomeExcel?.description ?? "", /brandonhimpfen\/awesome-excel.*same canonical repository/);
  assert.ok(!ONLINE_SKILL_CATALOG.some((resource) => resource.id === "res_repo_awesome_excel"), "the redirected awesome-excel alias is not duplicated in the catalog");

  for (const skill of OPEN_SOURCE_PRODUCT_SKILLS) {
    assert.ok(BUILTIN_SKILLS.some((builtin) => builtin.id === skill.id), `${skill.id} is registered in the builtin Skill Factory catalog`);
    assert.ok(skill.instructions.length > 1_000, `${skill.id} contains substantive OpenCrew-authored workflow guidance`);
    assert.ok(skill.targets.includes("agents"));
  }

  const team = (id: string) => PREBUILT_TEAM_BLUEPRINTS.find((blueprint) => blueprint.id === id)!;
  const member = (teamId: string, agentId: string) => team(teamId).members.find((row) => row.agentId === agentId)!;
  assert.ok(member("team_software_eng", "agent_se_devrel").skills.includes(OPEN_SOURCE_SKILL_IDS.productResearch));
  assert.ok(member("team_software_eng", "agent_se_arch_lead").skills.includes(OPEN_SOURCE_SKILL_IDS.productArchitecture));
  assert.ok(member("team_software_eng", "agent_se_arch_lead").skills.includes(OPEN_SOURCE_SKILL_IDS.saasWorkflowArchitecture));
  assert.ok(member("team_software_eng", "agent_se_data_eng").skills.includes(OPEN_SOURCE_SKILL_IDS.spreadsheetProductDesign));
  assert.ok(member("team_data_analysis", "agent_da_lead").skills.includes(OPEN_SOURCE_SKILL_IDS.workbookEngineering));
  assert.ok(member("team_data_analysis", "agent_da_lead").skills.includes(OPEN_SOURCE_SKILL_IDS.excelAgentAutomation));
  assert.ok(member("team_data_analysis", "agent_da_lead").skills.includes(OPEN_SOURCE_SKILL_IDS.spreadsheetProductDesign));
  assert.ok(member("team_accounting", "agent_acc_fpa").skills.includes(OPEN_SOURCE_SKILL_IDS.workbookEngineering));
  assert.ok(member("team_graphic_design", "agent_gd_product").skills.includes(OPEN_SOURCE_SKILL_IDS.productArchitecture));
  assert.ok(member("team_social_media_marketing", "agent_smm_whatsapp").skills.includes(OPEN_SOURCE_SKILL_IDS.saasWorkflowArchitecture));

  const apiSkill = GITHUB_REPO_SKILLS.find((skill) => skill.id === PUBLIC_API_DISCOVERY_SKILL_ID)!;
  assert.ok(apiSkill.knowledgeSites?.some((site) => site.id === REST_COUNTRIES_API_DOCS_SITE.id));
  assert.ok(apiSkill.knowledgeSites?.some((site) => site.id === WORLD_BANK_API_DOCS_SITE.id));
  assert.ok(apiSkill.instructions.includes("public_api_country_profile"));
  assert.ok(apiSkill.instructions.includes("public_api_world_bank_indicator"));
  assert.equal(ONLINE_SKILL_CATALOG.find((resource) => resource.id === "res_api_rest_countries")?.kind, "public-api");
  assert.equal(ONLINE_SKILL_CATALOG.find((resource) => resource.id === "res_api_world_bank")?.kind, "public-api");
});

test("curated skill imports point to one verified SKILL.md and stay review-only", () => {
  const skillResources = GITHUB_REPOSITORY_RESOURCES.filter((resource) => resource.kind === "skill-repo");
  assert.ok(skillResources.length >= 8);
  for (const resource of skillResources) {
    const url = new URL(resource.sourceUrl);
    assert.equal(url.hostname, "github.com");
    assert.match(url.pathname, /\/blob\/[^/]+\/.+\/SKILL\.md$/i, `${resource.id} selects a specific skill file`);
    assert.equal(resource.skillId, undefined, `${resource.id} is imported for review, not auto-assigned`);
  }

  for (const repo of ["debpalash/VoiceStudio", "odysseus-dev/odysseus"]) {
    const resource = ONLINE_SKILL_CATALOG.find((item) => repoFromUrl(item.sourceUrl) === repo.toLowerCase());
    assert.equal(resource?.kind, "github-reference", `${repo} remains a source link because it is AGPL-3.0`);
    assert.equal(resource?.license, "AGPL-3.0");
  }
  for (const repo of ["different-ai/openwork", "Twigpine/openclaude", "dyad-sh/dyad"]) {
    const resource = ONLINE_SKILL_CATALOG.find((item) => repoFromUrl(item.sourceUrl) === repo.toLowerCase());
    assert.equal(resource?.kind, "github-reference", `${repo} stays a source link without an asserted GitHub license`);
  }
  const freebuffReference = GITHUB_REPOSITORY_RESOURCES.find((resource) => resource.id === "res_repo_freebuff_context");
  assert.equal(freebuffReference?.kind, "github-reference", "Freebuff agent patterns are referenced, not imported as an executable skill");
  assert.equal(freebuffReference?.license, "Apache-2.0");
  assert.equal(freebuffReference?.skillId, FREEBUFF_LEAN_CONTEXT_SKILL_ID);
});

test("the built-in repository and API skills use only reviewed links and disclose integration limits", () => {
  for (const skillId of [GITHUB_REPO_RESEARCH_SKILL_ID, PUBLIC_API_DISCOVERY_SKILL_ID]) {
    assert.ok(BUILTIN_SKILLS.some((skill) => skill.id === skillId), `${skillId} is available in the agent skill catalog`);
  }
  const research = GITHUB_REPO_SKILLS.find((skill) => skill.id === GITHUB_REPO_RESEARCH_SKILL_ID)!;
  assert.equal(research.knowledgeSites?.length, GITHUB_REPOSITORY_KNOWLEDGE_SITES.length);
  assert.match(research.instructions, /unassigned until a human reviews/);
  assert.match(research.instructions, /does not fine-tune model weights/);

  const leanContext = TEAM_PRINCIPLE_SKILLS.find((skill) => skill.id === FREEBUFF_LEAN_CONTEXT_SKILL_ID);
  assert.ok(leanContext, "the OpenCrew-authored Freebuff-inspired skill is available to teams");
  assert.match(leanContext!.instructions, /never reduces the user's requested scope/);
  assert.match(leanContext!.instructions, /Treat a summary as a navigation aid/);
  assert.match(leanContext!.instructions, /Apache-2.0/);
  assert.ok(GITHUB_REPOSITORY_KNOWLEDGE_SITES.some((site) => site.id === "site_repo_freebuff"));

  const apiSkill = GITHUB_REPO_SKILLS.find((skill) => skill.id === PUBLIC_API_DISCOVERY_SKILL_ID)!;
  assert.ok(apiSkill.knowledgeSites?.some((site) => site.id === OPEN_METEO_KNOWLEDGE_SITE.id));
  assert.ok(apiSkill.knowledgeSites?.some((site) => site.id === OPEN_METEO_API_DOCS_SITE.id));
  assert.ok(apiSkill.knowledgeSites?.some((site) => site.id === OPEN_METEO_PRICING_SITE.id));
  assert.ok(apiSkill.knowledgeSites?.some((site) => site.id === OPEN_METEO_DATA_LICENSE_SITE.id));
  assert.match(apiSkill.instructions, /non-commercial use/);
  assert.match(apiSkill.instructions, /90 days/);
  assert.match(apiSkill.instructions, /10,000 API calls per day, 5,000 per hour, and 600 per minute/);
  assert.match(apiSkill.instructions, /CC BY 4\.0/);
  assert.match(apiSkill.instructions, /does not geocode names or accept arbitrary URLs/);

  assert.ok(filterOnlineCatalog("public api", "engineering").some((resource) => resource.id === "res_ref_public_apis"));
  assert.ok(PUBLIC_API_RESOURCES.some((resource) => resource.id === "res_ref_open_meteo"));
});
