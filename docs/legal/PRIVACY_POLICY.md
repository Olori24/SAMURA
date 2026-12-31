# SAMURA AI Privacy Policy

**Status: final-ready draft for Nigerian legal review. This is not legal advice and is not yet approved for publication.** Do not publish this version until every item in Appendix A is resolved, the placeholders below are completed, and qualified Nigerian counsel has approved the final text. Remove this status box and Appendix A from the published version.

- Effective date: [EFFECTIVE DATE - insert on approval]
- Service: SAMURA AI, currently at https://samura-ai.vercel.app
- Operator: NSOS Technology, operated by Olori-oko Ventures, Nigeria [LEGAL REVIEW: confirm the exact registered legal name, business name registration, and spelling]
- Registered or business address: [INSERT VERIFIED ADDRESS]
- Privacy contact: bakande11@gmail.com [CONFIRM: monitored mailbox and named privacy owner before publication]

## 1. Who we are and scope of this policy

SAMURA AI ("SAMURA", "we", "us") is an AI workspace operated by NSOS Technology through Olori-oko Ventures in Nigeria. It provides AI chat, projects, saved memories, documents, assistants, web research, image generation, file analysis, optional connectors to services you choose to connect, conversation sharing links, and scheduled tasks that can run automatically.

At the date of this draft SAMURA has one user, its operator, and is not yet open to the public. This policy is written for the public launch configuration described below. If a feature is not enabled in your deployment, the related processing does not occur.

For personal data where we decide why and how it is processed, we act as data controller under the Nigeria Data Protection Act 2023 (NDPA). Service providers listed in section 7 process data on our behalf or, for services you connect yourself, under their own terms as separate controllers. [LEGAL REVIEW: confirm controller and processor roles for each provider and whether any business-customer processing needs a separate data processing agreement.]

## 2. Information we process

### 2.1 Account and sign-in data

- Name, email address, profile image, email verification status, account status, and account creation and update dates.
- A Clerk user identifier when you sign in through Clerk, including Google sign-in through Clerk. When you use Google sign-in, Google and Clerk provide us with basic identity information such as your name, email address, profile image, and a stable account identifier. We do not receive your Google password.
- If email and password sign-in is enabled instead of or alongside Clerk, authentication records managed by Better Auth, including a hashed password credential, session records, session expiry, IP address, and browser user-agent information, plus password-reset verification records.
- Sign-in, security, and abuse-prevention metadata such as request timestamps, rate-limit counters, and error status.

### 2.2 Content you create or submit

- Prompts, chat messages, conversation titles and history, and AI-generated responses saved in your workspace.
- Projects, project instructions, assistants and their instructions, saved memories, and documents you create or save.
- Scheduled task titles, prompts, schedules, run status, run results, and error messages. A scheduled result is also saved as a document in your workspace.
- Text you submit for file analysis, including the file name, file type, extracted text content, and your question. File analysis sends that text to the configured AI provider to produce the answer. The analysis request itself is not saved as a document unless you separately save content in your workspace.
- Image generation prompts and generated images returned to you.
- Conversation sharing records. If you create a sharing link, we store a hash of the link token, its expiry if you set one, and revocation status. Anyone who has the link can read that conversation until the link expires or you revoke it. Treat sharing links as public to anyone who receives them.

### 2.3 Connector data

Only if you choose to connect a service:

