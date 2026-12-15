import { oauthCallback } from "@/lib/connectors/oauth-routes";
export const runtime = "nodejs";
export async function GET(request: Request) { return oauthCallback("google-drive", request); }
