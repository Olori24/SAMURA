# SAMURA capability matrix

SAMURA is being built as an autonomous AI operating environment, not a
chatbot: objective in, verified work out, with evidence and approval gates.
This matrix is honest. Live means shipped and verified in production.
Partial means real but bounded. Planned means not built yet. Nothing here
claims a capability that does not exist.

Updated 20 December 2026.

## Intelligence

| Capability | State | Notes |
| --- | --- | --- |
| Chat and Code with complete output | Live | Auto-continuation past provider length limits and unclosed fences, downloadable complete files, bundle, save to Documents |
| Multi-model routing and fallback | Partial | Provider abstraction exists; automatic cross-provider fallback on failure is planned |
| Web research with citations | Live when configured | Gemini grounding or Tavily, source-linked answers |
| Image generation | Live when configured | Administrator provider key required |
| Voice typing and read aloud | Live | Browser speech APIs; real time duplex voice planned |

## Agent runtime

| Capability | State | Notes |
| --- | --- | --- |
| Objective planning and decomposition | Live | Planner chooses read tools, may propose one gated write |
| Parallel tool execution | Live | Read steps run in parallel, one retry on transient failure |
| Lifecycle states and checkpoints | Live | queued, planning, executing, verifying, correcting, blocked, needs approval, delivered, failed |
| Verification and correction | Live | Completeness, citations, failure disclosure checked; one correction round |
| Evidence trace | Live | Every tool call, result count and failure shown with the answer |
| Persistent run history and resume | Live | Append only run envelopes on the existing usage_record table, owner scoped, no migration. History, checkpoints, answer, evidence and approval state survive restart |
| Multi-agent workforce with roles | Partial | Supervisor delegates to researcher, browser operator, workspace analyst, developer and operations specialists in parallel, structured handoffs, conflict disclosure, verifier and writer synthesis. Specialists are read only and cannot change configuration, permissions, secrets or spend. Shared workspace files and workforce metrics planned |
| Durable queues, workers, heartbeat, watchdog | Partial | Agent runs can be queued and persist, every checkpoint is a heartbeat, stale active runs read as blocked and resumable, retry with backoff up to 3 attempts. Background worker that starts queued agent runs without the owner present is planned: it needs a migration for an agent_run table plus a cron discovery row level security policy, approval required. Scheduled tasks already run on daily cron plus catch-up |

## Virtual computer

| Capability | State | Notes |
| --- | --- | --- |
| Terminal sandbox | Live | Isolated browser JavaScript worker, no network, 5 second limit |
| API explorer | Live | Read only GET against signed in SAMURA APIs |
| Files and documents | Live | Account documents, export, complete file delivery from chat |
| Browser automation with evidence | Partial | Guarded page read is live: public HTTPS only, private and reserved addresses blocked at URL and DNS level, redirects revalidated, size cap, timeout, content type allowlist, title and text extraction, status, byte count and sha256 evidence hash stored with the run. No JavaScript execution, clicking, forms or screenshots until a free sandboxed browser service is approved and connected. DNS rebinding between check and connect remains a known residual risk |
| Snapshots and restore | Planned | Workspace snapshots with the durable run store |

## Memory

| Capability | State | Notes |
| --- | --- | --- |
| Persistent memory | Live | User controlled, used across chat and agent |
| Correction and deletion | Live | Edit and delete from workspace; agent writes need approval |
| Projects and assistants | Live | Scoped context and custom assistants |

## Tool integrations

| Integration | State | Permissions |
| --- | --- | --- |
| GitHub | Live when connected | OAuth, inspect, reviewed patch, branch and draft PR only after approval; agent reads repositories |
| Vercel | Live when connected | OAuth read only projects and deployments; agent reads deployment state; no deploy from SAMURA |
| MCP servers | Live | Any public HTTPS server, token request only, private ranges blocked |
| Google Drive | Setup required | drive.file scope only |
| Slack | Setup required | Search only, never posts as user |
| Email, calendar, database, cloud, messaging | Planned | Schema-first tools with per-tool permissions and audit |

## Security

| Control | State |
| --- | --- |
| Approval before write, publish, deploy, delete, spend | Live |
| Tenant isolation | Live in code; Issue 59 row level security negative tests still open |
| Secrets never returned to browser | Live; connector tokens encrypted at rest |
| Sandbox for code execution | Live; no network, time limit, worker isolation |
| Rate limits and quotas | Live per user on agent and chat routes |
| Audit log | Partial; durable run envelopes, checkpoints, handoffs and evidence live on existing storage, dedicated audit table planned with the agent_run migration |
| RBAC | Partial; account scoped today, team roles planned |

## Command center

| Surface | State |
| --- | --- |
| Studio: agent, terminal, GitHub, connectors, documents, workspace | Live, mobile first with floating pill navigation |
| Live workforce monitor | Partial | Studio Agent shows workforce handoffs, browser evidence, checkpoints and stored run history with resume. Real time streaming monitor planned |
| Integrations and audit settings | Partial; connectors live, audit view planned |

## Build order

1. Agent run migration, approval required: dedicated agent_run table,
   cron discovery row level security policy, background queue worker that
   starts queued runs without the owner present, dedicated audit table.
2. Workforce shared workspace files and metrics.
3. Browser automation sandbox with screenshot evidence, pinned address
   fetch to close the DNS rebinding residual risk.
4. Email, calendar, database and messaging tools behind schemas and approvals.
5. Team RBAC, quotas per workspace, public capability status page.

Free tools first. No spend, no new production provider, no migration and no
secret change without explicit approval. Production readiness is proven with
tests, signed in flows and mobile checks, never claimed from build success.
