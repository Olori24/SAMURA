# SAMURA AI Terms of Service

**Status: final-ready draft for Nigerian legal review. This is not legal advice and is not yet approved for publication or acceptance by users.** Do not publish this version until every item in Appendix A is resolved, the placeholders below are completed, and qualified Nigerian counsel has approved the final text and the acceptance flow. Remove this status box and Appendix A from the published version.

- Effective date: [EFFECTIVE DATE - insert on approval]
- Service: SAMURA AI, currently at https://samura-ai.vercel.app
- Operator: NSOS Technology, operated by Olori-oko Ventures, Nigeria [LEGAL REVIEW: confirm the exact registered legal name, business name registration, and spelling]
- Registered or business address: [INSERT VERIFIED ADDRESS]
- Contact: bakande11@gmail.com [CONFIRM: monitored mailbox before publication]

## 1. Agreement and scope

These Terms govern your access to and use of SAMURA AI, including AI chat, projects, memories, documents, assistants, web research, image generation, file analysis, connectors, conversation sharing, and scheduled tasks. By creating an account or using SAMURA you agree to these Terms, the Privacy Policy, and the Acceptable Use and AI Disclosure document. If you do not agree, do not use SAMURA.

[LEGAL REVIEW: confirm how acceptance is captured in the product, which version is shown before acceptance, and what acceptance evidence is retained. No terms acceptance flow exists in the current code. Confirm whether the Acceptable Use and AI Disclosure document is incorporated by reference and which document prevails on conflict.]

SAMURA is currently operated by a single user and is not yet open to the public. Features described here may be enabled, changed, or withdrawn before and after public launch. Nothing in these Terms promises a feature roadmap, uptime level, or support response time.

## 2. Eligibility and your account

You must be at least 18 years old and able to form a binding contract to use SAMURA. [LEGAL REVIEW: confirm minimum age and age assurance. No age gate exists in the current code.] If you use SAMURA for an organisation, you confirm you are authorised to bind that organisation. [LEGAL REVIEW: decide whether organisation accounts are offered at launch or this sentence is removed.]

You must provide accurate account information, keep your sign-in credentials and connected tokens secure, and promptly tell us at bakande11@gmail.com if you suspect unauthorised access. You are responsible for activity under your account, including scheduled tasks you enabled and connector actions taken with tokens you connected, except where the activity results from our breach of these Terms or applicable law.

Sign-in is provided through Clerk, including Google sign-in, or through email and password where enabled. Your use of Google, Clerk, GitHub, Vercel, or any other connected service is also subject to that service's own terms.

## 3. The service is free at launch; no paid plans yet

SAMURA does not currently charge users and has no subscription, checkout, or billing flow. If paid plans are introduced, prices, taxes, billing period, renewal, cancellation, and refund terms will be presented before you are charged and these Terms will be updated. We will not charge you under a plan you did not expressly accept.

[LEGAL REVIEW: confirm consumer protection, tax, and payment requirements before any paid launch, including renewal and refund rules for Nigeria and any other market served.]

## 4. Acceptable use

You must use SAMURA only for lawful purposes and in line with the Acceptable Use and AI Disclosure document. Without limiting that document, you must not:

- Break any applicable law, or infringe copyright, trademark, privacy, publicity, confidentiality, or other rights.
- Access or attempt to access another person's account, workspace, conversations, files, or connected accounts.
- Submit malware, attack or overload the service, bypass access controls or rate limits, or use SAMURA to attack third-party systems.
- Use SAMURA for fraud, phishing, impersonation, unlawful surveillance, or deceptive content, including non-consensual intimate imagery or impersonation of a real person.
- Connect a GitHub account, Vercel token, Google Drive account, Slack workspace, or MCP server you are not authorised to use, or direct SAMURA to act on repositories, projects, files, messages, or systems beyond your authority.
- Share a conversation link containing another person's personal data without a lawful basis to do so.

We may investigate suspected violations and restrict, suspend, or terminate access as described in section 11.

## 5. Your content and the licence you give us

You retain whatever rights you hold in content you submit, such as prompts, documents, memories, project instructions, and files you analyse ("Your Content"). You confirm you have the rights, permissions, and lawful basis needed to submit Your Content and to direct us and our providers to process it.

You grant us a limited, non-exclusive, royalty-free licence to host, store, copy, transmit, display, and process Your Content only as needed to operate SAMURA for you, including sending it to the AI, search, hosting, database, and connector providers described in the Privacy Policy, running your scheduled tasks, and creating the sharing links you request. This licence ends when Your Content is deleted from our systems, subject to backups and provider copies described in the Privacy Policy. We do not claim ownership of Your Content and we do not use it to train a SAMURA-owned model.

[LEGAL REVIEW: confirm licence scope, moral rights wording, and whether any broader licence is needed for sharing links, support, or abuse review. Do not broaden beyond operational need.]

