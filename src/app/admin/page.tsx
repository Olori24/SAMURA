import Link from "next/link";
import { notFound } from "next/navigation";
import { count, desc, eq, gte, sum } from "drizzle-orm";
import { getDb } from "@/db";
import { usageRecords, users } from "@/db/schema";
import { isAdminEmail, usageWindowStart } from "@/lib/admin-access";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Read-only operator surface (gap audit P0 #4). No mutations, no plan or
// billing controls, no message content. Access fails closed unless the
// signed-in email is listed in SAMURA_ADMIN_EMAILS. Non-admins get a 404 so
// the route does not advertise itself.
export default async function AdminPage() {
  const session = await getSession().catch(() => null);
  if (!session || !isAdminEmail(session.user.email, process.env.SAMURA_ADMIN_EMAILS)) {
    notFound();
  }

  const db = getDb();
  const since = usageWindowStart(30);

  const [[userTotal], [usageTotal], byProvider, byStatus, topUsers] = await Promise.all([
    db.select({ value: count() }).from(users),
    db
      .select({
        requests: count(),
        inputTokens: sum(usageRecords.inputTokens),
        outputTokens: sum(usageRecords.outputTokens),
        estimatedCostMicrousd: sum(usageRecords.estimatedCostMicrousd),
      })
      .from(usageRecords)
      .where(gte(usageRecords.createdAt, since)),
    db
      .select({
        provider: usageRecords.provider,
        model: usageRecords.model,
        requests: count(),
        estimatedCostMicrousd: sum(usageRecords.estimatedCostMicrousd),
      })
      .from(usageRecords)
      .where(gte(usageRecords.createdAt, since))
      .groupBy(usageRecords.provider, usageRecords.model)
      .orderBy(desc(count()))
      .limit(20),
    db
      .select({ status: usageRecords.status, requests: count() })
      .from(usageRecords)
      .where(gte(usageRecords.createdAt, since))
      .groupBy(usageRecords.status)
      .orderBy(desc(count())),
    db
      .select({
        email: users.email,
        requests: count(),
        estimatedCostMicrousd: sum(usageRecords.estimatedCostMicrousd),
      })
      .from(usageRecords)
      .innerJoin(users, eq(users.id, usageRecords.userId))
      .where(gte(usageRecords.createdAt, since))
      .groupBy(users.email)
      .orderBy(desc(count()))
      .limit(20),
  ]);

  const costUsd = Number(usageTotal?.estimatedCostMicrousd ?? 0) / 1_000_000;
  const cards: Array<[string, string]> = [
    ["Users (all time)", String(userTotal?.value ?? 0)],
    ["Usage requests (30 days)", String(usageTotal?.requests ?? 0)],
    ["Input tokens (30 days)", String(usageTotal?.inputTokens ?? 0)],
    ["Output tokens (30 days)", String(usageTotal?.outputTokens ?? 0)],
    ["Estimated provider cost (30 days)", "$" + costUsd.toFixed(4)],
  ];

  return (
    <main className="min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/chat" className="inline-flex min-h-11 items-center text-sm text-slate-400 hover:text-white">
          Back to SAMURA
        </Link>
        <header className="mb-8 mt-4">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA operator view</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Usage, read-only.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
            Last 30 days from usage records. Cost is the stored estimate in micro-USD, not a provider invoice.
            Rows without token or cost data count as requests only. This page cannot change users, plans or data.
          </p>
        </header>

        <section aria-label="Totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold">{value}</p>
            </article>
          ))}
        </section>

        <AdminTable
          title="By provider and model"
          head={["Provider", "Model", "Requests", "Est. cost (USD)"]}
          rows={byProvider.map((row) => [
            row.provider,
            row.model,
            String(row.requests),
            "$" + (Number(row.estimatedCostMicrousd ?? 0) / 1_000_000).toFixed(4),
          ])}
        />
        <AdminTable
          title="By status"
          head={["Status", "Requests"]}
          rows={byStatus.map((row) => [row.status, String(row.requests)])}
        />
        <AdminTable
          title="Top users by requests"
          head={["Email", "Requests", "Est. cost (USD)"]}
          rows={topUsers.map((row) => [
            row.email,
            String(row.requests),
            "$" + (Number(row.estimatedCostMicrousd ?? 0) / 1_000_000).toFixed(4),
          ])}
        />
        <p className="mt-6 text-xs leading-6 text-slate-500">
          Window starts {since.toISOString()}. Internal run-store rows, if any, appear under their provider and
          model names like any other usage row.
        </p>
      </div>
    </main>
  );
}

function AdminTable({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No usage recorded in the last 30 days.</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="bg-white/[0.04] text-xs uppercase tracking-[0.14em] text-slate-400">
              <tr>
                {head.map((cell) => (
                  <th key={cell} scope="col" className="px-4 py-3 font-bold">{cell}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-t border-white/[0.07]">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-4 py-3 text-slate-300">{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

