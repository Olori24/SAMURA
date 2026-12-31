# Google OAuth consent publishing prep for SAMURA AI

Status: preparation guide only. Nothing in this document changes Google Cloud, Clerk, or the live app. Publishing the consent screen, editing branding, and adding scopes are account-owner actions for Bolaji to approve and perform or expressly delegate in the browser. Checked against Google and Clerk documentation on 2026-12-15. Console labels change; treat the labels in the live console as authoritative.

## 1. What exists today, verified from the repo

- SAMURA AI is live at https://samura-ai.vercel.app and sign-in is handled by Clerk when Clerk keys are configured, with Google sign-in offered through Clerk. See docs/CLERK-SETUP.md.
- The Clerk Google callback supplied for this task is `https://samura-ai.vercel.app/__clerk/v1/oauth_callback`. Copy the exact Authorized redirect URI from the Clerk dashboard before entering it anywhere; do not type it from memory. The `__clerk` path form indicates a Clerk frontend API proxy on the app domain. A Clerk production instance on a custom domain normally shows a callback on a `clerk.` subdomain of that domain instead. If the dashboard shows a different URI, the dashboard value wins and this guide must be updated.
- At the start of this task there were no `/privacy` or `/terms` pages in the app. During this task, parallel work on the same branch added summary pages at `src/app/privacy/page.tsx` and `src/app/terms/page.tsx` that reference the legal drafts. They are uncommitted working-tree files at the time of writing, are not deployed, and carry summary text rather than the full counsel-approved policy. The root page `src/app/page.tsx` still redirects to `/chat`, so there is still no public homepage that describes SAMURA. Until the branch is merged and deployed on a verified custom domain, all three URLs Google needs are missing in production.
- Final-ready legal drafts now exist at docs/legal/PRIVACY_POLICY.md, docs/legal/TERMS_OF_SERVICE.md, and docs/legal/ACCEPTABLE_USE_AND_AI_DISCLOSURE.md. They are not published pages and still need Nigerian legal review, an effective date, a verified address, and confirmation that bakande11@gmail.com is monitored.
- The only brand asset in the repo is an SVG logo at assets/brand/samura-logo.svg, plus SVG icons in public/icons. Google branding needs a raster logo file, so a PNG or JPG export is still needed.
- The Google Cloud project named for this task is `nsos-colab-connector`, created earlier for the Colab connector work, with an External Testing OAuth consent screen and Bolaji as a test user. Its current branding, declared scopes, OAuth clients, and test users were not inspected for this guide and must be inventoried in the console before any change.

## 2. Recommendation before the steps: do not reuse the Colab project if it can be avoided

A Google Cloud project has one OAuth consent screen branding, one audience and publishing status, and one declared scope list shared by its OAuth clients. Reusing `nsos-colab-connector` for SAMURA means:

- Renaming the consent screen to SAMURA AI also renames it for any Colab connector client in the same project.
- Any sensitive or restricted scopes declared for Colab work stay declared on the SAMURA consent screen and can trigger data access verification for SAMURA even though SAMURA sign-in needs only basic identity scopes.
- Test users, verification status, user caps, and Trust and Safety correspondence are shared between two unrelated products.
- Deleting or rotating a client later risks breaking the other product.

Google also recommends separate projects for testing and production. The clean path is a new dedicated project, for example `samura-ai-prod`, with its own consent screen, one Web application OAuth client for Clerk, and only `openid`, `email`, and `profile` declared. Section 5 gives the steps for the existing project as requested; the same steps apply unchanged to a new project, minus the Colab cleanup in step 1. Bolaji decision needed: reuse `nsos-colab-connector` or create a dedicated SAMURA project. Recommendation: dedicated project.

## 3. Blockers that publishing alone does not fix

