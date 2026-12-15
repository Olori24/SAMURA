# Connector OAuth setup

SAMURA connectors connect by login, like Muse and other AI products. Users
approve access on the provider. Nobody pastes a token into SAMURA. Stored
tokens are AES-256-GCM encrypted, refreshed where the provider supports it,
and revoked at the provider on disconnect where supported.

Each connector stays setup-required until its client credentials and
SAMURA_CONNECTOR_ENCRYPTION_KEY (32+ characters) are set in the deployment
environment. Set values in Vercel Project Settings, Environment Variables,
Production. Never commit or paste secrets into chat or code.

## Vercel (Integrations Console integration, preferred)

This is a connectable-account integration created in the Vercel Integrations
Console. It is what gives SAMURA read access to a user's projects,
deployments and team. Sign in with Vercel alone only proves identity; its
API resource permissions are private beta, so it is kept only as a fallback
(see below). No Marketplace listing or provider programme approval is needed
for an unlisted integration users install from SAMURA.

Owner steps, signed in to Vercel as an owner of the team that will own the
integration:

1. Open the Integrations Console: Vercel dashboard, Integrations in the
   sidebar, Integrations Console, then Create.
   Direct path: https://vercel.com/dashboard/integrations/console
2. Fill the Create Integration form:
   - Name: SAMURA AI (must be unique)
   - URL Slug: samura-ai (must be unique; whatever slug is accepted goes
     into VERCEL_INTEGRATION_SLUG exactly)
   - Logo: upload a square SAMURA logo (the form rejects wrong sizes)
   - Short and long description: read-only project, deployment and team
     visibility inside SAMURA; SAMURA cannot deploy or change anything
   - Website: https://samura-ai.vercel.app
   - Documentation URL: https://samura-ai.vercel.app/studio/connect
   - Privacy Policy URL: https://samura-ai.vercel.app/privacy
   - EULA / Terms URL: https://samura-ai.vercel.app/terms
   - Support email: a monitored SAMURA address (it is publicly listed)
   - Category: Developer Tools (or closest available)
3. Settings section:
   - Redirect URL (exact, no trailing slash):
     https://samura-ai.vercel.app/api/connectors/vercel/callback
     For local testing the Console also accepts
     http://localhost:3000/api/connectors/vercel/callback
   - Webhook URL and Configuration URL: leave empty (not used)
4. API Scopes section, least privilege, read only:
   - Projects: Read
   - Deployments: Read
   - Teams: Read
   - Current User: Read
   - Integration Configuration: Read (optional; lets SAMURA read the
     installation itself. Do not grant Read/Write: SAMURA never uninstalls
     or modifies the installation)
   - Everything else: None. In particular no Project Environment
     Variables, no Domains, no Billing, no Drains, no write scopes.
5. Visibility: Unlisted (any Vercel user can install from the SAMURA
   connect link; no public Marketplace listing or review).
6. Integration Agreement: accept, then Create.
7. In the Console, Manage the integration and copy from Credentials /
   Access Details: Client (Integration) ID and Client (Integration) Secret.
8. Set in Vercel Production environment variables, then redeploy:
   VERCEL_INTEGRATION_CLIENT_ID, VERCEL_INTEGRATION_CLIENT_SECRET,
   VERCEL_INTEGRATION_SLUG (the slug from step 2).
9. Test: sign in to SAMURA, Studio, Connect, Connect Vercel. On Vercel pick
   a personal account or team and all or selected projects, approve, let
   Vercel show its completion page, then return to SAMURA Connect. Projects,
   recent deployments and team should list. Disconnect in SAMURA deletes
   SAMURA's stored token; also remove the integration under Vercel account
   or team Settings, Integrations to invalidate the grant at Vercel.

Flow implemented: SAMURA redirects to
https://vercel.com/integrations/<slug>/new?state=<random> with an httpOnly
state cookie. Vercel returns to the Redirect URL with code, configurationId,
teamId (team installs only), next and state. SAMURA validates state and the
SAMURA session, exchanges the code at POST
https://api.vercel.com/v2/oauth/access_token (client_id, client_secret,
code, redirect_uri), stores the long-lived installation token encrypted
with its installation/team/user ids, then redirects the browser to the
validated https://vercel.com `next` URL, which completes the installation.
Skipping `next` would cancel the install and invalidate the token, so do
not remove that redirect. Reads use GET /v2/user, GET /v2/teams/<teamId>,
GET /v9/projects and GET /v6/deployments, with ?teamId= on team installs.
There is no refresh token; the token stays valid until the user uninstalls
the integration, after which SAMURA reports needsReauthorization.
Installs started from the Vercel Marketplace without SAMURA state are
rejected by design: connecting starts from SAMURA Connect so the grant is
bound to the signed-in SAMURA user.

