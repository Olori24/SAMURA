import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const users = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  status: varchar("status", { length: 24 }).notNull().default("active"),
  // Clerk identity linked to this local row; null for Better Auth-only users.
  clerkUserId: text("clerk_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("user_email_unique").on(t.email), uniqueIndex("user_clerk_user_id_unique").on(t.clerkUserId)]);

export const sessions = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [index("session_user_id_idx").on(t.userId)]);

export const accounts = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("account_user_id_idx").on(t.userId)]);

export const verifications = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("verification_identifier_idx").on(t.identifier)]);

export const projects = pgTable("project", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull().default(""),
  instructions: text("instructions").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("project_owner_updated_idx").on(t.userId, t.updatedAt),
  check("project_name_check", sql`length(trim(${t.name})) BETWEEN 1 AND 120`)]);

export const assistants = pgTable("assistant", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull().default(""),
  instructions: text("instructions").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("assistant_owner_updated_idx").on(t.userId, t.updatedAt),
  check("assistant_name_check", sql`length(trim(${t.name})) BETWEEN 1 AND 120`)]);

export const conversations = pgTable("conversation", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  assistantId: uuid("assistant_id").references(() => assistants.id, { onDelete: "set null" }),
  title: varchar("title", { length: 160 }).notNull().default("New conversation"),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("conversation_owner_updated_idx").on(t.userId, t.updatedAt)]);

export const messages = pgTable("message", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: varchar("role", { length: 16 }).notNull(),
  content: text("content").notNull(),
  status: varchar("status", { length: 24 }).notNull().default("complete"),
  model: varchar("model", { length: 120 }),
  provider: varchar("provider", { length: 48 }),
  elapsedMs: integer("elapsed_ms"),
  firstTokenMs: integer("first_token_ms"),
  requestId: uuid("request_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("message_conversation_order_idx").on(t.conversationId, t.createdAt),
  uniqueIndex("message_user_request_unique").on(t.userId, t.requestId),
]);

export const usageRecords = pgTable("usage_record", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  provider: varchar("provider", { length: 48 }).notNull(),
  model: varchar("model", { length: 120 }).notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  status: varchar("status", { length: 24 }).notNull(),
  estimatedCostMicrousd: integer("estimated_cost_microusd"),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("usage_user_created_idx").on(t.userId, t.createdAt)]);


export const apiRateLimits = pgTable("api_rate_limit", {
  bucketKey: varchar("bucket_key", { length: 64 }).primaryKey(),
  requestCount: integer("request_count").notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [
  index("api_rate_limit_expires_idx").on(t.expiresAt),
  check("api_rate_limit_bucket_key_check", sql`length(${t.bucketKey}) = 64`),
  check("api_rate_limit_request_count_check", sql`${t.requestCount} > 0`),
]);

export const userDocuments = pgTable("user_document", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 120 }).notNull().default("Untitled document"),
  format: varchar("format", { length: 16 }).notNull().default("markdown"),
  content: text("content").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("user_document_owner_updated_idx").on(t.userId, t.updatedAt),
  check("user_document_format_check", sql`${t.format} IN ('markdown', 'text')`),
  check("user_document_title_check", sql`length(trim(${t.title})) BETWEEN 1 AND 120`),
]);

export const memories = pgTable("memory", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("memory_owner_updated_idx").on(t.userId, t.updatedAt),
  check("memory_content_check", sql`length(trim(${t.content})) BETWEEN 1 AND 2000`)]);

export const scheduledTasks = pgTable("scheduled_task", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 160 }).notNull(),
  prompt: text("prompt").notNull(),
  intervalMinutes: integer("interval_minutes").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }).notNull(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStatus: varchar("last_status", { length: 24 }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("scheduled_task_owner_next_idx").on(t.userId, t.nextRunAt),
  check("scheduled_task_interval_check", sql`${t.intervalMinutes} BETWEEN 15 AND 43200`),
  check("scheduled_task_title_check", sql`length(trim(${t.title})) BETWEEN 1 AND 160`)]);

export const scheduledTaskRuns = pgTable("scheduled_task_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").notNull().references(() => scheduledTasks.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: varchar("status", { length: 24 }).notNull(),
  trigger: varchar("trigger", { length: 24 }).notNull(),
  result: text("result"),
  error: text("error"),
  documentId: uuid("document_id"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [index("scheduled_task_run_owner_started_idx").on(t.userId, t.startedAt),
  index("scheduled_task_run_task_started_idx").on(t.taskId, t.startedAt),
  check("scheduled_task_run_status_check", sql`${t.status} IN ('running','succeeded','failed')`),
  check("scheduled_task_run_trigger_check", sql`${t.trigger} IN ('cron','manual','catchup')`)]);

export const conversationShares = pgTable("conversation_share", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("conversation_share_token_unique").on(t.tokenHash),
  index("conversation_share_owner_idx").on(t.userId, t.conversationId),
  check("conversation_share_token_check", sql`length(${t.tokenHash}) = 64`)]);

export const agentRuns = pgTable("agent_run", {
  id: uuid("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  goal: text("goal").notNull(),
  state: varchar("state", { length: 24 }).notNull(),
  attempt: integer("attempt").notNull().default(1),
  envelope: jsonb("envelope").notNull(),
  claimToken: uuid("claim_token"),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }).notNull().defaultNow(),
  nextRetryAt: timestamp("next_retry_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("agent_run_queue_idx").on(t.state, t.nextRetryAt, t.heartbeatAt, t.createdAt),
  index("agent_run_owner_updated_idx").on(t.userId, t.updatedAt),
  check("agent_run_state_check", sql`${t.state} IN ('queued','planning','executing','verifying','correcting','blocked','needs_approval','delivered','failed')`),
  check("agent_run_attempt_check", sql`${t.attempt} BETWEEN 1 AND 3`),
]);

export const agentRunAudit = pgTable("agent_run_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull().references(() => agentRuns.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  event: varchar("event", { length: 48 }).notNull(),
  state: varchar("state", { length: 24 }).notNull(),
  actor: varchar("actor", { length: 24 }).notNull(),
  detail: text("detail").notNull().default(""),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("agent_run_audit_run_created_idx").on(t.runId, t.createdAt),
  index("agent_run_audit_owner_created_idx").on(t.userId, t.createdAt),
  check("agent_run_audit_actor_check", sql`${t.actor} IN ('owner','worker','cron','system')`),
]);