1. Missing public pages in production. Google brand verification requires a publicly accessible homepage that clearly describes the app, with links to the privacy policy and terms, and a privacy policy hosted on the same domain as the homepage that discloses how Google user data is accessed, used, stored, and shared. Today `/` redirects to `/chat`. Summary `/privacy` and `/terms` pages were added to the working tree during this task but are not merged, deployed, or counsel-approved, and a homepage description page does not exist yet. Publishing the consent screen before these pages are live can still flip the status to In production for basic identity scopes, but branding will remain unverified, the app name and logo will not display properly on the consent screen, and any later verification request will fail on the homepage and policy checks.
2. Domain ownership. Brand verification requires verifying ownership of the top private domain behind the homepage, privacy, terms, redirect URI, and JavaScript origins, through Google Search Console with an owner account associated with the project. `samura-ai.vercel.app` sits under `vercel.app`, which Bolaji does not own and cannot verify. A custom domain that Bolaji controls, attached to the Vercel project, is therefore required for verified branding. Plan the homepage, privacy, and terms URLs on that custom domain from the start, because changing domains later means re-verifying branding and updating the Clerk callback.
3. Clerk instance type. Clerk development instances use shared OAuth credentials; production instances require custom Google credentials and a custom domain for Clerk's frontend API. Confirm in the Clerk dashboard whether the live keys are development or production keys. Publishing a Google consent screen does not convert a Clerk development instance into a production instance, and Google sign-in in production should not run on shared development credentials.
4. Legal approval. The privacy and terms URLs must serve the counsel-approved final text, not the drafts. Do not link Google to placeholder text with bracketed fields.
5. Support email. The user support email shown on the consent screen must be a monitored address that Google accepts for the project, and developer contact emails must reach a person who will answer Trust and Safety mail. Confirm bakande11@gmail.com is monitored and acceptable in the console, or use a Google account or Google Group address that is.

## 4. URLs and branding fields needed

Prepare these values before opening the console. Replace the domain placeholder with the chosen custom domain once attached; the vercel.app forms are shown only to record the current state.

| Field | Value needed | Status today |
| --- | --- | --- |
| App name | SAMURA AI | Ready. Must match the homepage and product name exactly. |
| User support email | bakande11@gmail.com, if monitored and accepted by the console | Confirm monitoring and console acceptance. |
| App logo | PNG or JPG, square, 120 by 120 pixels recommended, at most 1 MB | Missing. Export from assets/brand/samura-logo.svg. Uploading a logo triggers brand verification. |
| Application home page | https://[CUSTOM DOMAIN]/ describing SAMURA, linking privacy and terms | Missing. Root currently redirects to /chat; no homepage description page exists yet. |
| Privacy policy URL | https://[CUSTOM DOMAIN]/privacy | Summary page added in working tree, not deployed. Full draft text in docs/legal/PRIVACY_POLICY.md pending legal review; page must serve approved text. |
| Terms of service URL | https://[CUSTOM DOMAIN]/terms | Summary page added in working tree, not deployed. Full draft text in docs/legal/TERMS_OF_SERVICE.md pending legal review; page must serve approved text. |
| Authorized domains | The top private domain of the custom domain, verified in Search Console | Blocked until custom domain exists. vercel.app cannot be verified. |
| Developer contact information | Monitored email address or addresses for Google notices | Confirm owner. |
| Audience user type | External | Confirm in console. Internal is only for a Google Workspace organisation. |
| Declared scopes | `openid`, `email`, `profile` only for sign-in | Inventory the project. Remove or do not carry over Colab scopes if reusing the project. |
| OAuth client type | Web application, used by Clerk custom credentials | Confirm which client Clerk uses today. |
| Authorized redirect URI | Exact value from Clerk dashboard; supplied value is https://samura-ai.vercel.app/__clerk/v1/oauth_callback | Re-copy from Clerk. Expect a clerk subdomain form on a production custom domain. |
| Authorized JavaScript origins | Only if Clerk or the console requires them for this client; typically the app origin | Follow Clerk dashboard guidance for the instance. Do not add origins speculatively. |

Homepage content minimum for verification: the app name, a plain description of what SAMURA does, who operates it (NSOS Technology, operated by Olori-oko Ventures, Nigeria), and visible links to the privacy policy and terms. A login wall or a bare sign-in button fails the homepage relevance check.

## 5. Exact steps to move the existing project from Testing to production

Perform in order. Steps 1 to 4 are preparation and inventory. Step 7 is the actual publish action and needs Bolaji approval. Keep the Clerk dashboard and Google Cloud Console open side by side, signed in as the project owner.

