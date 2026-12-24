import assert from "node:assert/strict";
import test from "node:test";
import type { AgentRuntime, MarketingAgentId, SocialHandoffPacket, VideoAssetBundle, VideoMarketingHandoffPacket } from "../src/index.js";
import {
  buildUtmUrl,
  MASTER_VIDEO_SUBSCRIBERS,
  PLATFORM_TO_AGENTS,
  publishApprovedShortFormVideo,
  RuntimeSocialMarketingAgentInvoker,
  SOCIAL_MARKETING_AGENT_IDS,
  SocialTeamBridgeDispatcher,
  type MarketingAgentInvoker,
  type ShortFormVideoPublisher,
} from "../src/index.js";
import type { Store } from "../src/store.js";

function approvedVariant(aspectRatio: "9:16" | "16:9" | "4:5" | "1:1", approvalStatus: "approved" | "pending" | "rejected" = "approved") {
  return {
    mediaUri: `https://cdn.example.com/${aspectRatio.replace(":", "-")}.mp4`,
    aspectRatio,
    approvalStatus,
  } as const;
}

function makeBundle(overrides: Partial<VideoAssetBundle> = {}): VideoAssetBundle {
  return {
    fullYouTubeUrl: "https://www.youtube.com/watch?v=yt123456789",
    youtubeVideoId: "yt123456789",
    masterTitle: "The approved video title",
    hookSummary: "The approved opening promise",
    transcriptText: "Approved transcript text with the complete verified narration.",
    chapters: [{ timestamp: "00:00", title: "Introduction" }],
    verifiedResearchSummary: ["[CONFIRMED] One fact with a supplied primary source."],
    thumbnail: {
      mediaUri: "https://cdn.example.com/thumb.jpg",
      aspectRatio: "16:9",
      approvalStatus: "approved",
    },
    variantsByRatio: {
      "9:16": approvedVariant("9:16"),
      "16:9": approvedVariant("16:9"),
      "4:5": approvedVariant("4:5"),
      "1:1": approvedVariant("1:1"),
    },
    customer_publish_approved: true,
    ...overrides,
  };
}

function makeRequest(overrides: Partial<SocialHandoffPacket> = {}): SocialHandoffPacket {
  return {
    platform: "tiktok",
    aspectRatio: "9:16",
    caption: "Approved caption",
    hashtags: ["video", "learning"],
    cta: "Watch the full video",
    utmUrl: "https://www.youtube.com/watch?v=yt123456789&utm_source=creator&utm_medium=video&utm_campaign=launch",
    ...overrides,
  };
}

test("approved platform handoffs route to the appropriate agents, attach only approved matching assets, and preserve assigned UTMs", async () => {
  const calls: { agentId: MarketingAgentId; packet: VideoMarketingHandoffPacket }[] = [];
  const invoker: MarketingAgentInvoker = {
    enqueueJob: async ({ agentId, packet }) => {
      calls.push({ agentId, packet });
      return { agentJobId: `runtime-task-${calls.length}` };
    },
  };
  const dispatcher = new SocialTeamBridgeDispatcher(invoker);
  const assignedUtm = "https://www.youtube.com/watch?v=yt123456789&utm_source=creator&utm_medium=video&utm_campaign=launch&note=a%20b";
  const result = await dispatcher.dispatchToAgent({
    customerId: "customer-1",
    projectId: "project-1",
    bundle: makeBundle(),
    packet: makeRequest({ utmUrl: assignedUtm }),
  });

  assert.deepEqual(calls.map((call) => call.agentId), PLATFORM_TO_AGENTS.tiktok);
  assert.equal(calls.length, 4);
  assert.deepEqual(result.jobs, calls.map(({ agentId }, index) => ({ agentId, agentJobId: `runtime-task-${index + 1}` })));
  assert.ok(calls.every((call) => call.packet.customer_publish_approved === true));
  assert.ok(calls.every((call) => call.packet.aspectRatio === "9:16" || call.packet.aspectRatio === "none"));
  const socialLead = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.socialChannelLead)!;
  assert.equal(socialLead.packet.assetStatus, "approved");
  assert.equal(socialLead.packet.mediaUri, "https://cdn.example.com/9-16.mp4");
  const analytics = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.analyticsAttributionQa)!;
  assert.equal(analytics.packet.assetStatus, "not-required");
  assert.equal(analytics.packet.mediaUri, null);
  assert.ok(calls.every((call) => call.packet.utmUrl === assignedUtm), "the assigned URL is passed byte-for-byte to every recipient");
  assert.deepEqual(socialLead.packet.sharedContext.verifiedResearchSummary, ["[CONFIRMED] One fact with a supplied primary source."]);
  assert.equal(socialLead.packet.sharedContext.transcriptText, null, "the channel lead does not receive an unnecessary full transcript");
});