Do not submit passwords, private keys, payment card data, or other secrets to chat, documents, memories, file analysis, or scheduled task prompts. Connector tokens belong only in the connector settings provided for them. MCP tokens are forwarded for the single request you make and are not stored by the SAMURA server, but the MCP server you choose receives them.

## 6. AI output and your responsibility

SAMURA responses, research summaries, images, document drafts, file analyses, code patches, and scheduled task results are generated by third-party AI models, currently Google Gemini for the launch deployment, and may be inaccurate, incomplete, outdated, biased, insecure, or similar to output generated for others. Citations in research output do not guarantee that a source supports the statement or that the source itself is correct.

You must independently review output before relying on it or acting on it, especially for legal, medical, financial, employment, safety, engineering, or other consequential decisions. AI output is not professional advice. Generated code must be reviewed and tested before it is merged, executed, or deployed; a SAMURA-generated pull request is a proposal for your review, not a verified change.

As between you and us, and subject to third-party rights and applicable law, you may use output generated for you in your workspace. We do not promise that output is unique, accurate, non-infringing, legally cleared, or fit for a particular purpose. You are responsible for checking output against applicable law and third-party rights before publication or commercial use.

[LEGAL REVIEW: confirm output ownership and licence wording, AI transparency duties in launch markets, and any sector-specific restrictions.]

## 7. Connectors, agents, and automated actions

Optional connectors act only within the permissions you grant, but some permissions are broad. The GitHub connection requests `read:user`, `user:email`, and `repo` scopes; `repo` can reach private repositories you can access. A Vercel token has whatever power you gave it in Vercel. An MCP server you connect can do whatever its tools allow with the arguments you send.

Where the product asks for your approval before a write action, such as publishing a GitHub branch and pull request or saving agent-proposed content, the action proceeds only after that approval. You are responsible for reviewing the exact action, repository, branch, and content before approving. SAMURA does not merge pull requests or deploy your projects on its own initiative under the current feature set. [PRODUCT AND LEGAL REVIEW: re-confirm this sentence against the launch build, including the agent planner and connector execution routes.]

Scheduled tasks run automatically at the interval you set, including while you are signed out, and send the task prompt to the configured AI and search providers. You are responsible for the prompt, for disabling tasks you no longer want, and for reviewing results. Runs can fail, be delayed, be skipped if a previous run is still in progress, or produce wrong output. SAMURA does not guarantee that a scheduled task runs at an exact time or at all.

The optional Google Drive connector, where enabled, requests only the per-file `drive.file` scope plus `openid` and `email`; it cannot browse or search your whole Drive. The optional Slack connector, where enabled, requests the `search:read` user scope to search messages you can already see. Both are separate from sign-in and act only when you connect and use them.

Disconnecting a connector deletes SAMURA's stored credential. GitHub disconnection also attempts grant revocation and reports whether it was confirmed. Google Drive and Slack disconnection make best-effort revocation requests. Vercel disconnection does not revoke the token at Vercel. Deleting your account does not revoke grants or tokens at GitHub, Vercel, Google, or Slack. Revoke access at the provider as well if you want the credential invalidated everywhere.

## 8. Sharing links

A conversation sharing link lets anyone with the link read that conversation until it expires or you revoke it. You are responsible for who you send links to and for the content of shared conversations. We may disable a sharing link that violates these Terms or applicable law.

## 9. Third-party services

SAMURA depends on third-party providers, including Clerk, Google, Neon, Vercel, AI and search providers, GitHub, and any MCP server you connect. Their services, models, limits, and terms can change or become unavailable, and features that depend on them may stop working. We are not responsible for a third party's independent acts, but nothing in these Terms excludes our responsibility for our own breach of these Terms or applicable law.

## 10. Availability and changes to the service

SAMURA is provided on an "as available" basis at this stage. We may maintain, modify, suspend, or discontinue features, models, or the service, and we may set or change usage limits and rate limits to protect the service and control provider costs. Where a change materially reduces a feature you rely on, we will give reasonable notice where practicable. We do not guarantee backups of Your Content; keep your own copies of anything important, using the account export where helpful.

## 11. Suspension, termination, and account deletion

We may restrict, suspend, or terminate your access where reasonably necessary to address a security threat, unlawful use, a material breach of these Terms, abuse of provider resources, or a legal obligation. Where practicable and lawful, we will give notice and a chance to respond or appeal by email to bakande11@gmail.com. [LEGAL REVIEW: confirm notice, appeal, and consumer rights wording for launch markets.]

You may stop using SAMURA at any time and may delete your account in the product by typing the confirmation phrase required. Account deletion deletes your SAMURA workspace data and stored connector credentials from the SAMURA database. It does not delete your Clerk or Google identity, provider-side copies, backups, or content you shared through links that others copied, as explained in the Privacy Policy. Export your data before deleting if you want a copy.

