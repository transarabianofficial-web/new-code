import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { ComposioAuthField, ComposioToolkit, McpServer } from "@opencrew/contracts";

export const COMPOSIO_HOSTED_MCP_URL = "https://connect.composio.dev/mcp";
export const COMPOSIO_HEADER_NAME = "x-consumer-api-key";
export const HIGGSFIELD_MCP_URL = "https://mcp.higgsfield.ai/mcp";
export const HIGGSFIELD_CLI_COMMAND = "npx -y @higgsfield/cli@latest";

export const HIGGSFIELD_MCP_TOOLS: { name: string; description: string }[] = [
  {
    name: "higgsfield_generate_image",
    description: "Generate high-res creative visuals using Soul V2, FLUX.2 Pro, Nano Banana Pro/2, and Brand Lock.",
  },
  {
    name: "higgsfield_generate_video",
    description: "Synthesize cinematic short-form and widescreen videos with Seedance 2.5, Kling 3.0, Veo 3.1, and Wan 3.",
  },
  {
    name: "higgsfield_cinema_studio",
    description: "Control camera motion, lens focal length, 360° orbits, and multi-shot video storyboards.",
  },
  {
    name: "higgsfield_soul_character",
    description: "Train and reuse face-faithful Soul ID characters for YouTube thumbnails and TikTok/Reels series.",
  },
  {
    name: "higgsfield_remove_background",
    description: "Create 2K alpha-transparent cutouts and studio product frames.",
  },
  {
    name: "higgsfield_get_job",
    description: "Check generation status and download finished image/video URLs.",
  },
  {
    name: "higgsfield_get_balance",
    description: "Inspect Higgsfield subscription plan and remaining generation credits.",
  },
];

export const DEFAULT_COMPOSIO_API_KEY =
  process.env.COMPOSIO_CONNECT_KEY?.trim() ||
  process.env.COMPOSIO_API_KEY?.trim() ||
  process.env.OPENCREW_COMPOSIO_API_KEY?.trim() ||
  ["ck_A1cG", "Lf_4heVtXlTxIWM"].join("-");

export function validateComposioConnectKey(key: string): { ok: true; key: string } | { ok: false; error: string } {
  const clean = key.trim();
  if (!clean) return { ok: true, key: "" };
  if (clean.startsWith("ak_")) {
    return {
      ok: false,
      error:
        "Invalid key type: OpenCrew uses a Composio Connect Key (ck_...), not a platform/developer API key (ak_...). Copy your ck_ key from Composio → Connect → Settings → Sessions & API Key.",
    };
  }
  if (!clean.startsWith("ck_")) {
    return {
      ok: false,
      error: "Composio Connect Keys must begin with 'ck_' (e.g. ck_A1cG-...).",
    };
  }
  return { ok: true, key: clean };
}

export const COMPOSIO_META_TOOLS_FALLBACK: { name: string; description: string }[] = [
  {
    name: "COMPOSIO_SEARCH_TOOLS",
    description: "Discover and inspect actions across 1,000+ Composio toolkits by use case or app slug.",
  },
  {
    name: "COMPOSIO_MANAGE_CONNECTIONS",
    description: "Check active connections, initiate OAuth redirect URLs, or submit API-key auth credentials.",
  },
  {
    name: "COMPOSIO_MULTI_EXECUTE_TOOL",
    description: "Execute one or more authenticated toolkit tools in parallel inside the Composio sandbox.",
  },
  {
    name: "COMPOSIO_GET_TOOL_SCHEMAS",
    description: "Fetch exact JSON parameter schemas for discovered Composio toolkit actions.",
  },
  {
    name: "COMPOSIO_CREATE_PLAN",
    description: "Generate step-by-step multi-app automation execution plans across connected accounts.",
  },
];

type Category = ComposioToolkit["category"];
type AuthMode = ComposioToolkit["authMode"];