test("internal handoffs stay draft-only without customer consent and never attach missing, unapproved, or role-incompatible media", async () => {
  const calls: { agentId: MarketingAgentId; packet: VideoMarketingHandoffPacket }[] = [];
  const dispatcher = new SocialTeamBridgeDispatcher({
    enqueueJob: async ({ agentId, packet }) => {
      calls.push({ agentId, packet });
      return { agentJobId: `job-${calls.length}` };
    },
  });

  await dispatcher.dispatchToAgent({
    customerId: "customer-2",
    projectId: "project-2",
    bundle: makeBundle({
      customer_publish_approved: undefined,
      thumbnail: { mediaUri: "https://cdn.example.com/pending-thumb.jpg", aspectRatio: "16:9", approvalStatus: "pending" },
      variantsByRatio: { "16:9": approvedVariant("16:9", "pending") },
    }),
    packet: makeRequest({ platform: "facebook_video", aspectRatio: "16:9", utmUrl: undefined }),
  });
  assert.ok(calls.every((call) => call.packet.customer_publish_approved === false));
  const socialLead = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.socialChannelLead)!;
  assert.equal(socialLead.packet.aspectRatio, "none");
  assert.equal(socialLead.packet.mediaUri, null);
  assert.equal(socialLead.packet.assetStatus, "unapproved");
  assert.equal(socialLead.packet.sharedContext.thumbnailUri, null, "an unapproved thumbnail is omitted too");
  const paidBuyer = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.paidMediaBuyer)!;
  assert.equal(paidBuyer.packet.assetStatus, "role-incompatible", "a 16:9 variant is not passed to a role that only accepts 9:16, 4:5, or 1:1");
  assert.equal(paidBuyer.packet.mediaUri, null);
  assert.match(paidBuyer.packet.utmUrl, /utm_source=facebook_video/);
  const analytics = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.analyticsAttributionQa)!;
  assert.equal(analytics.packet.assetStatus, "not-required");

  await assert.rejects(
    dispatcher.dispatchToAgent({
      customerId: "customer-2",
      projectId: "project-2",
      bundle: makeBundle(),
      packet: makeRequest({ platform: "instagram_reels", aspectRatio: "4:5" }),
    }),
    /not an approved ratio/i,
  );
  await assert.rejects(
    dispatcher.dispatchToAgent({
      customerId: "customer-2",
      projectId: "project-2",
      bundle: makeBundle({ variantsByRatio: { "9:16": { ...approvedVariant("9:16"), aspectRatio: "16:9" } } }),
      packet: makeRequest(),
    }),
    /declares aspect ratio 16:9/i,
  );
});

test("master video routes to all six support specialists with only role-appropriate approved variants", async () => {
  const calls: { agentId: MarketingAgentId; packet: VideoMarketingHandoffPacket }[] = [];
  const dispatcher = new SocialTeamBridgeDispatcher({
    enqueueJob: async ({ agentId, packet }) => {
      calls.push({ agentId, packet });
      return { agentJobId: `master-task-${calls.length}` };
    },
  });

  const results = await dispatcher.dispatchMasterBundleToSupportAgents({
    customerId: "customer-3",
    projectId: "project-3",
    bundle: makeBundle(),
  });
  assert.deepEqual(calls.map((call) => call.agentId), MASTER_VIDEO_SUBSCRIBERS);
  assert.deepEqual(results, calls.map(({ agentId }, index) => ({ agentId, agentJobId: `master-task-${index + 1}` })));
  const whatsapp = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.whatsappGrowthArchitect)!;
  assert.equal(whatsapp.packet.aspectRatio, "9:16");
  assert.equal(whatsapp.packet.platform, "whatsapp");
  assert.equal(whatsapp.packet.assetStatus, "approved");
  const seo = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.technicalSeoArchitect)!;
  assert.equal(seo.packet.aspectRatio, "none");
  assert.equal(seo.packet.platform, "web_seo");
  assert.equal(seo.packet.assetStatus, "not-required");
  assert.equal(seo.packet.sharedContext.transcriptText, "Approved transcript text with the complete verified narration.");
  const editorial = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.contentAuthorityLead)!;
  assert.equal(editorial.packet.aspectRatio, "16:9");
  assert.equal(editorial.packet.assetStatus, "approved");
  const analytics = calls.find((call) => call.agentId === SOCIAL_MARKETING_AGENT_IDS.analyticsAttributionQa)!;
  assert.equal(analytics.packet.aspectRatio, "none");
  assert.equal(analytics.packet.platform, "cross_platform");
});