### Fallback: Sign in with Vercel

Only used when the integration env vars above are absent and
VERCEL_CLIENT_ID / VERCEL_CLIENT_SECRET are set instead. Owner steps: Team
Settings, Apps, Create; generate a client secret; Authorization Callback
URL https://samura-ai.vercel.app/api/connectors/vercel/callback; scopes
openid, email, profile, offline_access. Flow: authorization code with PKCE
S256, state and nonce cookies, token exchange at
api.vercel.com/login/oauth/token, userinfo lookup, encrypted access and
refresh tokens (1 hour / 30 day rotating), revocation at
api.vercel.com/login/oauth/token/revoke on disconnect. Project listing in
this mode needs the private-beta Projects permission and otherwise returns
empty with projectsPermission false.

## GitHub

GitHub OAuth App with callback
https://samura-ai.vercel.app/api/connectors/github/callback and env
GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET. Scopes: read:user, user:email,
repo. Already implemented and env-configured in production; each user
clicks Connect GitHub and approves.

## Google Drive

Code complete and env-gated. Owner steps:

1. Google Cloud Console, dedicated SAMURA project, APIs and Services:
   enable the Google Drive API.
2. OAuth consent screen: External, app name SAMURA AI, support email,
   homepage https://samura-ai.vercel.app, privacy
   https://samura-ai.vercel.app/privacy, terms
   https://samura-ai.vercel.app/terms. Add scope
   https://www.googleapis.com/auth/drive.file only (non-sensitive; no
   Google verification or CASA needed for drive.file). While the consent
   screen is in Testing, add each connecting Google account as a test
   user; publish to Production for general use. Verified branding needs a
   custom domain; see docs/GOOGLE_CONSENT_PUBLISHING.md.
3. Credentials, Create OAuth client ID, Web application. Authorized
   redirect URI (exact):
   https://samura-ai.vercel.app/api/connectors/google-drive/callback
   plus http://localhost:3000/api/connectors/google-drive/callback for
   local testing if wanted.
4. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel Production,
   redeploy, then test from SAMURA Connect.

Flow: authorization code with state cookie, offline access and consent
prompt (so a refresh token is issued), scope drive.file plus openid email.
SAMURA sees only files it creates or the user opens with it, never the
whole Drive; whole-Drive search would need restricted scopes plus Google
verification and annual CASA and is deliberately not requested. Access
tokens are refreshed once when expired; disconnect revokes at Google
(best effort) and deletes the stored credential.

## Slack

Code complete and env-gated. Owner steps:

1. https://api.slack.com/apps, Create New App, From scratch, name SAMURA
   AI, pick the development workspace.
2. OAuth and Permissions: add Redirect URL (exact)
   https://samura-ai.vercel.app/api/connectors/slack/callback
   plus http://localhost:3000/api/connectors/slack/callback for local
   testing if wanted.
3. User Token Scopes: add search:read only. No Bot Token Scopes are needed
   (bot tokens cannot search messages; SAMURA never posts as the user).
4. Token rotation: either leave it off (user token does not expire) or turn
   it on; SAMURA stores the rotating refresh token and refreshes when
   expired, so both settings work.
5. Basic Information: copy Client ID and Client Secret into SLACK_CLIENT_ID
   and SLACK_CLIENT_SECRET in Vercel Production, redeploy, then test from
   SAMURA Connect. To let other workspaces install, enable public
   distribution under Manage Distribution; Slack Marketplace listing is a
   separate review and is not required for direct installs.

Flow: OAuth v2 authorize with user_scope search:read and state cookie,
exchange at slack.com/api/oauth.v2.access, encrypted user token, message
search via search.messages limited to what the connecting user can already
see. Disconnect revokes via auth.revoke (best effort) and deletes the
stored credential.