Sections that by their nature should survive termination, including content licences already exercised, AI output responsibility, disclaimers, liability limits, and governing law, survive termination.

## 12. Intellectual property

SAMURA, its software, branding, and documentation are owned by the operator or its licensors. These Terms do not grant you rights in SAMURA branding or software beyond using the service as provided. You must not copy, distribute, reverse engineer, or exploit protected elements of the service except where applicable law or an open-source licence permits it. Open-source components remain under their own licences.

If you believe content in SAMURA infringes your rights, contact bakande11@gmail.com with enough detail to identify the content and your rights. [LEGAL REVIEW: confirm a copyright notice and takedown process, including any designated agent requirements for launch markets.]

## 13. Disclaimers

To the maximum extent permitted by applicable law, SAMURA is provided "as is" and "as available", without warranties of accuracy, fitness for a particular purpose, non-infringement, uninterrupted availability, or that output is free of errors. Nothing in these Terms excludes warranties, rights, or liability that cannot be excluded under applicable law, including mandatory consumer rights.

## 14. Limitation of liability

[LEGAL REVIEW REQUIRED BEFORE PUBLICATION: counsel to draft the liability cap, excluded loss categories, and any indemnity for Nigerian law and each launch market. The draft position to be tested is: to the maximum extent permitted by law, neither party is liable for indirect or consequential loss, and our total liability arising from SAMURA is capped at the greater of the amount you paid us for SAMURA in the 12 months before the claim and a fixed naira amount counsel sets. Because SAMURA is currently free, counsel must confirm whether a low cap is enforceable and fair, and must carve out liability that cannot be limited, such as fraud, wilful misconduct, death or personal injury caused by negligence where applicable, and data protection liability that cannot be excluded. Do not publish a blanket exclusion for data breaches, AI output harm, or third-party conduct.]

## 15. Governing law and disputes

These Terms are governed by the laws of the Federal Republic of Nigeria. [LEGAL REVIEW: confirm governing law, venue, arbitration or court process, language, and preservation of mandatory consumer rights for users outside Nigeria before publication. Do not publish a venue clause that is ineffective or unlawful for the users actually served.]

Before starting formal proceedings, contact bakande11@gmail.com so we can try to resolve the dispute informally.

## 16. Changes to these Terms

We will update the effective date when these Terms change. For material changes we will give reasonable notice in the product or by email before the change takes effect. If you continue to use SAMURA after a change takes effect, you accept the updated Terms, except where applicable law requires your express consent. [LEGAL REVIEW: confirm change-of-terms mechanics and whether re-acceptance must be captured in the product.]

## 17. General

If any part of these Terms is held unenforceable, the rest remains in effect and the unenforceable part will be read down to the minimum extent needed. Our failure to enforce a provision is not a waiver. You may not assign these Terms without our consent; we may assign them to a successor operator of SAMURA with notice to you. [LEGAL REVIEW: confirm assignment, entire agreement, and third-party beneficiary wording.]

## 18. Contact

Operator: NSOS Technology, operated by Olori-oko Ventures, Nigeria
Address: [INSERT VERIFIED ADDRESS]
Email: bakande11@gmail.com

---

## Appendix A. Items needing Nigerian legal review before public launch

Remove this appendix before publication. Each item is a blocker unless counsel records why it is not.

1. Legal identity and capacity: registered name and status of Olori-oko Ventures, relationship to NSOS Technology, address, and authority to contract for SAMURA.
2. Acceptance mechanics: clickwrap or browsewrap design, version display, evidence retention, re-acceptance on material change, and incorporation and precedence of the Privacy Policy and Acceptable Use and AI Disclosure document.
3. Eligibility: minimum age, age assurance, organisation accounts, and any sector or country restrictions at launch.
4. Consumer protection: fairness of disclaimers, liability cap, suspension and termination rights, change-of-terms clause, and governing law and venue for Nigerian and any non-Nigerian users.
5. Liability and indemnity drafting: section 14 in full, including the free-service cap, carve-outs, and insurance position.
6. AI output rights: ownership, licence, non-infringement position, AI transparency duties, and regulated-advice restrictions.
7. Connector and automation risk: broad GitHub `repo` scope, Vercel token power, MCP forwarding, agent approval steps, scheduled task unattended runs, and the exact point at which user approval is required before any write action.
8. Content licence and moderation: scope of the operational licence, sharing-link responsibility, complaint and takedown process, and repeat-infringer policy if required.
9. Paid launch readiness: pricing, tax, renewal, cancellation, refund, and payment terms before any charge is introduced.
10. Data protection alignment: consistency with the Privacy Policy, NDPA duties, deletion and export limits, and breach liability.
11. Intellectual property: SAMURA name and logo rights, open-source licence compliance in the deployed build, and third-party model output terms.
12. Google requirements: these Terms must be live at a stable URL and linked from the Google consent screen and homepage before brand verification. See docs/GOOGLE_CONSENT_PUBLISHING.md.
