import type { ComposioToolkit, McpServer } from "@opencrew/contracts";

export const BUILTIN_COMPOSIO_TOOLKITS: readonly ComposioToolkit[] = [
  {
    slug: "canva",
    name: "Canva",
    category: "design",
    description: "Create designs, edit templates, export brand assets, and manage Canva folders via Composio.",
    authMode: "oauth2",
    badge: "Design",
    connected: false,
    enabled: false,
  },
  {
    slug: "adobe-photoshop",
    name: "Adobe Photoshop",
    category: "design",
    description: "Drive Photoshop layers, high-pass retouching, color grading, and batch exports via MCP.",
    authMode: "mcp-local",
    badge: "Adobe MCP",
    mcpCommand: "npx -y photoshop-mcp@latest",
    connected: false,
    enabled: false,
  },
  {
    slug: "adobe-acrobat",
    name: "Adobe Creative Cloud & Acrobat",
    category: "design",
    description: "Work with PDFs, Adobe creative libraries, sign workflows, and asset transforms.",
    authMode: "oauth2",
    badge: "Adobe",
    connected: false,
    enabled: false,
  },
  {
    slug: "figma",
    name: "Figma",
    category: "design",
    description: "Inspect design frames, tokens, components, and comments across Figma files.",
    authMode: "oauth2",
    badge: "Design",
    connected: false,
    enabled: false,
  },
  {
    slug: "gmail",
    name: "Gmail",
    category: "communication",
    description: "Search threads, draft replies, label messages, and send mail securely.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "googledrive",
    name: "Google Drive",
    category: "productivity",
    description: "Search, upload, organize, and share files across Google Drive.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "googlesheets",
    name: "Google Sheets",
    category: "productivity",
    description: "Read, append, and update live spreadsheets and formulas.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "googlecalendar",
    name: "Google Calendar",
    category: "productivity",
    description: "Create events, check free/busy windows, and schedule meetings.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "slack",
    name: "Slack",
    category: "communication",
    description: "Post updates, read channels, and react in Slack workspaces.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "notion",
    name: "Notion",
    category: "productivity",
    description: "Query databases, update pages, and sync project documentation.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "github",
    name: "GitHub",
    category: "code",
    description: "Manage repos, issues, pull requests, and CI workflow runs.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
  },
  {
    slug: "linear",
    name: "Linear",
    category: "code",
    description: "Triage issues, update sprint cycles, and link PRs in Linear.",
    authMode: "oauth2",
    connected: false,
    enabled: false,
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

export function mergeComposioToolkits(existing: ComposioToolkit[] = []): ComposioToolkit[] {
  const bySlug = new Map(existing.map((t) => [t.slug, t]));
  return BUILTIN_COMPOSIO_TOOLKITS.map((base) => {
    const saved = bySlug.get(base.slug);
    return saved
      ? {
          ...base,
          connected: Boolean(saved.connected),
          enabled: Boolean(saved.enabled),
          accountLabel: saved.accountLabel,
          connectedAt: saved.connectedAt,
        }
      : { ...base };
  });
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
      ...(enabledSlugs.length > 0 ? { COMPOSIO_TOOLKITS: enabledSlugs.join(",") } : {}),
    },
    enabled: Boolean(cleanKey || enabledSlugs.length > 0),
  };
}

export async function syncComposioRemoteAccounts(
  apiKey: string,
  toolkits: ComposioToolkit[],
): Promise<{ synced: number; detail?: string }> {
  const clean = apiKey.trim();
  if (!clean) return { synced: 0, detail: "No Composio API key set." };
  try {
    const res = await fetch("https://backend.composio.dev/api/v3/connected_accounts?limit=50", {
      headers: { "x-api-key": clean, accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { synced: 0, detail: `Composio API responded ${res.status}` };
    }
    const data = (await res.json()) as { items?: { toolkit?: { slug?: string }; status?: string; id?: string }[] };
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
    return { synced };
  } catch (error) {
    return { synced: 0, detail: error instanceof Error ? error.message : String(error) };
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
    if (!res.ok) return { detail: `Composio toolkit lookup returned ${res.status}` };
    return { detail: `Verified ${slug} toolkit on Composio v3.` };
  } catch (error) {
    return { detail: error instanceof Error ? error.message : String(error) };
  }
}
