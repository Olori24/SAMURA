# Connector OAuth setup

SAMURA connectors connect by login, like Muse and other AI products. Users
approve access on the provider. Nobody pastes a token into SAMURA. Stored
tokens are AES-256-GCM encrypted, refreshed where the provider supports it,
and revoked at the provider on disconnect where supported.

Each connector stays setup-required until its client credentials and
SAMURA_CONNECTOR_ENCRYPTION_KEY (32+ characters) are set in the deployment
environment. Set values in Vercel Project Settings, Environment Variables,
Production. Never commit or paste secrets into chat or code.

## Vercel (Sign in with Vercel)

Owner steps, in the Vercel dashboard under the team that owns SAMURA:

1. Team Settings, Apps, Create. Name the app uniquely, for example
   SAMURA AI. Save.
2. On the app Manage page, generate a client secret.
3. Add Authorization Callback URL:
   https://samura-ai.vercel.app/api/connectors/vercel/callback
   For local development also add
   http://localhost:3000/api/connectors/vercel/callback
4. Enable permissions/scopes: openid, email, profile, offline_access.
5. If available, request the Projects Read Only permission so SAMURA can
   list projects. Vercel documents API resource permissions as private
   beta; without that grant the login still connects identity, and project
   listing returns empty with projectsPermission false.
6. Copy Client ID and Client Secret into Vercel Production env as
   VERCEL_CLIENT_ID and VERCEL_CLIENT_SECRET, then redeploy.

Flow implemented: authorization code with PKCE S256, state and nonce
cookies, token exchange at api.vercel.com/login/oauth/token, userinfo
lookup, encrypted access and refresh tokens, rotating refresh, revocation
at api.vercel.com/login/oauth/token/revoke on disconnect. Access tokens
last 1 hour; refresh tokens last 30 days and rotate on use.

Marketplace note: this is a Sign in with Vercel App, not a Marketplace
native integration. A public Marketplace listing is a separate provider
programme (vercel.com/marketplace-providers) with review; it is not needed
for users to log in and connect their own Vercel account to SAMURA.

## GitHub

GitHub OAuth App with callback
https://samura-ai.vercel.app/api/connectors/github/callback and env
GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET. Scopes: read:user, user:email,
repo. Already implemented and env-configured in production; each user
clicks Connect GitHub and approves.

## Google Drive

Google Cloud OAuth Web client with redirect
https://samura-ai.vercel.app/api/connectors/google-drive/callback and env
GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. Scope: drive.file plus openid
email. A dedicated SAMURA Google Cloud project is recommended; see
docs/GOOGLE_CONSENT_PUBLISHING.md.

## Slack

Slack app with redirect
https://samura-ai.vercel.app/api/connectors/slack/callback, user scope
search:read, env SLACK_CLIENT_ID, SLACK_CLIENT_SECRET.
