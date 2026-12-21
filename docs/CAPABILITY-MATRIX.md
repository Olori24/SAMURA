# SAMURA capability matrix

SAMURA is being built as an autonomous AI operating environment, not a
chatbot: objective in, verified work out, with evidence and approval gates.
This matrix is honest. Live means shipped and verified in production.
Partial means real but bounded. Planned means not built yet. Nothing here
claims a capability that does not exist.

Updated 21 December 2026.

## Intelligence

| Capability | State | Notes |
| --- | --- | --- |
| Chat and Code with complete output | Live | Auto-continuation past provider length limits and unclosed fences, downloadable complete files, bundle, save to Documents |
| Multi-model routing and fallback | Live | Agent synthesis tries the selected route first, then other configured routes with smaller budgets and chunk continuation (PR 98 and 99). Empty answers fail the attempt, never deliver empty |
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
| Persistent run history and resume | Live | Dedicated agent_run table (migration 0009) with agent_run_audit trail, owner scoped row level security, legacy usage_record envelopes still readable. History, checkpoints, answer, evidence and approval state survive restart |
| Multi-agent workforce with roles | Partial | Supervisor delegates to researcher, browser operator, workspace analyst, developer and operations specialists in parallel, structured handoffs, conflict disclosure, verifier and writer synthesis. Specialists are read only and cannot change configuration, permissions, secrets or spend. Opened runs show workforce metrics and one shared artifact list from stored checkpoints, handoffs, files, sources and evidence |
| Durable queues, workers, heartbeat, watchdog | Live | Queued runs start in the background without the owner present: immediate worker start after queueing plus twice daily cron discovery on the free Hobby plan (06:00 backstop and 18:00 worker, UTC). Atomic claim prevents double runs, every checkpoint is a heartbeat, stale active runs are recovered by the worker, retry with backoff up to 3 attempts, gated actions stop at needs approval |

## Virtual computer

| Capability | State | Notes |
| --- | --- | --- |
| Logical sandbox per agent run | Live | Named manifest stored with every new run: run scoped owner only workspace, guarded public HTTPS read only with private ranges blocked, read tool allowlist copied from the plan, approval categories, limits and retention expiry. Studio Agent shows the sandbox panel and event log. This is a logical boundary, not a separate virtual computer |
| Terminal sandbox | Live | Isolated browser JavaScript worker, no network, 5 second limit |
| Run export and destroy | Live | Owner downloads the full run record as JSON, then destroys the run workspace with an exact confirm word. Destroy deletes the agent_run row and legacy envelopes in one owner transaction and leaves a content free tombstone with run id, event, actor and time. Active runs with a fresh heartbeat refuse |
| Sandbox retention | Live, manual only | Terminal runs become destroy eligible 30 days after finishing and are labelled in history. Automatic deletion is off. A run waiting for approval never expires |
| Separate virtual computer per run | Planned | Provider contract defined with create, execute read tool, snapshot, destroy and event log. Only the logical provider is implemented. A real browser, container or VM needs an approved provider proving isolation, egress control, secret handling, snapshot restore, destroy verification and cost caps |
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
| Audit log | Live for agent runs; agent_run_audit records every state change, worker claim, recovery and owner approval, owner scoped. Studio Agent shows a readable event log from checkpoints, trace, handoffs and browser evidence. Broader product audit view planned |
| RBAC | Partial; account scoped today, team roles planned |

## Command center

| Surface | State |
| --- | --- |
| Studio: agent, terminal, GitHub, connectors, documents, workspace | Live, mobile first with floating pill navigation |
| Live workforce monitor | Partial | Studio Agent shows workforce handoffs, metrics, run artifacts, browser evidence, checkpoints and stored run history with resume. Real time streaming monitor planned |
| Public capability status | Live | /capabilities reads the same registry as the signed in API and shows state only, never private configuration |
| Integrations and audit settings | Partial; connectors live, audit view planned |

## Build order

1. Signed in build delivery proof: complete openable files from a fresh logistics run.
2. Browser automation sandbox with screenshot evidence, pinned address
   fetch to close the DNS rebinding residual risk.
3. Email, calendar, database and messaging tools behind schemas and approvals.
4. Team RBAC and quotas per workspace.

Free tools first. No spend, no new production provider and no secret change
without explicit approval. Migration 0009 was approved by Bolaji on
20 December 2026. Production readiness is proven with
tests, signed in flows and mobile checks, never claimed from build success.