### Step 1. Inventory the project before touching anything

1. Open Google Cloud Console and select project `nsos-colab-connector`. Confirm the project ID, not just the display name.
2. Go to Google Auth Platform, then Clients. List every OAuth client, its type, and what uses it. Identify the Web application client that Clerk uses and any Colab clients. Do not delete Colab clients without Bolaji approval; note that Google suggests deleting clients that are not ready for production from a project requesting verification, which is another reason to prefer a dedicated SAMURA project.
3. Go to Data Access. Record every declared scope and its classification. For SAMURA sign-in the list must end as `openid`, `email`, and `profile`, all non-sensitive. Flag any sensitive or restricted scope inherited from Colab work; each one changes the verification path in section 6.
4. Go to Audience. Record user type, publishing status, and test users. Confirm External and Testing.
5. Go to Branding. Record the current app name, support email, logo, homepage, privacy, and terms values so the Colab configuration can be restored or separated later.
6. In the Clerk dashboard, open the SAMURA application, confirm Development or Production instance, then Configure, SSO connections, Google. Confirm custom credentials are enabled and copy the exact Authorized redirect URI shown.

### Step 2. Publish the public pages first

1. Attach the custom domain to the Vercel project and confirm the app serves on it. This is a deployment and DNS change needing Bolaji approval.
2. Add a public homepage description route and upgrade the summary `/privacy` and `/terms` pages added during this task to serve the counsel-approved final legal text with the effective date and address completed. Merge and deploy only with Bolaji approval. No src changes were made for this prep task; the summary pages came from parallel branch work.
3. Verify each URL loads signed out, over HTTPS, with no redirect to login, and that the homepage links to both legal pages.
4. Verify the domain in Google Search Console as a Domain property using a Google account that is an Owner or Editor of the Cloud project. Wait until Search Console shows the property verified.

### Step 3. Configure branding as draft

1. In Google Cloud Console, select the project, then Google Auth Platform, then Branding.
2. Set App name to SAMURA AI.
3. Set User support email to the confirmed monitored address.
4. Upload the PNG or JPG logo if verified branding with a logo is wanted. Skip the logo only if Bolaji accepts an unverified, logo-free consent screen for now; adding it later triggers brand verification then.
5. Set Application home page, Privacy policy, and Terms of service to the live custom-domain URLs from section 4.
6. Under Authorized domains, add the top private domain of the custom domain. It must cover the homepage, privacy, terms, redirect URI, and any JavaScript origins.
7. Add developer contact email addresses that are monitored.
8. Save. Changes are held as draft branding until verified and published in step 8.

### Step 4. Declare only the sign-in scopes

1. Go to Data Access and choose Add or remove scopes.
2. Ensure `openid`, `email`, and `profile` are declared. These are the basic identity scopes Clerk needs for Google sign-in.
3. Remove any other declared scope that SAMURA does not use, subject to the Colab decision in section 2. If a scope must stay for Colab, stop and use a dedicated SAMURA project instead; do not publish SAMURA under a consent screen declaring scopes SAMURA does not need.
4. Save and confirm every remaining scope shows as non-sensitive.

### Step 5. Configure the OAuth client Clerk uses

1. Go to Clients and open the Web application client for Clerk, or create one named clearly, for example SAMURA AI Clerk.
2. Under Authorized redirect URIs, add the exact URI copied from Clerk. For the current deployment that is `https://samura-ai.vercel.app/__clerk/v1/oauth_callback`. On a production custom domain, expect and use the clerk subdomain URI Clerk displays instead. The value must match character for character, including scheme and path, with no trailing slash added.
3. Add Authorized JavaScript origins only if Clerk's setup for this instance requires them.
4. Save. Copy the Client ID and Client Secret directly into the Clerk Google SSO custom credentials fields. Never paste the secret into chat, code, or this repo.
5. In Clerk, save the Google connection and confirm Google is enabled as a sign-in method.

### Step 6. Pre-publish test while still in Testing

