export type ConnectorStatus = "available" | "setup_required";

export type ConnectorDefinition = {
  id: string;
  name: string;
  category: "productivity" | "developer" | "utility";
  description: string;
  status: ConnectorStatus;
  auth: "none" | "oauth" | "token";
  scopes: string[];
  actions: string[];
};

export const connectorRegistry: ConnectorDefinition[] = [
  {
    id: "text-tools",
    name: "Text tools",
    category: "utility",
    description: "Analyze text and safely format JSON directly inside SAMURA. No external account required.",
    status: "available",
    auth: "none",
    scopes: ["process submitted text only"],
    actions: ["word_count", "character_count", "format_json", "extract_urls", "extract_emails", "slugify", "sha256"],
  },
  {
    id: "github",
    name: "GitHub",
    category: "developer",
    description: "Connect GitHub, inspect repositories your account can access, and use the AI engineering workspace to generate reviewed changes. Publishing requires effective repository write permission and your explicit approval; SAMURA creates a new branch and draft pull request.",
    status: "setup_required",
    auth: "oauth",
    scopes: ["read:user", "user:email", "repo"],
    actions: ["view_profile", "list_authorized_repositories", "inspect_repository", "generate_reviewed_patch", "publish_approved_draft_pull_request"],
  },
  {
    id: "vercel",
    name: "Vercel",
    category: "developer",
    description: "Install SAMURA on your Vercel account or team with read-only access to projects, deployments and team details. You choose the account and projects on Vercel; no token to paste, and SAMURA cannot deploy or change anything.",
    status: "setup_required",
    auth: "oauth",
    scopes: ["project (Read)", "deployment (Read)", "team (Read)", "user (Read)"],
    actions: ["view_profile", "view_team", "list_projects", "list_deployments", "disconnect"],
  },
  {
    id: "mcp",
    name: "MCP servers",
    category: "developer",
    description: "Connect any public HTTPS Model Context Protocol server: list its tools and call them from SAMURA. Your token is used for the request only and is not stored.",
    status: "available",
    auth: "token",
    scopes: ["MCP server URL you provide", "optional bearer token, request-only, never stored"],
    actions: ["list_tools", "call_tool"],
  },
  {
    id: "google-drive",
    name: "Google Drive",
    category: "productivity",
    description: "Connect Google Drive with the non-sensitive drive.file scope: SAMURA sees only files it creates or you open with it. Whole-Drive search is not requested.",
    status: "setup_required",
    auth: "oauth",
    scopes: ["drive.file"],
    actions: ["list_accessible_files", "disconnect"],
  },
  {
    id: "slack",
    name: "Slack",
    category: "productivity",
    description: "Connect Slack with your own user token to search messages you can already see. SAMURA never posts as you.",
    status: "setup_required",
    auth: "oauth",
    scopes: ["search:read"],
    actions: ["search_messages", "disconnect"],
  },
];

export function getConnector(id: string) {
  return connectorRegistry.find((connector) => connector.id === id);
}

export function getConnectorRegistry() {
  const githubConfigured = Boolean(
    process.env.GITHUB_CLIENT_ID &&
    process.env.GITHUB_CLIENT_SECRET &&
    process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY &&
    process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY.length >= 32
  );
  const encryptionReady = Boolean(process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY && process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY.length >= 32);
  const driveConfigured = encryptionReady && Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  const slackConfigured = encryptionReady && Boolean(process.env.SLACK_CLIENT_ID && process.env.SLACK_CLIENT_SECRET);
  const vercelConfigured = encryptionReady && (
    Boolean(process.env.VERCEL_INTEGRATION_CLIENT_ID && process.env.VERCEL_INTEGRATION_CLIENT_SECRET && process.env.VERCEL_INTEGRATION_SLUG)
    || Boolean(process.env.VERCEL_CLIENT_ID && process.env.VERCEL_CLIENT_SECRET)
  );
  const availability: Record<string, boolean> = {
    github: githubConfigured, vercel: vercelConfigured,
    "google-drive": driveConfigured, slack: slackConfigured,
  };
  return connectorRegistry.map((connector) => connector.id in availability
    ? { ...connector, status: availability[connector.id] ? "available" as const : "setup_required" as const }
    : connector);
}
