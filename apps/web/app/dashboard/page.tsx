"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Shell } from "@/components/Shell";
import { SetupGuide } from "@/components/SetupGuide";
import { StatusBadge } from "@/components/StatusBadge";
import { api, money } from "@/lib/api";

type Dashboard = {
  metrics: { totalQuotations: number; drafts: number; sent: number; accepted: number; quotedValue: number; acceptedValue: number; pipelineValue: number; winRate: number | null; expiringSoon: number };
  trend: { month: string; total: number; count: number }[];
  recentQuotations: { id: string; number: string; campaignName: string; status: string; client: string; total: number; currency: string }[];
  recentClients: { id: string; name: string; company?: string }[];
  packages: { id: string; name: string; description?: string }[];
};
const monthName = (key: string) => new Date(key + "-01T00:00:00Z").toLocaleString("en", { month: "short", timeZone: "UTC" });
const compact = (n: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export default function Dashboard() {
  const [data, setData] = useState<Dashboard>(), [services, setServices] = useState(0), [currency, setCurrency] = useState("INR"), [error, setError] = useState("");
  async function load() {
    setError("");
    try {
      const [d, s, p] = await Promise.all([api<Dashboard>("/dashboard"), api<{ active: boolean }[]>("/deliverables"), api<{ currency: string }>("/profile")]);
      setData(d); setServices(s.filter(x => x.active).length); setCurrency(p.currency);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load overview."); }
  }
  useEffect(() => { void load(); }, []);

  const m = data?.metrics;
  const peak = Math.max(1, ...(data?.trend.map(t => t.total) ?? [1]));
  return <Shell>
    <header className="topbar"><div><div className="eyebrow">Your business, in focus</div><h1 className="title">Let’s turn your work into a proposal.</h1></div><Link className="button" href="/quotations/new">＋ Create quotation</Link></header>
    {error ? <div className="error-notice" role="alert">{error}<button className="button secondary" onClick={load}>Try again</button></div>
      : !data || !m ? <div className="skeleton-list" role="status" aria-label="Loading your workspace"><i /><i /><i /></div> : <>
        {m.totalQuotations === 0 && <SetupGuide services={services} clients={data.recentClients.length} quotations={m.totalQuotations} />}

        <section className="kpis" aria-label="Key numbers">
          <div className="kpi"><div className="kpi-label">Total quoted</div><div className="kpi-value">{money(m.quotedValue, currency)}</div><div className="kpi-sub">{m.totalQuotations} quotation{m.totalQuotations === 1 ? "" : "s"} · {m.drafts} draft{m.drafts === 1 ? "" : "s"}</div></div>
          <div className="kpi good"><div className="kpi-label">Won (accepted)</div><div className="kpi-value">{money(m.acceptedValue, currency)}</div><div className="kpi-sub">{m.accepted} accepted{m.winRate !== null ? ` · ${m.winRate}% win rate` : ""}</div></div>
          <div className="kpi info"><div className="kpi-label">Waiting for a reply</div><div className="kpi-value">{money(m.pipelineValue, currency)}</div><div className="kpi-sub">{m.sent} sent</div></div>
          <div className={"kpi" + (m.expiringSoon ? " warn" : "")}><div className="kpi-label">Expiring within 7 days</div><div className="kpi-value">{m.expiringSoon}</div><div className="kpi-sub">{m.expiringSoon ? <Link href="/quotations/?sort=expiry">Review them →</Link> : "Nothing urgent"}</div></div>
        </section>

        <section className="grid split">
          <div className="stack">
            <div className="card"><header className="topbar"><h2>Quoted value, last 6 months</h2><span className="muted">{currency}</span></header>
              <div className="trend" role="img" aria-label={"Quoted value per month: " + data.trend.map(t => `${monthName(t.month)} ${t.total}`).join(", ")}>
                {data.trend.map(t => <div className="trend-col" key={t.month}><div className={"trend-bar" + (t.total ? "" : " empty-bar")} style={{ height: `${Math.max(3, (t.total / peak) * 100)}%` }} title={`${monthName(t.month)}: ${money(t.total, currency)} (${t.count})`} /><div className="trend-value">{t.total ? compact(t.total) : "–"}</div><div className="trend-label">{monthName(t.month)}</div></div>)}
              </div></div>
            <div className="card"><header className="topbar"><h2>Recent quotations</h2><Link href="/quotations">View all →</Link></header>
              {data.recentQuotations.length ? <div className="table-wrap"><table className="table data-table"><thead><tr><th>Quotation</th><th>Status</th><th className="num">Total</th></tr></thead><tbody>{data.recentQuotations.map(q => <tr key={q.id}>
                <td><Link className="row-link" href={"/quotations/view/?id=" + q.id}><b>{q.campaignName}</b></Link><br /><span className="muted">{q.number} · {q.client}</span></td><td><StatusBadge status={q.status} /></td><td className="num"><b>{money(q.total, q.currency)}</b></td></tr>)}</tbody></table></div>
                : <div className="empty"><h2>Your next collaboration starts here.</h2><p>Follow the setup steps above, or create your first quotation and add everything as you go.</p><Link className="button" href="/quotations/new">Create quotation</Link></div>}</div>
          </div>
          <aside className="stack">
            <section className="card"><h2>Recent clients</h2>{data.recentClients.map(c => <p key={c.id}><Link href={"/quotations/?clientId=" + c.id}>{c.company || c.name} →</Link></p>)}{!data.recentClients.length && <p className="muted">Your client directory is empty.</p>}<Link className="button secondary" href="/clients">Manage clients</Link></section>
            <section className="card"><h2>Reusable packages</h2>{data.packages.map(p => <p key={p.id}>{p.name}</p>)}{!data.packages.length && <p className="muted">Optional bundles help you quote repeat work faster.</p>}<Link className="button secondary" href="/packages">Manage packages</Link></section>
          </aside>
        </section></>}
  </Shell>;
}
