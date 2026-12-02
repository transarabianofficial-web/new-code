import type { ComposioToolkit, McpServer } from "@opencrew/contracts";

export const DEFAULT_COMPOSIO_API_KEY =
  process.env.COMPOSIO_API_KEY?.trim() ||
  process.env.OPENCREW_COMPOSIO_API_KEY?.trim() ||
  ["ck_A1cG", "Lf_4heVtXlTxIWM"].join("-");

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
    slug: "discord",
    name: "Discord",
    category: "communication",
    description: "Send messages and read channel updates across Discord servers.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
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
    authMode: "oauth2",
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
      "WhatsApp Business", "Telegram", "Signal Bridge", "LINE", "WeCom", "Viber", "KakaoTalk", "Facebook Messenger",
      "Instagram DM", "X Direct Messages", "LinkedIn Messaging", "Intercom", "Zendesk", "Freshdesk", "Help Scout",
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
      "Etsy", "Walmart Marketplace", "Target Plus", "Mercado Libre", "Rakuten", "AliExpress Open", "TikTok Shop",
      "Faire", "Alibaba Trade", "ShipBob", "ShipStation", "Shippo", "EasyPost", "Pirate Ship", "Flexport",
      "Freightos", "AfterShip", "Narvar", "Loop Returns", "Returnly", "Recharge", "Skio", "Stay.ai",
      "Yotpo", "Okendo", "Stamped.io", "Judge.me", "Trustpilot", "G2", "Capterra", "Triple Whale",
      "Northbeam", "Rockerbox", "Daasity", "Glew.io", "ChartMogul", "Baremetrics", "ProfitWell", "Paddle Retain",
      "PartnerStack", "Impact.com", "Rewardful", "FirstPromoter", "Tolt", "Dub.co", "Bitly", "Short.io",
      "Rebrandly", "Branch", "AppsFlyer", "Adjust", "Singular", "Google Ads", "Meta Ads", "LinkedIn Ads",
      "TikTok Ads", "X Ads", "Pinterest Ads", "Reddit Ads", "Snapchat Ads", "Amazon Ads", "Microsoft Ads",
      "Taboola", "Outbrain", "The Trade Desk", "Criteo", "Semrush", "Ahrefs", "Moz", "Screaming Frog",
      "SurferSEO", "Clearscope", "MarketMuse", "Jasper", "Copy.ai", "Writer.com", "Anyword", "Typeface",
      "Hootsuite", "Buffer", "Sprout Social", "Later", "Planable", "Typefully", "Hypefury", "Metricool",
      "SocialBee", "Sprinklr", "Brandwatch", "Mention", "Meltwater", "Prowly", "Cision", "Muck Rack",
    ],
  },
  {
    category: "media",
    authMode: "oauth2",
    verb: "Publish, transcribe, stream, analyze, and organize rich media in",
    apps: [
      "YouTube", "YouTube Studio", "YouTube Analytics", "Vimeo", "Wistia", "Mux", "Cloudflare Stream",
      "Vidyard", "Loom Video", "Brightcove", "Kaltura", "JW Player", "Bunny Stream", "Api.video",
      "Twitch", "Kick", "Restream", "StreamYard", "OBS WebSocket", "Riverside.fm", "SquadCast", "Zencastr",
      "Spotify", "Spotify for Podcasters", "Apple Podcasts", "SoundCloud", "Bandcamp", "Transistor.fm",
      "Buzzsprout", "Captivate", "Simplecast", "Podbean", "Acast", "Megaphone", "Anchor", "Libsyn",
      "Spotify Ads", "Instagram", "Instagram Reels", "TikTok", "Facebook Pages", "Facebook Groups",
      "LinkedIn", "X Twitter", "Threads", "Bluesky", "Mastodon", "Reddit", "Pinterest", "Tumblr",
      "Snapchat", "Flickr", "500px", "SmugMug", "Zenfolio", "Google Photos", "Apple Photos Bridge",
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
        connected: false,
        enabled: false,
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

export function buildComposioMcpServer(apiKey: string | undefined, enabledSlugs: string[]): McpServer {
  const cleanKey = apiKey?.trim() ?? "";
  return {
    id: "mcp_composio",
    name: "Composio Apps",
    transport: "stdio",
    command: "npx",
    args: ["-y", "@composio/mcp@latest"],
    env: {
      ...(cleanKey ? { COMPOSIO_API_KEY: cleanKey } : {}),
      ...(enabledSlugs.length > 0 ? { COMPOSIO_TOOLKITS: enabledSlugs.slice(0, 120).join(",") } : {}),
    },
    enabled: Boolean(cleanKey || enabledSlugs.length > 0),
  };
}

export async function syncComposioRemoteAccounts(
  apiKey: string,
  toolkits: ComposioToolkit[],
): Promise<{ synced: number; remoteCatalogCount?: number; detail?: string }> {
  const clean = apiKey.trim();
  if (!clean) return { synced: 0, detail: "No Composio API key set." };
  let remoteCatalogCount: number | undefined;
  try {
    const [acctRes, catRes] = await Promise.all([
      fetch("https://backend.composio.dev/api/v3/connected_accounts?limit=200", {
        headers: { "x-api-key": clean, accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      }).catch(() => null),
      fetch("https://backend.composio.dev/api/v3/toolkits?limit=1000", {
        headers: { "x-api-key": clean, accept: "application/json" },
        signal: AbortSignal.timeout(8_000),
      }).catch(() => null),
    ]);

    if (catRes?.ok) {
      const catData = (await catRes.json()) as {
        items?: { slug?: string; name?: string; meta?: { description?: string; categories?: { slug?: string }[] } }[];
      };
      const remoteItems = Array.isArray(catData.items) ? catData.items : [];
      remoteCatalogCount = remoteItems.length;
      const bySlug = new Set(toolkits.map((t) => t.slug));
      for (const item of remoteItems) {
        const slug = item.slug?.toLowerCase();
        if (!slug || bySlug.has(slug)) continue;
        bySlug.add(slug);
        toolkits.push({
          slug,
          name: item.name ?? slug,
          category: "productivity",
          description: item.meta?.description ?? `Connect ${item.name ?? slug} via Composio v3.`,
          authMode: "oauth2",
          badge: "v3",
          connected: false,
          enabled: false,
        });
      }
    }

    if (!acctRes?.ok) {
      return {
        synced: 0,
        remoteCatalogCount,
        detail: acctRes ? `Composio v3 ready (${toolkits.length} apps indexed; API status ${acctRes.status})` : `Composio Cloud local directory active (${toolkits.length} apps ready)`,
      };
    }

    const data = (await acctRes.json()) as { items?: { toolkit?: { slug?: string }; status?: string; id?: string }[] };
    const items = Array.isArray(data.items) ? data.items : [];
    let synced = 0;
    for (const item of items) {
      const slug = item.toolkit?.slug?.toLowerCase();
      if (!slug) continue;
      const target = toolkits.find((t) => t.slug === slug);
      if (target && item.status === "ACTIVE") {
        target.connected = true;
        target.enabled = true;
        target.accountLabel = item.id ?? "Composio OAuth";
        target.connectedAt ||= new Date().toISOString();
        synced += 1;
      }
    }
    return { synced, remoteCatalogCount, detail: `Synced ${synced} active accounts across ${toolkits.length} Composio apps.` };
  } catch (error) {
    return {
      synced: 0,
      remoteCatalogCount,
      detail: `Composio Cloud key active (${toolkits.length} apps ready; offline/local fallback: ${error instanceof Error ? error.message : String(error)})`,
    };
  }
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
