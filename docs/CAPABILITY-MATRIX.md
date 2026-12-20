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
| Persistent run history and resume | Planned | Needs durable run table; scheduled tasks already persist |
| Multi-agent workforce with roles | Planned | Supervisor plus specialist agents, shared workspace, metrics |
| Durable queues, workers, heartbeat, watchdog | Partial | Daily cron plus catch-up for scheduled tasks; queue workers planned |

## Virtual computer

| Capability | State | Notes |
| --- | --- | --- |
| Terminal sandbox | Live | Isolated browser JavaScript worker, no network, 5 second limit |
| API explorer | Live | Read only GET against signed in SAMURA APIs |
| Files and documents | Live | Account documents, export, complete file delivery from chat |
| Browser automation with evidence | Planned | Needs sandboxed browser service; screenshots as evidence |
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
| Audit log | Partial; run checkpoints and traces live, durable audit table planned |
| RBAC | Partial; account scoped today, team roles planned |

## Command center

| Surface | State |
| --- | --- |
| Studio: agent, terminal, GitHub, connectors, documents, workspace | Live, mobile first with floating pill navigation |
| Live workforce monitor | Planned with multi-agent runtime |
| Integrations and audit settings | Partial; connectors live, audit view planned |

## Build order

1. Durable run store: persisted runs, checkpoints, evidence, resume, audit.
2. Queue workers with heartbeat, watchdog and recovery on free infrastructure.
3. Multi-agent supervisor with specialist roles and shared workspace.
4. Browser automation sandbox with screenshot evidence.
5. Email, calendar, database and messaging tools behind schemas and approvals.
6. Team RBAC, quotas per workspace, public capability status page.

Free tools first. No spend, no new production provider, no migration and no
secret change without explicit approval. Production readiness is proven with
tests, signed in flows and mobile checks, never claimed from build success.