test("UTM defaults preserve existing parameters and publishing requires consent, credentials, and accessible approved media", async () => {
  const withExisting = buildUtmUrl(
    "https://www.youtube.com/watch?v=yt123456789&utm_source=partner&utm_campaign=existing",
    "tiktok",
    "project-new",
    SOCIAL_MARKETING_AGENT_IDS.ugcCreatorLead,
  );
  const parsed = new URL(withExisting);
  assert.equal(parsed.searchParams.get("utm_source"), "partner");
  assert.equal(parsed.searchParams.get("utm_campaign"), "existing");
  assert.equal(parsed.searchParams.get("utm_medium"), "social_video");
  assert.equal(parsed.searchParams.get("utm_content"), SOCIAL_MARKETING_AGENT_IDS.ugcCreatorLead);

  let credentialsChecks = 0;
  let mediaChecks = 0;
  let published = false;
  let forwardedUtm: string | undefined;
  const publisher: ShortFormVideoPublisher = {
    hasValidCredentials: async () => {
      credentialsChecks += 1;
      return true;
    },
    canAccessMediaUri: async () => {
      mediaChecks += 1;
      return true;
    },
    publishVideo: async (params) => {
      published = true;
      assert.equal(params.customer_publish_approved, true);
      forwardedUtm = params.utmUrl;
      return {
        status: "published",
        externalPostId: "post-123",
        postUrl: "https://www.tiktok.com/@creator/video/123",
        platformJobId: "tiktok-upload-job-55",
        publishedAt: "2026-12-02T12:00:00.000Z",
      };
    },
  };
  const base = {
    customerId: "customer-4",
    platform: "tiktok" as const,
    aspectRatio: "9:16" as const,
    caption: "Approved post",
    hashtags: ["approved"],
    utmUrl: "https://www.youtube.com/watch?v=yt123456789&utm_source=assigned&utm_campaign=approved",
  };

  await assert.rejects(
    publishApprovedShortFormVideo(publisher, { ...base, mediaUri: "https://cdn.example.com/video.mp4", customer_publish_approved: false }),
    /customer_publish_approved must be true/i,
  );
  await assert.rejects(
    publishApprovedShortFormVideo(publisher, {
      ...base,
      mediaUri: "https://cdn.example.com/video.mp4",
      customerPublishApproved: true,
    } as unknown as Parameters<typeof publishApprovedShortFormVideo>[1]),
    /customer_publish_approved must be true/i,
    "the legacy camelCase field never stands in for explicit snake_case consent",
  );
  await assert.rejects(
    publishApprovedShortFormVideo(publisher, { ...base, mediaUri: "http://cdn.example.com/video.mp4", customer_publish_approved: true }),
    /must use HTTPS/i,
  );
  assert.equal(credentialsChecks, 0, "invalid consent and media are rejected before credentials or platform calls");
  assert.equal(mediaChecks, 0);
  assert.equal(published, false);

  const noCredentials: ShortFormVideoPublisher = {
    ...publisher,
    hasValidCredentials: async () => false,
  };
  await assert.rejects(
    publishApprovedShortFormVideo(noCredentials, { ...base, mediaUri: "https://cdn.example.com/video.mp4", customer_publish_approved: true }),
    /credentials and publishing permissions are not available/i,
  );
  assert.equal(published, false, "the platform publisher is not called without valid credentials");

  const inaccessibleMedia: ShortFormVideoPublisher = {
    ...publisher,
    canAccessMediaUri: async () => false,
  };
  await assert.rejects(
    publishApprovedShortFormVideo(inaccessibleMedia, { ...base, mediaUri: "https://cdn.example.com/video.mp4", customer_publish_approved: true }),
    /cannot access the approved media URI/i,
  );
  assert.equal(published, false, "the platform publisher is not called when the asset is not publicly accessible");

  const result = await publishApprovedShortFormVideo(publisher, {
    ...base,
    mediaUri: "https://cdn.example.com/video.mp4",
    customer_publish_approved: true,
  });
  assert.equal(result.status, "published");
  assert.equal(result.externalPostId, "post-123");
  assert.equal(result.postUrl, "https://www.tiktok.com/@creator/video/123");
  assert.equal(result.platform, "tiktok");
  assert.equal(result.platformJobId, "tiktok-upload-job-55");
  assert.equal(result.utmUrl, base.utmUrl, "the assigned UTM is preserved in the real publish receipt");
  assert.equal(forwardedUtm, base.utmUrl, "the assigned UTM is preserved in the publish request");
  assert.equal(published, true);

  const analyticsCalls: { agentId: MarketingAgentId; packet: VideoMarketingHandoffPacket }[] = [];
  const analyticsDispatcher = new SocialTeamBridgeDispatcher({
    enqueueJob: async ({ agentId, packet }) => {
      analyticsCalls.push({ agentId, packet });
      return { agentJobId: "analytics-task-777" };
    },
  });
  const analyticsTask = await analyticsDispatcher.dispatchPublicationReceiptToAnalytics({
    customerId: "customer-4",
    projectId: "project-4",
    bundle: makeBundle(),
    receipt: result,
  });
  assert.equal(analyticsTask.agentId, SOCIAL_MARKETING_AGENT_IDS.analyticsAttributionQa);
  assert.equal(analyticsTask.agentJobId, "analytics-task-777");
  assert.deepEqual(analyticsCalls[0]?.packet.sharedContext.publicationReceipts, [result]);
  assert.equal(analyticsCalls[0]?.packet.utmUrl, base.utmUrl);

  const queuedPublisher: ShortFormVideoPublisher = {
    ...publisher,
    publishVideo: async () => ({ status: "queued", platformJobId: "tiktok-upload-job-56" }),
  };
  const queuedReceipt = await publishApprovedShortFormVideo(queuedPublisher, {
    ...base,
    mediaUri: "https://cdn.example.com/video.mp4",
    customer_publish_approved: true,
  });
  assert.equal(queuedReceipt.status, "queued");
  assert.equal(queuedReceipt.platformJobId, "tiktok-upload-job-56");
  assert.equal(queuedReceipt.externalPostId, undefined);
  await analyticsDispatcher.dispatchPublicationReceiptToAnalytics({
    customerId: "customer-4",
    projectId: "project-4",
    bundle: makeBundle(),
    receipt: queuedReceipt,
  });
  assert.deepEqual(analyticsCalls[1]?.packet.sharedContext.publicationReceipts, [queuedReceipt]);
});