1. Add a Google account that is not Bolaji's daily account to Audience, Test users, if it is not already listed.
2. Sign in to SAMURA with that test account through Google and confirm the account is created or linked and the workspace loads.
3. Note the testing warning screen. Also note the basic identity exception: an External app in Testing that requests only `openid`, `email`, and `profile` can already be used by accounts not on the test list, with a testing warning shown. If sign-in already works for a non-test account, that is why. Publishing removes the testing status and warning; it is still required for a public launch posture and for verified branding.

### Step 7. Publish the app

1. Go to Audience. Confirm user type External and publishing status Testing.
2. Choose Publish app.
3. In the confirmation dialog, choose In production or Confirm, as labelled.
4. Confirm the publishing status now reads In production. The 100 test user limit and test user list no longer gate access.
5. If the console warns about unverified branding or scopes, record the exact warning. With only basic identity scopes and no logo, publishing completes without data access verification. With a logo or app name display wanted, complete step 8. With any sensitive or restricted scope declared, section 6 applies and publishing alone does not make those scopes usable by the public without warnings and caps.

### Step 8. Verify and publish branding

1. Return to Branding and choose Verify Branding.
2. Automated review usually completes in minutes; manual review usually takes 2 to 3 business days. Watch the developer contact and support inboxes for Trust and Safety mail and respond from the monitored address.
3. Fix any issue raised, most likely domain ownership, homepage relevance, or privacy policy content or placement, then re-run verification.
4. When status shows Ready to publish, choose Publish branding promptly, within the window Google allows, or the status can lapse to needing re-verification.
5. Confirm the consent screen now shows the SAMURA AI name and logo by starting a fresh Google sign-in in a private browser window with an account that has not consented before.

### Step 9. Post-publish checks and records

1. Sign in with a Google account that was never a test user. Confirm no testing or unverified warning, correct app name and logo, and working privacy and terms links on the consent screen.
2. Sign out and back in. Confirm the existing SAMURA workspace data is intact, especially for Bolaji's account, and that email sign-in still works if enabled.
3. Record in the project notes: date published, project ID, client ID suffix only, declared scopes, branding status, homepage and legal URLs, and who performed each step. Never record the client secret.
4. Remove test users only if the project is dedicated to SAMURA and Bolaji approves. In a shared Colab project, leave the list alone.
5. Re-check branding and scope status after any future change to app name, logo, homepage, legal URLs, domain, or scopes. Branding changes need re-verification and re-publishing; new sensitive or restricted scopes need verification before production use.

## 6. Verification triggers

| Trigger | What Google requires | Effect if not done |
| --- | --- | --- |
| External app, In production, wants app name or logo shown | Brand verification: accurate branding, public homepage describing the app with privacy and terms links, privacy policy on the same domain disclosing Google data use, and Search Console ownership of every authorized domain | Name and logo not displayed as verified branding, lower user trust, possible warnings |
| Only `openid`, `email`, `profile` requested | No data access verification. Brand verification only for name and logo display | Publishing is enough for sign-in to work publicly |
| Any sensitive scope added | Sensitive scope verification: declare the scope, justify it, provide a demo video and documentation links, keep branding published first. Google states the process can take up to 10 days | Unverified app warning screen and a 100 total user cap for the unverified app |
| Any restricted scope added | Restricted scope verification, eligible app type checks, and, if restricted data is stored or transmitted through a server, an independent CASA security assessment repeated at least every 12 months | Same warnings and cap, plus loss of access to the restricted data if assessment lapses |
| Branding fields changed after verification | Re-verify and re-publish branding | Stale or unverified branding on the consent screen |
| New sensitive or restricted scope requested in production before approval | Submit the new scope for verification before requesting it | Unverified warnings and user caps return |
| App stays in Testing | No verification, but access limited to listed test users up to 100, except basic identity scopes which any account can use with a testing warning. Refresh tokens for sensitive or restricted scopes in Testing expire quickly | Not suitable for public launch |

Workspace administrators can block the app for their organisation regardless of verification status. That is outside SAMURA's control.

## 7. If Google Drive `drive.file` is added later

`https://www.googleapis.com/auth/drive.file` is classified by Google as non-sensitive. It allows seeing, editing, creating, and deleting only the specific Drive files the user uses with the app: files the app creates and files the user opens with the app or picks through Google Picker or an equivalent picker flow. It does not allow browsing or searching the user's whole Drive.