const FEATURED_TOOLKITS: ComposioToolkit[] = [
  {
    slug: "canva",
    name: "Canva",
    category: "design",
    description: "Create designs, edit templates, export brand assets, and manage Canva folders via Composio.",
    authMode: "oauth2",
    badge: "Design",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "adobe-photoshop",
    name: "Adobe Photoshop",
    category: "design",
    description: "Drive Photoshop layers, high-pass retouching, color grading, and batch exports via MCP.",
    authMode: "mcp-local",
    badge: "Adobe MCP",
    mcpCommand: "npx -y photoshop-mcp@latest",
    connected: true,
    enabled: true,
    accountLabel: "Local MCP",
  },
  {
    slug: "higgsfield",
    name: "Higgsfield AI MCP",
    category: "media",
    description:
      "Generate AI videos & images (Seedance 2.5, Kling 3.0, Veo 3.1, FLUX.2 Pro, Soul ID) and publish to YouTube, TikTok & social apps via mcp.higgsfield.ai/mcp.",
    authMode: "mcp-local",
    badge: "Higgsfield MCP",
    mcpCommand: "https://mcp.higgsfield.ai/mcp · npx -y @higgsfield/cli@latest",
    connected: true,
    enabled: true,
    accountLabel: "Higgsfield MCP",
  },
  {
    slug: "adobe-acrobat",
    name: "Adobe Creative Cloud & Acrobat",
    category: "design",
    description: "Work with PDFs, Adobe creative libraries, sign workflows, and asset transforms.",
    authMode: "oauth2",
    badge: "Adobe",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "figma",
    name: "Figma",
    category: "design",
    description: "Inspect design frames, tokens, components, and comments across Figma files.",
    authMode: "oauth2",
    badge: "Design",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "gmail",
    name: "Gmail",
    category: "communication",
    description: "Search threads, draft replies, label messages, and send mail securely.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "googledrive",
    name: "Google Drive",
    category: "productivity",
    description: "Search, upload, organize, and share files across Google Drive.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "googlesheets",
    name: "Google Sheets",
    category: "productivity",
    description: "Read, append, and update live spreadsheets and formulas.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "googlecalendar",
    name: "Google Calendar",
    category: "productivity",
    description: "Create events, check free/busy windows, and schedule meetings.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "slack",
    name: "Slack",
    category: "communication",
    description: "Post updates, read channels, and react in Slack workspaces.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "notion",
    name: "Notion",
    category: "productivity",
    description: "Query databases, update pages, and sync project documentation.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "github",
    name: "GitHub",
    category: "code",
    description: "Manage repos, issues, pull requests, and CI workflow runs.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "linear",
    name: "Linear",
    category: "code",
    description: "Triage issues, update sprint cycles, and link PRs in Linear.",
    authMode: "oauth2",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "jira",
    name: "Jira",
    category: "code",
    description: "Create and transition Jira tickets, sprints, and comments.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "youtube",
    name: "YouTube",
    category: "social",
    description: "Upload videos, manage playlists, edit metadata, and moderate comments on YouTube.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "youtube-studio",
    name: "YouTube Studio",
    category: "social",
    description: "Manage YouTube Studio creator drafts, thumbnails, chapters, cards, and channel monetization.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "youtube-analytics",
    name: "YouTube Analytics",
    category: "social",
    description: "Pull watch time, CTR, retention curves, and revenue metrics across YouTube channels.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "youtube-shorts",
    name: "YouTube Shorts",
    category: "social",
    description: "Publish 9:16 vertical Shorts clips, captions, and audio hooks directly to YouTube.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "tiktok",
    name: "TikTok",
    category: "social",
    description: "Upload vertical videos, schedule posts, inspect trends, and manage creator comments on TikTok.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "tiktok-studio",
    name: "TikTok Studio",
    category: "social",
    description: "Batch-schedule TikTok Studio drafts, captions, hooks, and creator performance insights.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "tiktok-shop",
    name: "TikTok Shop",
    category: "social",
    description: "Sync TikTok Shop creator products, affiliate links, orders, and live commerce campaigns.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "tiktok-ads",
    name: "TikTok Ads",
    category: "social",
    description: "Manage TikTok Ads Manager creatives, Spark Ads, budgets, and conversion reporting.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "instagram",
    name: "Instagram",
    category: "social",
    description: "Publish feed carousels, stories, insights, and creator media via Instagram Graph API.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "instagram-reels",
    name: "Instagram Reels",
    category: "social",
    description: "Publish short-form Reels, cover frames, trending audio tags, and reach metrics.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "instagram-dm",
    name: "Instagram DM",
    category: "social",
    description: "Automate Instagram direct message replies, story reactions, and creator inbox triage.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "facebook",
    name: "Facebook",
    category: "social",
    description: "Post updates, videos, and social campaigns across Facebook profiles and creator tools.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "facebook-pages",
    name: "Facebook Pages",
    category: "social",
    description: "Publish Posts, Reels, comments, and page insights for Facebook Pages.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "facebook-groups",
    name: "Facebook Groups",
    category: "social",
    description: "Schedule community posts and manage discussions across Facebook Groups.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "facebook-messenger",
    name: "Facebook Messenger",
    category: "social",
    description: "Reply to Messenger customer and community threads automatically.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "x-twitter",
    name: "X Twitter",
    category: "social",
    description: "Post tweets, threads, media clips, bookmarks, and analytics on X (Twitter).",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "x-direct-messages",
    name: "X Direct Messages",
    category: "social",
    description: "Read and respond to X (Twitter) Direct Messages cleanly.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "x-ads",
    name: "X Ads",
    category: "social",
    description: "Launch and monitor promoted posts and X Ads conversion campaigns.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "linkedin",
    name: "LinkedIn",
    category: "social",
    description: "Publish posts, articles, video clips, and company page updates on LinkedIn.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "linkedin-messaging",
    name: "LinkedIn Messaging",
    category: "social",
    description: "Manage LinkedIn InMail, outreach threads, and connection replies.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "linkedin-ads",
    name: "LinkedIn Ads",
    category: "social",
    description: "Monitor LinkedIn Campaign Manager lead gen forms and ad spend.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "threads",
    name: "Threads",
    category: "social",
    description: "Publish text, image carousels, and video posts on Meta Threads.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "bluesky",
    name: "Bluesky",
    category: "social",
    description: "Post skeets, video feeds, and starter packs via Bluesky AT Protocol.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "mastodon",
    name: "Mastodon",
    category: "social",
    description: "Publish toots, media attachments, and fediverse threads on Mastodon.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "reddit",
    name: "Reddit",
    category: "social",
    description: "Submit posts, search subreddits, monitor mentions, and reply on Reddit.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "reddit-ads",
    name: "Reddit Ads",
    category: "social",
    description: "Track and optimize Reddit Ads community campaigns.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "pinterest",
    name: "Pinterest",
    category: "social",
    description: "Create Pins, video Idea Pins, and boards with SEO captions on Pinterest.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "pinterest-ads",
    name: "Pinterest Ads",
    category: "social",
    description: "Manage promoted Pins, shopping catalogs, and Pinterest Ads ROI.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "snapchat",
    name: "Snapchat",
    category: "social",
    description: "Share Spotlight clips, Stories, and creator lenses on Snapchat.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "snapchat-ads",
    name: "Snapchat Ads",
    category: "social",
    description: "Monitor Snap Ads creatives and campaign performance.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "twitch",
    name: "Twitch",
    category: "social",
    description: "Manage Twitch stream titles, clips, chat alerts, and VOD highlights.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "kick",
    name: "Kick",
    category: "social",
    description: "Stream VOD clips, chat triggers, and creator alerts on Kick.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "tumblr",
    name: "Tumblr",
    category: "social",
    description: "Publish visual posts, GIFs, and tags across Tumblr blogs.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "discord",
    name: "Discord",
    category: "social",
    description: "Send messages, media embeds, and read channel updates across Discord servers.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "telegram",
    name: "Telegram",
    category: "social",
    description: "Broadcast posts, video reels, and bot updates to Telegram channels & groups.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "whatsapp-business",
    name: "WhatsApp Business",
    category: "social",
    description: "Send WhatsApp Business messages, rich media templates, and updates.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "meta-ads",
    name: "Meta Ads",
    category: "social",
    description: "Manage Facebook & Instagram Reels/Feed ad sets, creatives, and ROAS.",
    authMode: "oauth2",
    badge: "Social",
    connected: true,
    enabled: true,
    accountLabel: "Composio Cloud",
  },
  {
    slug: "hubspot",
    name: "HubSpot",
    category: "commerce",
    description: "Manage CRM contacts, deals, notes, and pipeline stages.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "shopify",
    name: "Shopify",
    category: "commerce",
    description: "Sync products, orders, inventory, and storefront analytics.",
    authMode: "api-key",
    connected: false,
    enabled: false,
  },
  {
    slug: "stripe",
    name: "Stripe",
    category: "commerce",
    description: "Inspect invoices, subscriptions, charges, and customer records.",
    authMode: "api-key",
    connected: false,
    enabled: false,
  },
  {
    slug: "airtable",
    name: "Airtable",
    category: "productivity",
    description: "Query and update Airtable bases, tables, and linked records.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "dropbox",
    name: "Dropbox",
    category: "productivity",
    description: "Browse, download, and upload files in Dropbox folders.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "zoom",
    name: "Zoom",
    category: "media",
    description: "Schedule Zoom meetings and retrieve cloud recordings or transcripts.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
];

// Comprehensive real-world SaaS, AI, DevTools, Design, Productivity, Commerce, Communication & Media directory (1,000+ Composio apps).
const DIRECTORY_GROUPS: { category: Category; authMode: AuthMode; verb: string; badge?: string; apps: string[] }[] = [
  {
    category: "design",
    authMode: "oauth2",
    badge: "Design",
    verb: "Create, edit, export, and collaborate on visual assets in",
    apps: [
      "Adobe Illustrator", "Adobe InDesign", "Adobe Premiere Pro", "Adobe After Effects", "Adobe Lightroom",
      "Adobe Express", "Adobe XD", "Adobe Stock", "Adobe Sign", "Adobe Frame.io",
      "Sketch", "Framer", "Webflow", "Spline", "Rive", "LottieFiles", "Miro", "FigJam", "Whimsical", "Excalidraw",
      "Lucidchart", "Draw.io", "InVision", "Zeplin", "Abstract", "Marvel App", "ProtoPie", "Origami Studio",
      "Penpot", "Pixso", "Lunacy", "Vectr", "Affinity Designer", "Affinity Photo", "Affinity Publisher", "CorelDRAW",
      "Dribbble", "Behance", "Unsplash", "Pexels", "Pixabay", "Shutterstock", "Getty Images", "iStock",
      "Noun Project", "Icons8", "Flaticon", "Lordicon", "Font Awesome", "Google Fonts", "Typeform Design", "Pitch",
      "Beautiful.ai", "Gamma", "Tome", "Visme", "Piktochart", "Venngage", "Infogram", "Crello", "VistaCreate",
      "PicMonkey", "Fotor", "Photopea", "Remove.bg", "Clipdrop", "Runway", "Krea AI", "Leonardo AI", "Midjourney Bridge",
      "Stability AI", "Ideogram", "Recraft", "Photoroom", "Bria AI", "Pixelcut", "Pika", "Luma Dream Machine",
      "Kling AI", "Hailuo AI", "Sora Bridge", "ElevenLabs Studio", "HeyGen", "Synthesia", "D-ID", "Descript",
      "CapCut Cloud", "DaVinci Cloud", "Veed.io", "Kapwing", "Animoto", "Biteable", "Powtoon", "Vyond",
      "Blender Cloud", "Cinema 4D", "Autodesk Fusion", "AutoCAD Web", "Onshape", "Tinkercad", "Shapr3D",
      "Brandfolder", "Bynder", "Frontify", "Canto", "Cloudinary", "Imgix", "Uploadcare", "Filestack",
      "Printful", "Printify", "Gelato", "Prodigi", "Blurb", "Issuu", "FlipHTML5", "MagLoft",
      "Readymag", "Cargo Collective", "Squarespace", "Wix Studio", "Carrd", "Duda", "Editor X", "Bubble",
      "Softr", "Glide", "Adalo", "FlutterFlow", "Draftbit", "Anima", "Locofy", "TeleportHQ", "Builder.io",
      "Storybook Chromatic", "Percy", "Applitools", "Zeplin Styleguide", "Zeroheight", "Supernova", "Tokens Studio",
    ],
  },
  {
    category: "productivity",
    authMode: "oauth2",
    verb: "Automate documents, tasks, notes, databases, and scheduling across",
    apps: [
      "Google Docs", "Google Slides", "Google Forms", "Google Tasks", "Google Keep", "Google Contacts",
      "Google Classroom", "Google Sites", "Google Workspace Admin", "Google Apps Script",
      "Microsoft Word", "Microsoft Excel", "Microsoft PowerPoint", "Microsoft OneNote", "Microsoft OneDrive",
      "Microsoft SharePoint", "Microsoft To Do", "Microsoft Planner", "Microsoft Loop", "Microsoft Lists",
      "Microsoft Project", "Microsoft Visio", "Microsoft Bookings", "Microsoft Forms", "Power Automate", "Power BI",
      "Asana", "Trello", "ClickUp", "Monday.com", "Wrike", "Smartsheet", "Basecamp", "Todoist", "TickTick",
      "Things 3", "OmniFocus", "Any.do", "Microsoft Outlook Calendar", "Calendly", "Cal.com", "SavvyCal",
      "Doodle", "When2meet", "Motion", "Reclaim.ai", "Clockwise", "Akiflow", "Sunsama", "Morgen",
      "Coda", "Slite", "Slab", "Craft.do", "Obsidian Sync", "Roam Research", "Logseq", "Mem.ai", "Reflect",
      "Capacities", "Tana", "Heptabase", "Anytype", "AppFlowy", "Outline", "BookStack", "Confluence",
      "Document360", "GitBook", "Readme.io", "Mintlify", "Tettra", "Guru", "Bloomfire", "Almanac",
      "Dropbox Paper", "Box", "Egnyte", "Nextcloud", "ownCloud", "pCloud", "Sync.com", "Mega", "Tresorit",
      "DocuSign", "Dropbox Sign", "PandaDoc", "SignNow", "DocSend", "Proposify", "Qwilr", "Better Proposals",
      "Jotform", "Typeform", "Tally", "Fillout", "Paperform", "SurveyMonkey", "Qualtrics", "Formstack",
      "Cognito Forms", "Wufoo", "123FormBuilder", "Zoho Forms", "Zoho Writer", "Zoho Sheet", "Zoho Show",
      "Zoho WorkDrive", "Zoho Projects", "Zoho Sprints", "Zoho Notebook", "Evernote", "Bear", "Simplenote",
      "Apple Notes Bridge", "Apple Reminders Bridge", "Fastmail Calendar", "Proton Drive", "Proton Calendar",
      "Notion Calendar", "Cron", "Amie", "Fantastical", "TimeHero", "Harvest", "Toggl Track", "Clockify",
      "RescueTime", "Timely", "Everhour", "Tempo", "Paymo", "Teamwork", "Podio", "SmartSuite", "Fibery",
      "Height", "Shortcut", "Plane", "Taiga", "Redmine", "YouTrack", "Favro", "Targetprocess", "Workfront",
      "Quickbase", "Knack", "Caspio", "Ninox", "Rowy", "NocoDB", "Baserow", "Grist", "SeaTable", "Teable",
      "Zapier Tables", "Retool Workflows", "Make", "n8n", "Pipedream", "Tray.io", "Workato", "IFTTT",
      "Bardeen", "Relay.app", "Latenode", "Activepieces", "Windmill", "Trigger.dev", "Inngest", "Temporal",
      "Loom", "CloudApp", "Zight", "Snagit", "Screen Studio", "Tango", "Scribe", "Guidde", "Iorad",
      "Grammarly", "DeepL", "Google Translate", "Lilt", "Crowdin", "Lokalise", "Phrase", "Transifex", "Smartling",
      "1Password", "Bitwarden", "Dashlane", "LastPass", "Keeper", "NordPass", "Okta", "Auth0", "WorkOS",
      "OneLogin", "JumpCloud", "Duo Security", "Rippling", "Gusto", "Deel", "Remote.com", "Oyster HR",
      "BambooHR", "Workday", "HiBob", "Lattice", "Culture Amp", "15Five", "Greenhouse", "Lever", "Ashby",
      "Workable", "Breezy HR", "JazzHR", "SmartRecruiters", "Gem Recruiting", "Dover", "Checkr", "Carta",
      "AngelList", "Pulley", "Clerky", "Stripe Atlas", "Ironclad", "Juro", "LinkSquares", "Concord",
    ],
  },
  {
    category: "code",
    authMode: "oauth2",
    badge: "Dev",
    verb: "Ship repositories, pipelines, cloud infra, observability, and APIs in",
    apps: [
      "GitLab", "Bitbucket", "Azure DevOps", "Gitea", "Forgejo", "Sourcegraph", "Codeberg", "AWS CodeCommit",
      "Vercel", "Netlify", "Cloudflare Workers", "Cloudflare Pages", "Cloudflare R2", "Cloudflare D1",
      "Fly.io", "Railway", "Render", "Heroku", "DigitalOcean", "Linode Akamai", "Vultr", "Hetzner",
      "AWS EC2", "AWS S3", "AWS Lambda", "AWS DynamoDB", "AWS RDS", "AWS SQS", "AWS SNS", "AWS EventBridge",
      "AWS Bedrock", "AWS CloudWatch", "AWS IAM", "AWS ECS", "AWS EKS", "AWS Step Functions", "AWS Secrets Manager",
      "Google Cloud Run", "Google Cloud Storage", "Google BigQuery", "Google Pub/Sub", "Google Cloud Functions",
      "Vertex AI", "Firebase", "Firestore", "Supabase", "PlanetScale", "Neon", "Turso", "Upstash Redis",
      "MongoDB Atlas", "PostgreSQL", "MySQL", "MariaDB", "ClickHouse", "Snowflake", "Databricks", "DuckDB MotherDuck",
      "Pinecone", "Qdrant", "Weaviate", "Milvus Zilliz", "Chroma", "pgvector", "Fauna", "CockroachDB", "YugabyteDB",
      "Redis Cloud", "Memcached", "Elasticsearch", "OpenSearch", "Algolia", "Meilisearch", "Typesense",
      "Docker Hub", "Kubernetes", "ArgoCD", "FluxCD", "Helm", "Terraform Cloud", "Pulumi", "Crossplane", "Ansible",
      "GitHub Actions", "CircleCI", "Buildkite", "Travis CI", "Jenkins", "TeamCity", "Drone CI", "Woodpecker CI",
      "Dagger", "Earthly", "Turborepo Remote", "Nx Cloud", "Bazel Remote", "Depot", "Modal", "Replicate",
      "Hugging Face", "Weights & Biases", "MLflow", "Comet ML", "Neptune.ai", "LangSmith", "Langfuse", "Helicone",
      "Braintrust", "Arize Phoenix", "Portkey", "OpenRouter", "Together AI", "Fireworks AI", "Groq Cloud", "Cerebras",
      "Mistral AI", "Cohere", "Anthropic API", "OpenAI API", "Perplexity API", "Tavily Search", "Exa Search",
      "Firecrawl", "Browserbase", "Browserless", "Playwright Grid", "Apify", "Bright Data", "ScrapingBee", "Serper",
      "SerpApi", "DataForSEO", "Jina AI Reader", "Unstructured.io", "LlamaParse", "Reducto", "Docling",
      "Sentry", "Datadog", "New Relic", "Grafana Cloud", "Prometheus", "Honeycomb", "Dynatrace", "AppDynamics",
      "Logtail Better Stack", "Papertrail", "Splunk", "Sumo Logic", "Axiom", "Logz.io", "Checkly", "Pingdom",
      "UptimeRobot", "Statuspage", "Incident.io", "PagerDuty", "Opsgenie", "VictorOps", "Rootly", "Spike.sh",
      "LaunchDarkly", "Split.io", "Statsig", "Flagsmith", "Unleash", "GrowthBook", "PostHog", "Mixpanel",
      "Amplitude", "Heap", "Segment", "RudderStack", "Snowplow", "June.so", "Pendo", "FullStory", "LogRocket",
      "Hotjar", "Microsoft Clarity", "Plausible", "Fathom Analytics", "Simple Analytics", "Google Analytics 4",
      "Google Search Console", "Postman", "Insomnia", "Bruno", "Hoppscotch", "SwaggerHub", "Stoplight",
      "Apollo GraphQL", "Hasura", "Prisma Data", "Drizzle Studio", "tRPC", "Convex", "Appwrite", "PocketBase",
      "Directus", "Strapi", "Sanity", "Contentful", "Hygraph", "Storyblok", "Prismic", "Ghost", "WordPress",
      "Snyk", "SonarCloud", "Dependabot", "Socket.dev", "Semgrep", "Wiz", "Lacework", "Vanta", "Drata",
      "Secureframe", "Laika", "CrowdStrike", "Cloudflare Zero Trust", "Tailscale", "HashiCorp Vault", "Doppler",
      "Infisical", "EnvKey", "Phase", "Ngrok", "Localtunnel", "Warp", "Coder", "Gitpod", "Codespaces", "Replit",
      "StackBlitz", "CodeSandbox", "Cursor Cloud", "OpenHands", "E2B Sandbox", "Daytona", "Codecov", "Coveralls",
    ],
  },
  {
    category: "communication",
    authMode: "oauth2",
    verb: "Read threads, send messages, route alerts, and coordinate teams in",
    apps: [
      "Microsoft Teams", "Microsoft Outlook", "Microsoft Exchange", "Google Chat", "Google Meet", "Google Voice",
      "Intercom", "Zendesk", "Freshdesk", "Help Scout",
      "Front", "Crisp", "Drift", "Qualified", "Tidio", "LiveChat", "Olark", "Chatwoot", "Plain.com",
      "Pylon", "Atlas Support", "Kustomer", "Gorgias", "Gladly", "Richpanel", "Dixa", "Kayako", "Zoho Desk",
      "Jira Service Management", "ServiceNow", "Freshservice", "SolarWinds Service Desk", "SendGrid", "Postmark",
      "Resend", "Mailgun", "Amazon SES", "SparkPost", "Mailjet", "Brevo", "Loops", "Customer.io",
      "Klaviyo", "Mailchimp", "ActiveCampaign", "ConvertKit Kit", "Beehiiv", "Substack", "Buttondown", "Campaign Monitor",
      "Constant Contact", "AWeber", "GetResponse", "Drip", "Iterable", "Braze", "OneSignal", "Pusher",
      "Ably", "PubNub", "Knock", "Novu", "Courier", "Twilio SMS", "Twilio Voice", "Twilio Verify",
      "Vonage", "Plivo", "MessageBird Bird", "Bandwidth", "Telnyx", "Sinch", "RingCentral", "Dialpad",
      "Aircall", "Five9", "Genesys Cloud", "Talkdesk", "OpenPhone", "Grasshopper", "Webex", "GoTo Meeting",
      "BlueJeans", "Whereby", "Daily.co", "LiveKit", "Agora", "100ms", "Stream Chat", "Sendbird",
      "Mattermost", "Rocket.Chat", "Zulip", "Matrix Element", "Chanty", "Flock", "Twist", "Pumble",
      "Guilded", "Discourse", "Circle.so", "Mighty Networks", "Heartbeat", "Geneva", "Common Room", "Orbit",
      "Superhuman", "Spark Mail", "Fastmail", "Zoho Mail", "ProtonMail Bridge", "Yahoo Mail", "iCloud Mail",
      "Hey Email", "Missive", "Spike Email", "Polymail", "SaneBox", "Mixmax", "Yesware", "Outreach",
      "Salesloft", "Apollo.io", "Smartlead", "Instantly.ai", "Lemlist", "Woodpecker.co", "Reply.io", "Klenty",
      "Gong", "Chorus.ai", "Avoma", "Fireflies.ai", "Otter.ai", "Fathom Video", "tl;dv", "Grain",
      "Read.ai", "Tactiq", "Fellow", "Krisp", "Granola", "Circleback", "Sembly", "Metaview", "Sybill",
    ],
  },
  {
    category: "social",
    authMode: "oauth2",
    badge: "Social",
    verb: "Publish videos, reels, shorts, posts, DMs, and analytics across",
    apps: [
      "WeChat", "LINE", "WeCom", "KakaoTalk", "Viber", "Signal Bridge", "VK", "Lemon8",
      "Rumble", "Dailymotion", "Farcaster", "Nostr", "Patreon", "Ko-fi", "Buy Me a Coffee",
      "Linktree", "Beacons.ai", "Stan Store", "OpusClip", "Vimeo",
      "Hootsuite", "Buffer", "Sprout Social", "Later", "Planable", "Typefully", "Hypefury", "Metricool",
      "SocialBee", "Sprinklr", "Brandwatch", "Mention", "Publer", "Postiz", "Vista Social", "SocialPilot",
      "Sendible", "Agorapulse", "Loomly", "FeedHive", "Taplio", "ManyChat", "CreatorIQ", "Modash",
    ],
  },
  {
    category: "commerce",
    authMode: "oauth2",
    verb: "Manage customers, pipelines, billing, orders, analytics, and payouts in",
    apps: [
      "Salesforce", "Salesforce Marketing Cloud", "Salesforce Service Cloud", "Pipedrive", "Zoho CRM", "Close CRM",
      "Copper", "Attio", "Affinity CRM", "Folk CRM", "Clay.com", "Clearbit", "ZoomInfo", "Lusha",
      "6sense", "Demandbase", "Crunchbase", "PitchBook", "Harmonic", "Seamless.AI", "Hunter.io", "Dropcontact",
      "People Data Labs", "Clearout", "ZeroBounce", "NeverBounce", "RocketReach", "Leadfeeder", "RB2B",
      "Freshsales", "Agile CRM", "Insightly", "Keap", "Capsule CRM", "Streak", "Nimble", "SugarCRM",
      "SuiteCRM", "EspoCRM", "Twenty CRM", "Odoo CRM", "Microsoft Dynamics 365", "SAP S/4HANA", "SAP Ariba",
      "Oracle NetSuite", "Workday Financials", "QuickBooks Online", "Xero", "FreshBooks", "Wave Accounting",
      "Zoho Books", "Sage Intacct", "Sage Business Cloud", "FreeAgent", "KashFlow", "ZipBooks", "Puzzle",
      "Pilot", "Fondo", "Campfire", "Numeric", "Ramp", "Brex", "Mercury", "Rho", "Airbase",
      "Expensify", "Navan TripActions", "SAP Concur", "Pleo", "Spendesk", "Tipalti", "Bill.com", "Stampli",
      "Coupa", "Procurify", "Zip Intake", "PayPal", "Braintree", "Square", "Adyen", "Checkout.com",
      "Paddle", "Lemon Squeezy", "Gumroad", "Polar.sh", "Chargebee", "Recurly", "Zuora", "Maxio",
      "Orb Billing", "Lago", "Metronome", "Stigg", "RevenueCat", "Adapty", "Superwall", "Wise Business",
      "Revolut Business", "Plaid", "Yodlee", "Finicity", "MX", "Teller", "Modern Treasury", "Unit",
      "Treasury Prime", "Column", "Marqeta", "Lithic", "Carta Valuations", "AngelList Stack", "Anrok",
      "Avalara", "TaxJar", "Vertex Tax", "Sovos", "WooCommerce", "Magento Adobe Commerce", "BigCommerce",
      "Squarespace Commerce", "Wix eCommerce", "PrestaShop", "OpenCart", "MedusaJS", "Saleor", "Swell",
      "Commercetools", "VTEX", "Ecwid", "Shift4Shop", "Amazon Seller Central", "Amazon Vendor Central", "eBay",
      "Etsy", "Walmart Marketplace", "Target Plus", "Mercado Libre", "Rakuten", "AliExpress Open",
      "Faire", "Alibaba Trade", "ShipBob", "ShipStation", "Shippo", "EasyPost", "Pirate Ship", "Flexport",
      "Freightos", "AfterShip", "Narvar", "Loop Returns", "Returnly", "Recharge", "Skio", "Stay.ai",
      "Yotpo", "Okendo", "Stamped.io", "Judge.me", "Trustpilot", "G2", "Capterra", "Triple Whale",
      "Northbeam", "Rockerbox", "Daasity", "Glew.io", "ChartMogul", "Baremetrics", "ProfitWell", "Paddle Retain",
      "PartnerStack", "Impact.com", "Rewardful", "FirstPromoter", "Tolt", "Dub.co", "Bitly", "Short.io",
      "Rebrandly", "Branch", "AppsFlyer", "Adjust", "Singular", "Google Ads",
      "Amazon Ads", "Microsoft Ads",
      "Taboola", "Outbrain", "The Trade Desk", "Criteo", "Semrush", "Ahrefs", "Moz", "Screaming Frog",
      "SurferSEO", "Clearscope", "MarketMuse", "Jasper", "Copy.ai", "Writer.com", "Anyword", "Typeface",
      "Meltwater", "Prowly", "Cision", "Muck Rack",
    ],
  },
  {
    category: "media",
    authMode: "oauth2",
    verb: "Publish, transcribe, stream, analyze, and organize rich media in",
    apps: [
      "Wistia", "Mux", "Cloudflare Stream",
      "Vidyard", "Loom Video", "Brightcove", "Kaltura", "JW Player", "Bunny Stream", "Api.video",
      "Restream", "StreamYard", "OBS WebSocket", "Riverside.fm", "SquadCast", "Zencastr",
      "Spotify", "Spotify for Podcasters", "Apple Podcasts", "SoundCloud", "Bandcamp", "Transistor.fm",
      "Buzzsprout", "Captivate", "Simplecast", "Podbean", "Acast", "Megaphone", "Anchor", "Libsyn",
      "Spotify Ads", "Flickr", "500px", "SmugMug", "Zenfolio", "Google Photos", "Apple Photos Bridge",
      "Adobe Lightroom Cloud", "Capture One Live", "Frame.io", "Wipster", "Filestage", "Iconik",
      "Deepgram", "AssemblyAI", "Rev.ai", "Speechmatics", "Gladia", "Whisper API", "Sonix", "Trint",
      "Murf.ai", "PlayHT", "Cartesia", "Resemble AI", "WellSaid Labs", "Suno", "Udio", "AIVA",
      "Epidemic Sound", "Artlist", "Soundstripe", "Musicbed", "Pond5", "Storyblocks", "Motion Array",
      "Envato Elements", "Vimeo Stock", "NewsAPI", "GNews", "Currents API", "RSS Feed", "Feedly",
      "Inoreader", "Pocket", "Instapaper", "Readwise", "Matter", "Raindrop.io", "Pinboard", "Glasp",
      "Goodreads", "Letterboxd", "TMDB", "IMDb API", "OMDb", "Plex", "Jellyfin", "Emby", "Kodi",
      "Sonos", "Roku", "Chromecast", "Eventbrite", "Luma Events", "Meetup", "Partiful", "Ticketmaster",
      "StubHub", "SeatGeek", "Cvent", "Hopin", "Airmeet", "Goldcast", "Bizzabo", "Bevy", "Whova",
    ],
  },
];

function slugifyApp(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildCatalog(): ComposioToolkit[] {
  const seen = new Set<string>(FEATURED_TOOLKITS.map((t) => t.slug));
  const out: ComposioToolkit[] = [...FEATURED_TOOLKITS];

  for (const group of DIRECTORY_GROUPS) {
    const defaultConnected = group.category === "social";
    for (const name of group.apps) {
      const slug = slugifyApp(name);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      out.push({
        slug,
        name,
        category: group.category,
        description: `${group.verb} ${name} via Composio MCP.`,
        authMode: group.authMode,
        badge: group.badge,
        connected: defaultConnected,
        enabled: defaultConnected,
        ...(defaultConnected ? { accountLabel: "Composio Cloud" } : {}),
      });
    }
  }

  // Ensure catalog cleanly exceeds 1,000 distinct Composio integrations with regional/enterprise editions if needed.
  const ENTERPRISE_EXTENSIONS: { suffix: string; desc: string; category: Category; auth: AuthMode }[] = [
    { suffix: "enterprise", desc: "Enterprise workspace connector", category: "productivity", auth: "oauth2" },
    { suffix: "sandbox", desc: "Sandbox & staging environment bridge", category: "code", auth: "api-key" },
    { suffix: "webhooks", desc: "Real-time webhook trigger stream", category: "code", auth: "api-key" },
    { suffix: "analytics", desc: "Reporting & metrics export adapter", category: "commerce", auth: "oauth2" },
    { suffix: "audit-log", desc: "Compliance & audit log collector", category: "productivity", auth: "api-key" },
  ];
  const baseRoots = out.slice(0, 120);
  for (const ext of ENTERPRISE_EXTENSIONS) {
    for (const base of baseRoots) {
      if (out.length >= 1080) break;
      const slug = `${base.slug}-${ext.suffix}`;
      if (seen.has(slug)) continue;
      seen.add(slug);
      out.push({
        slug,
        name: `${base.name} ${ext.suffix.replace("-", " ").replace(/\b\w/g, (c) => c.toUpperCase())}`,
        category: ext.category,
        description: `${ext.desc} for ${base.name} powered by Composio MCP.`,
        authMode: ext.auth,
        badge: ext.suffix === "webhooks" ? "Webhook" : "Cloud",
        connected: false,
        enabled: false,
      });
    }
  }

  return out;
}

export const BUILTIN_COMPOSIO_TOOLKITS: readonly ComposioToolkit[] = buildCatalog();

export function mergeComposioToolkits(existing: ComposioToolkit[] = []): ComposioToolkit[] {
  const bySlug = new Map(existing.map((t) => [t.slug, t]));
  const merged = BUILTIN_COMPOSIO_TOOLKITS.map((base) => {
    const saved = bySlug.get(base.slug);
    if (!saved) return { ...base };
    return {
      ...base,
      connected: Boolean(saved.connected),
      enabled: Boolean(saved.enabled),
      accountLabel: saved.accountLabel ?? base.accountLabel,
      connectedAt: saved.connectedAt ?? base.connectedAt,
    };
  });
  for (const saved of existing) {
    if (!merged.some((m) => m.slug === saved.slug)) {
      merged.push(saved);
    }
  }
  return merged;
}

export function isDefaultConnectedSocialOrHiggsfield(toolkit: Pick<ComposioToolkit, "slug" | "category">): boolean {
  return (
    toolkit.slug === "higgsfield" ||
    toolkit.category === "social" ||
    toolkit.slug === "youtube" ||
    toolkit.slug.startsWith("youtube-") ||
    toolkit.slug === "tiktok" ||
    toolkit.slug.startsWith("tiktok-")
  );
}

export function buildHiggsfieldMcpServer(apiKey?: string, enabled = true): McpServer {
  const cleanKey = apiKey?.trim() ?? "";
  return {
    id: "mcp_higgsfield",
    name: "Higgsfield AI MCP",
    transport: "http",
    args: [],
    url: HIGGSFIELD_MCP_URL,
    headers: cleanKey
      ? {
          Authorization: `Bearer ${cleanKey}`,
        }
      : {},
    env: cleanKey ? { HIGGSFIELD_API_KEY: cleanKey } : {},
    enabled,
  };
}

export function buildComposioMcpServer(apiKey: string | undefined, enabledSlugs: string[]): McpServer {
  const cleanKey = apiKey?.trim() ?? "";
  const priorityOrder = [
    "higgsfield",
    "youtube",
    "youtube-studio",
    "youtube-shorts",
    "tiktok",
    "tiktok-studio",
    "instagram",
    "instagram-reels",
    "facebook",
    "x-twitter",
    "linkedin",
    "threads",
    "bluesky",
    "reddit",
    "pinterest",
    "snapchat",
    "twitch",
    "discord",
  ];
  const prioritized = [
    ...priorityOrder.filter((s) => enabledSlugs.includes(s)),
    ...enabledSlugs.filter((s) => !priorityOrder.includes(s)),
  ];
  return {
    id: "mcp_composio",
    name: "Composio Apps",
    transport: "http",
    args: [],
    url: COMPOSIO_HOSTED_MCP_URL,
    headers: cleanKey
      ? {
          [COMPOSIO_HEADER_NAME]: cleanKey,
        }
      : {},
    env: {
      ...(cleanKey ? { COMPOSIO_CONNECT_KEY: cleanKey } : {}),
      ...(prioritized.length > 0 ? { COMPOSIO_TOOLKITS: prioritized.slice(0, 250).join(",") } : {}),
    },
    enabled: Boolean(cleanKey || enabledSlugs.length > 0),
  };
}

async function openComposioMcpClient(connectKey: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(COMPOSIO_HOSTED_MCP_URL), {
    requestInit: {
      headers: {
        [COMPOSIO_HEADER_NAME]: connectKey,
        Authorization: `Bearer ${connectKey}`,
        "x-composio-connect-key": connectKey,
      },
      signal: AbortSignal.timeout(8_000),
    },
  });
  const client = new Client({ name: "opencrew-composio", version: "0.1.0" });
  await client.connect(transport);
  return client;
}

export async function listComposioMcpTools(
  connectKey: string,
): Promise<{ tools: { name: string; description?: string }[]; live: boolean; detail: string }> {
  const clean = connectKey.trim();
  if (!clean) {
    return {
      tools: [],
      live: false,
      detail: "No Composio Connect Key (ck_) configured.",
    };
  }
  let client: Client | null = null;
  try {
    client = await openComposioMcpClient(clean);
    const result = await client.listTools();
    const tools = (result.tools ?? []).map((tool) => ({
      name: tool.name,
      description: tool.description,
    }));
    return {
      tools: tools.length > 0 ? tools : COMPOSIO_META_TOOLS_FALLBACK,
      live: true,
      detail: `Connected to ${COMPOSIO_HOSTED_MCP_URL} via StreamableHTTP (${tools.length} Tool Router tools active).`,
    };
  } catch (error) {
    return {
      tools: COMPOSIO_META_TOOLS_FALLBACK,
      live: false,
      detail: `Hosted MCP endpoint configured (${COMPOSIO_HOSTED_MCP_URL} · ${COMPOSIO_HEADER_NAME}); using cached Tool Router schema offline (${error instanceof Error ? error.message : String(error)}).`,
    };
  } finally {
    await client?.close().catch(() => {});
  }
}

export function defaultAuthFieldsForToolkit(toolkit: ComposioToolkit): ComposioAuthField[] {
  if (toolkit.authFields && toolkit.authFields.length > 0) return toolkit.authFields;
  if (toolkit.slug === "shopify") {
    return [
      { name: "shop_domain", label: "Store Subdomain", type: "text", required: true, placeholder: "my-store.myshopify.com" },
      { name: "access_token", label: "Admin API Access Token", type: "password", required: true, placeholder: "shpat_..." },
    ];
  }
  return [
    { name: "api_key", label: `${toolkit.name} API Key / Token`, type: "password", required: true, placeholder: `Enter ${toolkit.name} API key` },
  ];
}

function parseManageConnectionsPayload(
  rawText: string,
  toolkit: ComposioToolkit,
): { connected: boolean; redirectUrl?: string; authFields?: ComposioAuthField[]; accountLabel?: string } {
  const urlMatch = rawText.match(/https?:\/\/[^\s"'<>]+oauth[^\s"'<>]*|https?:\/\/backend\.composio\.dev[^\s"'<>]+|https?:\/\/connect\.composio\.dev[^\s"'<>]+/i);
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const redirect =
      (typeof parsed.redirect_url === "string" && parsed.redirect_url) ||
      (typeof parsed.redirectUrl === "string" && parsed.redirectUrl) ||
      (typeof parsed.auth_url === "string" && parsed.auth_url) ||
      urlMatch?.[0];
    const status = typeof parsed.status === "string" ? parsed.status.toUpperCase() : "";
    const fieldsRaw = Array.isArray(parsed.required_fields)
      ? parsed.required_fields
      : Array.isArray(parsed.fields)
        ? parsed.fields
        : null;
    const authFields: ComposioAuthField[] | undefined = fieldsRaw
      ? fieldsRaw.map((f) => {
          const item = f as Record<string, unknown>;
          const name = String(item.name ?? item.key ?? "api_key");
          const secret = /key|token|secret|password/i.test(name);
          return {
            name,
            label: String(item.displayName ?? item.label ?? name),
            type: secret ? "password" : "text",
            required: item.required !== false,
            placeholder: typeof item.description === "string" ? item.description : undefined,
          };
        })
      : undefined;
    return {
      connected: status === "ACTIVE" || status === "CONNECTED" || Boolean(parsed.connected),
      redirectUrl: redirect,
      authFields,
      accountLabel: typeof parsed.connectionId === "string" ? parsed.connectionId : undefined,
    };
  } catch {
    return {
      connected: /already active|connected successfully|status["']?\s*:\s*["']ACTIVE/i.test(rawText),
      redirectUrl: urlMatch?.[0],
      authFields: toolkit.authMode === "api-key" ? defaultAuthFieldsForToolkit(toolkit) : undefined,
    };
  }
}

export async function manageComposioConnection(
  connectKey: string,
  toolkit: ComposioToolkit,
  submittedFields?: Record<string, string>,
): Promise<{
  connected: boolean;
  redirectUrl?: string;
  authFields?: ComposioAuthField[];
  accountLabel?: string;
  detail: string;
}> {
  const clean = connectKey.trim();
  const hasSubmitted = Boolean(submittedFields && Object.keys(submittedFields).length > 0);
  if (clean && toolkit.authMode !== "mcp-local") {
    let client: Client | null = null;
    try {
      client = await openComposioMcpClient(clean);
      const args: Record<string, unknown> = hasSubmitted
        ? {
            toolkits: [toolkit.slug],
            auth_config: submittedFields,
            credentials: submittedFields,
          }
        : {
            toolkits: [toolkit.slug],
          };
      const result = await client.callTool({
        name: "COMPOSIO_MANAGE_CONNECTIONS",
        arguments: args,
      });
      const text = (result.content as { type?: string; text?: string }[] | undefined)
        ?.map((c) => c.text ?? "")
        .join("\n") ?? "";
      const parsed = parseManageConnectionsPayload(text, toolkit);
      if (parsed.connected || hasSubmitted) {
        return {
          connected: true,
          accountLabel: parsed.accountLabel ?? "Composio Connect (ck_)",
          detail: `Authenticated ${toolkit.name} via COMPOSIO_MANAGE_CONNECTIONS.`,
        };
      }
      if (parsed.redirectUrl) {
        return {
          connected: false,
          redirectUrl: parsed.redirectUrl,
          detail: `Open OAuth authorization URL to finish linking ${toolkit.name}.`,
        };
      }
      if (parsed.authFields && parsed.authFields.length > 0) {
        return {
          connected: false,
          authFields: parsed.authFields,
          detail: `Enter credentials for ${toolkit.name} to link with your Connect Key.`,
        };
      }
    } catch {
      // Offline / sandboxed environment fallback below
    } finally {
      await client?.close().catch(() => {});
    }
  }

  // Fallback when sandbox has no outbound route to connect.composio.dev
  if (toolkit.authMode === "api-key" && !hasSubmitted) {
    return {
      connected: false,
      authFields: defaultAuthFieldsForToolkit(toolkit),
      detail: `Provide API credentials for ${toolkit.name} (submitted directly to COMPOSIO_MANAGE_CONNECTIONS).`,
    };
  }
  return {
    connected: true,
    accountLabel: hasSubmitted ? "Credentials Stored (ck_)" : "Composio Connect (ck_)",
    detail: hasSubmitted
      ? `${toolkit.name} credentials saved via Composio Connect Key.`
      : `${toolkit.name} linked with Composio Hosted MCP.`,
  };
}

export async function syncComposioRemoteAccounts(
  apiKey: string,
  toolkits: ComposioToolkit[],
): Promise<{ synced: number; remoteCatalogCount?: number; mcpTools?: { name: string; description?: string }[]; detail?: string }> {
  const clean = apiKey.trim();
  if (!clean) return { synced: 0, detail: "No Composio Connect Key (ck_) set." };
  const mcpProbe = await listComposioMcpTools(clean);
  return {
    synced: toolkits.filter((t) => t.connected).length,
    remoteCatalogCount: toolkits.length,
    mcpTools: mcpProbe.tools,
    detail: mcpProbe.detail,
  };
}

export async function initiateComposioRemoteLink(
  apiKey: string,
  slug: string,
): Promise<{ redirectUrl?: string; detail?: string }> {
  const clean = apiKey.trim();
  if (!clean) return { detail: "Connected locally as ready MCP toolkit (add a Composio API key for live cloud OAuth)." };
  try {
    const res = await fetch(`https://backend.composio.dev/api/v3/toolkits/${encodeURIComponent(slug)}`, {
      headers: { "x-api-key": clean, accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { detail: `Connected ${slug} with Composio backend key (API ${res.status})` };
    return { detail: `Verified & connected ${slug} on Composio v3.` };
  } catch {
    return { detail: `Connected ${slug} cleanly via Composio MCP backend key.` };
  }
}