- GitHub: your GitHub account identifier, login, name, avatar, profile URL, granted scopes, repository metadata, branches and commits for repositories you select, and bounded repository file content needed for an inspection or patch task you request. The GitHub connection currently requests the scopes `read:user`, `user:email`, and `repo`. The `repo` scope is broad: it can allow access to private repositories you can access. SAMURA uses it only for actions you initiate in the product, such as listing repositories, inspecting selected code, generating a patch, and, after your approval step in the product, publishing a branch and pull request. [LEGAL AND PRODUCT REVIEW: narrow this scope or move to a GitHub App with per-repository installation before public launch if possible.]
- Vercel: if you install the SAMURA integration on your Vercel account or team, your Vercel user and team identifiers, username, the encrypted installation token, and read-only project, deployment and team metadata for the account, team and projects you selected on Vercel. SAMURA requests read-only scopes and cannot deploy or change anything in Vercel. You never paste a token into SAMURA.
- Google Drive, if the Drive connector is enabled and you connect it: the scopes `https://www.googleapis.com/auth/drive.file`, `openid`, and `email`, with offline access so a refresh token can keep the connection working. `drive.file` reaches only files SAMURA creates and files you open with SAMURA or pick for it. It does not allow browsing or searching your whole Drive. SAMURA stores the access and refresh tokens encrypted as described below, and lists or reads only the files within that per-file access when you use the connector. File content you ask SAMURA to work with may be sent to the configured AI provider as described in section 4.
- Slack, if the Slack connector is enabled and you connect it: a user token with the `search:read` scope, used to search messages you can already see in your Slack workspace when you run a search. Search results returned to SAMURA may be shown to you and, where you ask SAMURA to work with them, sent to the configured AI provider.
- MCP servers: if you call a Model Context Protocol server, you provide the server URL, an optional bearer token, the tool name, and tool arguments for that request. The SAMURA server does not store the MCP token in its database. It forwards the token only as the authorization header for that request to the HTTPS server you specified. That server and its operator receive the token and arguments and process them under their own terms. Only connect MCP servers you trust.

GitHub, Vercel, Google Drive, and Slack connector tokens that SAMURA stores, including refresh tokens where issued, are encrypted at rest in the application database using AES-256-GCM with a server-side encryption key held outside the database. They are decrypted only on the server when needed for a connector action. They are never included in account exports or sent to your browser. No automated key-rotation process is in place yet. [LEGAL AND SECURITY REVIEW: confirm key management, rotation, and breach-notification commitments before making stronger public claims.]

Disconnecting GitHub deletes the stored credential and attempts to revoke the grant with GitHub; revocation is not guaranteed if GitHub is unreachable, and the product reports whether revocation was confirmed. Disconnecting Vercel deletes SAMURA's stored copy of the token but does not revoke the token at Vercel; revoke it in your Vercel account if you want it invalidated. Disconnecting Google Drive or Slack deletes the stored credential and makes a best-effort revocation request to Google or Slack; revocation is not guaranteed if the provider is unreachable. Deleting your SAMURA account deletes stored connector credentials from the SAMURA database but does not by itself revoke GitHub grants, Vercel tokens, Google Drive grants, or Slack tokens at those providers.

### 2.4 Voice dictation

If you use voice typing, your browser asks for microphone permission and may process audio through the browser vendor's speech-recognition service. SAMURA receives the resulting transcript as text in the chat box. SAMURA does not upload or store a microphone audio recording on its server in the current implementation. The browser vendor's terms and privacy policy govern its audio processing.

### 2.5 Usage, analytics, and diagnostics

- AI usage records: provider, model, input and output token counts where reported, request status, estimated cost, and timestamps.
- Product analytics through PostHog, when configured: page views with query strings stripped, page-leave and web-vitals performance events, and a fixed set of product events such as sign-in, conversation created, message sent, image generated, document saved, and connector actions completed. Analytics events are designed to exclude prompt text, message bodies, file contents, and credentials. Signed-in analytics use your SAMURA user identifier so events can be associated with your account. Broad autocapture and session recording are disabled in the current configuration.
- Error and performance diagnostics through Sentry, when configured: error reports and sampled performance traces. Session replay is disabled in the current configuration.
- Hosting and security logs from Vercel and our own rate-limit and operational records.

### 2.6 Cookies and local storage

SAMURA and its sign-in provider use cookies or similar storage that are needed for sign-in sessions and security. PostHog, when configured, stores analytics identifiers in your browser. The app also stores a small local preference if you dismiss the install prompt. [LEGAL REVIEW: confirm whether a cookie consent banner or analytics opt-out control is required for the launch markets, and add one if required. No consent banner exists in the current code.]

We do not run advertising trackers and we do not sell personal data. [LEGAL REVIEW: confirm the word "sell" against every applicable definition and every provider configuration before publication.]