Implications of adding it:

1. No sensitive or restricted scope verification and no CASA security assessment are triggered by `drive.file` alone, as long as every other declared scope is also non-sensitive. Brand verification for name and logo still applies as in section 6.
2. The scope must still be declared on the Data Access page before it is requested in production, the Google Drive API must be enabled on the project, and existing users must consent again to the new scope. Request it only when the Drive feature is first used, not at sign-in, if the Clerk and product flow allow incremental consent.
3. The privacy policy must be updated before launch of the feature to disclose exactly which Drive files are accessed, why, what is stored in SAMURA, what is sent to AI providers, sharing, retention, and deletion. The current draft states SAMURA does not access Drive; that sentence must change in the same release that enables the scope.
4. Product design constraint: SAMURA can only reach files it created or files the user explicitly picks. A feature that searches, lists, or syncs a user's existing Drive cannot be built on `drive.file`. That would need `drive.readonly` or `drive`, which are restricted scopes with restricted verification, eligible app type limits, and CASA assessment if data touches SAMURA servers. Do not promise whole-Drive access on a `drive.file` plan.
5. Token handling: parallel branch work has added an env-gated Google Drive connector (`src/lib/connectors/oauth-providers.ts`) that runs its own OAuth flow with `drive.file openid email`, offline access, AES-256-GCM encrypted access and refresh tokens in the accounts table, best-effort revocation on disconnect, and a callback at `/api/connectors/google-drive/callback`. It is inactive until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are configured. Before enabling it, register that exact callback as an Authorized redirect URI on the Google OAuth client used for Drive, declare `drive.file` on the Data Access page, and confirm whether the Drive client lives in the same project as Clerk sign-in or a separate one. Account deletion deletes the stored tokens but does not revoke the Google grant; disconnect does attempt revocation.
6. Consent screen copy and support readiness: users will see a Drive permission line at consent. Prepare support answers for what SAMURA can and cannot see, and a disconnect flow that revokes access.
7. Re-check the classification in the console at the time of adding. Google reclassifies scopes; the label shown next to the scope on the Data Access page is authoritative.

## 8. Decisions and blockers needing Bolaji

1. Project choice: reuse `nsos-colab-connector` or create a dedicated SAMURA production project. Recommendation: dedicated project.
2. Custom domain: choose and attach a domain Bolaji controls. Without it, brand verification cannot pass and Clerk production instance setup is blocked.
3. Clerk instance: confirm development or production keys in the live deployment, and approve moving to a production instance with custom Google credentials if needed.
4. Legal approval: Nigerian counsel review of the three legal drafts, effective date, verified address, registered name spelling, and confirmation that bakande11@gmail.com is monitored.
5. Public pages: approve adding the homepage description, `/privacy`, and `/terms` routes serving the approved text. No src changes were made in this prep task.
6. Logo export: approve a PNG or JPG logo at 120 by 120 pixels from the existing SVG.
7. Publish action: approve the Publish app click and branding verification submission in the Google console, performed by Bolaji or expressly delegated in the browser with the exact project and values in section 4.
8. Drive scope: confirm whether to enable the env-gated `drive.file` connector added on this branch. It is inactive until Google OAuth credentials are configured and the callback redirect URI is registered. Enabling it is a separate approval from publishing sign-in consent.

## 9. Sources checked 2026-12-15

- Google brand verification: https://developers.google.com/identity/verification/authentication-verification
- Google OAuth app state overview: https://developers.google.com/identity/protocols/oauth2/production-readiness/overview
- Google sensitive scope verification: https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification
- Google Workspace API scope classifications, including `drive.file` as non-sensitive: https://developers.google.com/workspace/docs/api/auth
- Clerk Google social connection setup: https://clerk.com/docs/core-1/authentication/social-connections/google

## Deployment note (15 December 2026)
Public privacy and terms pages are live at https://samura-ai.vercel.app/privacy
and https://samura-ai.vercel.app/terms for consent-screen branding fields.
CRON_SECRET is configured in Vercel Production for the scheduled-task runner.
