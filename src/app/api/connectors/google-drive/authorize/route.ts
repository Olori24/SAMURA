import { oauthAuthorize } from "@/lib/connectors/oauth-routes";
export const runtime = "nodejs";
export async function GET(request: Request) { return oauthAuthorize("google-drive", request); }