test("runtime invoker queues only Social Marketing handoffs and cannot bypass the YouTube approval pipeline", async () => {
  const queued: Record<string, unknown>[] = [];
  const socialTeam = {
    id: "team_social_media_marketing",
    domain: "social-media-marketing",
    conversationId: "conv_social_marketing",
    members: [{ agentId: SOCIAL_MARKETING_AGENT_IDS.socialChannelLead }],
  };
  const agent = { id: SOCIAL_MARKETING_AGENT_IDS.socialChannelLead, name: "Social Channel Lead" };
  const store = {
    team: (id: string) => id === socialTeam.id ? socialTeam : undefined,
    agent: (id: string) => id === agent.id ? agent : undefined,
  } as unknown as Store;
  const runtime = {
    enqueueTask: async (input: Record<string, unknown>) => {
      queued.push(input);
      return { id: "task-social-handoff" };
    },
  } as unknown as AgentRuntime;
  const invoker = new RuntimeSocialMarketingAgentInvoker(store, runtime);
  const packet: VideoMarketingHandoffPacket = {
    customerId: "customer-5",
    projectId: "project-5",
    targetAgentId: SOCIAL_MARKETING_AGENT_IDS.socialChannelLead,
    platform: "youtube_shorts",
    aspectRatio: "9:16",
    mediaUri: "https://cdn.example.com/short.mp4",
    assetStatus: "approved",
    utmUrl: "https://youtube.com/watch?v=yt123456789&utm_source=creator",
    customer_publish_approved: false,
    sharedContext: {
      youtubeVideoId: "yt123456789",
      fullYouTubeUrl: "https://www.youtube.com/watch?v=yt123456789",
      masterTitle: "Approved title",
      hookSummary: "Approved hook",
      chapters: [],
      verifiedResearchSummary: ["One verified fact."],
      transcriptText: null,
      thumbnailUri: null,
      publicationReceipts: [],
    },
  };
  const result = await invoker.enqueueJob({ agentId: SOCIAL_MARKETING_AGENT_IDS.socialChannelLead, packet });
  assert.equal(result.agentJobId, "task-social-handoff");
  assert.equal(queued[0]?.agentId, SOCIAL_MARKETING_AGENT_IDS.socialChannelLead);
  assert.equal(queued[0]?.conversationId, socialTeam.conversationId);
  assert.match(String(queued[0]?.prompt), /VideoMarketingHandoffPacket/);
  assert.match(String(queued[0]?.prompt), /customer_publish_approved === true/);

  await assert.rejects(
    invoker.enqueueJob({
      agentId: "agent_youtube_idea_strategist" as MarketingAgentId,
      packet: { ...packet, targetAgentId: "agent_youtube_idea_strategist" as MarketingAgentId },
    }),
    /YouTube specialists must stay behind the staged production pipeline and approval gates/i,
  );
  assert.equal(queued.length, 1, "blocked YouTube invocation never queues a task");
});