## 3. Why we process information and lawful bases

We process personal data to:

- Create, secure, and operate your account and workspace. Lawful basis: performance of our contract with you, and our legitimate interests in security and abuse prevention.
- Provide AI chat, research, image, document, file analysis, connector, sharing, and scheduled task features you request, including running a scheduled task automatically at the time you set. Lawful basis: performance of our contract with you, and your instructions for optional connectors and scheduled tasks.
- Send necessary service messages such as password-reset email. Lawful basis: performance of our contract and legitimate interests in account security.
- Measure usage, control provider costs, prevent abuse, debug errors, and improve reliability. Lawful basis: legitimate interests, balanced against your rights.
- Comply with legal obligations and establish, exercise, or defend legal claims.

[LEGAL REVIEW: confirm each lawful basis under NDPA section 25 and, if users outside Nigeria are admitted, under the GDPR or other applicable law. Do not rely on consent for core processing. If analytics consent is required, obtain and record it separately.]

We do not use your content to train a SAMURA-owned model. Your content is sent to the configured third-party AI provider to generate responses, and that provider's retention and training practices are governed by our agreement and settings with that provider. We will not claim zero retention or no training by a provider unless the current contract and account settings prove it. [LEGAL AND OPERATIONS REVIEW: verify the exact Gemini tier and settings in production, and the equivalent for any fallback provider, before publication. Free and paid tiers can have different data-use terms.]

## 4. AI processing: what leaves SAMURA

To answer you, SAMURA sends the content needed for the request to the configured AI provider. Depending on the feature, that can include your prompt, recent conversation history, project or assistant instructions, saved memories or documents included in context, file text you submitted for analysis, repository file content for a GitHub task, a scheduled task prompt when the task runs, or an image prompt.

The primary configured AI provider for the launch deployment is Google Gemini. The codebase also supports OpenAI, OpenRouter, and a locally hosted Ollama endpoint; only the provider configured by the operator receives a given request. [OPERATIONS: confirm the single production provider and model before publication and remove providers that are not enabled, or keep this sentence accurate.]

Web research may send your search query to Tavily or to Google Gemini Search grounding, and source extracts returned by search may then be sent to the AI provider to prepare a cited answer. A fallback research path may query a public search service and fetch public web pages and feeds directly. Search queries can themselves contain personal data, so do not put secrets or sensitive personal data in a research query.

AI output can be wrong, incomplete, or biased. See the Acceptable Use and AI Disclosure document for the limits that apply to outputs.

## 5. Google user data

If you sign in with Google through Clerk, we access only basic identity information: your name, email address, profile image, and account identifier, under the `openid`, `email`, and `profile` scopes. We use it only to create and secure your SAMURA account and to display your identity in the product. We do not access your Gmail, Google Drive, Calendar, or other Google data under the current sign-in configuration.

The optional Google Drive connector is separate from Google sign-in. It is enabled only when the operator configures its OAuth credentials, and it requests `drive.file` plus `openid` and `email` through Google's consent screen when you choose to connect it. Section 2.3 describes that access. No other Google scopes are requested in the current code. If a future feature requests additional Google scopes, we will update this policy before that feature is enabled and ask for your consent through Google's consent screen. Our use and transfer of information received from Google APIs will adhere to the Google API Services User Data Policy, including its Limited Use requirements, where that policy applies.

## 6. Scheduled tasks run without you present

When you enable a scheduled task, SAMURA stores its prompt and runs it automatically, including when you are not signed in. A run sends the task prompt, and web research evidence where the research step applies, to the configured AI and search providers, then saves the result as a document and a run record in your workspace. Do not put secrets, credentials, or sensitive personal data in a scheduled task prompt. You can disable or delete a scheduled task in the product; deleting the task also deletes its run history in the SAMURA database.

## 7. Who receives your data

Depending on the features enabled and used, recipients include:

- Clerk, for sign-in identity, sessions, and Google sign-in brokering.
- Google, for Google sign-in identity and, where configured, Gemini AI processing and Gemini Search grounding.
- Neon, for the Postgres database that stores account and workspace data.
- Vercel, for application hosting, deployment, logs, and scheduled job triggering.
- The configured AI provider, currently Google Gemini, and any operator-configured alternative provider actually enabled.
- Tavily or another configured search provider for web research, plus public websites and feeds fetched for research results.
- GitHub, Vercel, Google Drive, Slack, and any MCP server you choose to connect, for connector actions you initiate.
- Resend, for password-reset and necessary service email, when email sign-in is enabled.
- PostHog, for product analytics when configured.
- Sentry, for error and performance diagnostics when configured.

We share only the data needed for each purpose. We may disclose data where required by law, court order, or a regulator, or where necessary to protect the rights, safety, and security of users, SAMURA, or the public, subject to applicable law.

[LEGAL AND OPERATIONS REVIEW: confirm each provider's role, contract or data processing terms, sub-processors, processing regions, and retention settings in the actual production accounts. Remove any provider not enabled in production. Add links to provider privacy notices if counsel advises.]

## 8. International transfers

Our providers may process data outside Nigeria, including in the United States and other countries where they or their sub-processors operate. We do not claim that data stays in Nigeria. [LEGAL REVIEW: record the transfer basis and safeguards for each destination under NDPA sections 41 to 43 and any other applicable transfer law before publication, and name the destinations if counsel advises.]

## 9. How long we keep data

- Account and workspace content: kept until you delete the item or delete your account, unless a longer period is required by law or needed for security or dispute resolution.
- Conversations, messages, projects, assistants, memories, documents, scheduled tasks and runs, usage records, sessions, and stored connector credentials are deleted from the SAMURA database when you delete your account, through database cascade deletion.
- Sharing links: kept until they expire, you revoke them, the conversation is deleted, or your account is deleted.
- Sessions and password-reset records: kept until they expire or are revoked, subject to cleanup. Rate-limit records expire by design.
- Analytics, diagnostics, hosting logs, backups, and provider-side copies: kept for the periods set in those providers' configurations and contracts. Account deletion in SAMURA does not instantly erase backups or copies already held by Clerk, Google, AI and search providers, PostHog, Sentry, GitHub, Vercel, or an MCP server you connected. Those copies are deleted under each provider's own retention rules or on a valid request we pass on where required.

There is no automatic deletion schedule for workspace content in the current product. If you want content gone, delete it or delete your account. [LEGAL AND OPERATIONS REVIEW: set and publish concrete retention periods or criteria for logs, analytics, diagnostics, usage records, and backups once provider settings are verified. Do not promise backup deletion timelines that operations cannot meet.]

## 10. Your rights and choices

Subject to applicable law and its exceptions, you may request access to your personal data, correction, deletion, restriction of processing, objection to processing, and portability of data you provided. You may also withdraw consent where processing is based on consent.

In the product today you can:

- Export your account data as JSON from the account settings. The export includes your profile, projects, assistants, memories, scheduled tasks, conversations, messages, documents, and usage records, subject to per-category limits of 1,000 records and 10,000 messages and usage records. It excludes connector credentials, sessions, sharing-link records, scheduled run history, and analytics data, for security and scope reasons. If your export hits a limit, contact us for the remainder.
- Delete individual conversations, messages, memories, documents, projects, assistants, and scheduled tasks.
- Revoke conversation sharing links and disconnect GitHub, Vercel, Google Drive, and Slack connectors where enabled.
- Delete your account by typing the confirmation phrase the product requires. This deletes your local SAMURA account row and cascades to your workspace data and stored connector credentials in the SAMURA database. It does not delete your Clerk identity, your Google account, or provider-side copies described in section 9. If you sign in again with the same Clerk or Google identity after deletion, a new empty SAMURA account may be created. Contact us if you also want us to request deletion of your Clerk identity.

For any other request, email bakande11@gmail.com. We may need to verify your identity before acting. [LEGAL REVIEW: insert response timelines required by NDPA and any other applicable law, the identity verification standard, and the escalation route. Confirm the mailbox is monitored.]

You may complain to the Nigeria Data Protection Commission (NDPC) if you believe your rights have been violated. [LEGAL REVIEW: insert the NDPC's current complaint channel and, if other markets are served, the relevant regulators.]

## 11. Children

SAMURA is not directed at children and is not intended for anyone under 18. We do not knowingly collect personal data from children. If you believe a child has provided personal data, contact us and we will delete it. [LEGAL REVIEW: confirm the minimum age and whether an age gate or parental consent flow is required. No age gate exists in the current code, so do not publish an age promise the signup flow cannot support without counsel's approval.]

## 12. Security

We use measures appropriate to the current stage of the service, including authenticated server-side authorization checks, per-user data isolation in the database, encrypted storage of GitHub and Vercel connector tokens as described in section 2.3, rate limiting, and secrets held in managed environment variables rather than in code. No system is completely secure, and we cannot guarantee absolute security. Protect your sign-in credentials and connector tokens, and tell us promptly if you suspect unauthorised access.

[LEGAL AND SECURITY REVIEW: confirm this section against the production configuration, including row-level security status, backup encryption, access controls, and vulnerability management, before publication. Do not add certifications we do not hold.]

## 13. Personal data incidents

If we become aware of a personal data breach, we will assess it and notify the NDPC and affected users where and within the time required by applicable law. [LEGAL REVIEW: align with NDPA section 40, including the 72-hour NDPC notification duty where the breach is likely to risk individuals' rights, and confirm an internal incident-response owner and process exist before publication.]

## 14. Changes to this policy

We will update the effective date when this policy changes. For material changes we will give reasonable notice in the product or by email before the change takes effect, and obtain fresh consent where the law requires it.

## 15. Contact

Privacy questions and requests: bakande11@gmail.com
Operator: NSOS Technology, operated by Olori-oko Ventures, Nigeria
Address: [INSERT VERIFIED ADDRESS]

---

## Appendix A. Items needing Nigerian legal review before public launch

Remove this appendix before publication. Each item is a blocker unless counsel records why it is not.

1. Legal identity: exact registered name and status of Olori-oko Ventures, its relationship to the NSOS Technology brand, registered address, and whether SAMURA needs its own registration or trademark steps.
2. NDPA compliance programme: lawful bases, privacy notice content under NDPA section 27, data protection impact assessment for AI processing and connectors, records of processing, and whether the operator is a data controller or processor of major importance requiring NDPC registration, a data protection officer, and compliance audit returns under the NDPA and the NDPC General Application and Implementation Directive.
3. International transfers: destination countries and transfer safeguards for Clerk, Google, Neon, Vercel, Tavily, Resend, PostHog, Sentry, GitHub, and any alternative AI provider.
4. Provider contracts and settings: data processing terms, sub-processors, regions, retention, and training settings, especially the Gemini tier in production and whether prompts are used to improve Google products on that tier.
5. Connector scope risk: the broad GitHub `repo` scope, Vercel token handling, and MCP forwarding to user-chosen servers, including user warnings and any additional consent wording.
6. Deletion and export gaps: Clerk identity deletion, provider-side copies, backups, analytics and diagnostics deletion, export record limits, and whether the current behaviour satisfies NDPA erasure and portability rights.
7. Retention schedule: concrete periods for logs, analytics, diagnostics, usage records, backups, and verification records.
8. Cookies and analytics: consent or opt-out requirements for PostHog in Nigeria and any other launch market.
9. Children and age: minimum age, age assurance, and parental consent duties.
10. Rights handling: response deadlines, identity verification, fees if any, NDPC complaint details, and non-Nigerian regulators if the service opens beyond Nigeria.
11. Security and breach readiness: incident-response process, NDPC 72-hour notification readiness, and accuracy of section 12.
12. Sensitive data: whether users may submit health, financial, biometric, or other sensitive personal data, and what warnings, basis, or prohibition counsel requires.
13. Google requirements: this policy must be live on the same domain as the app homepage and linked from the Google consent screen before brand verification. See docs/GOOGLE_CONSENT_PUBLISHING.md.
