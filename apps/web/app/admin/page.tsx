"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { SearchBar } from "@/components/SearchBar";
import { useConfirm } from "@/components/ConfirmProvider";
import { useToast } from "@/components/ToastProvider";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";

type Overview = { users: number; verified: number; disabled: number; signups24h: number; signups7d: number; active7d: number; clients: number; quotations: number; emailsSent7d: number; emailsFailed7d: number; failedLogins24h: number; databaseBytes: number; databaseLimitBytes: number; signup: { mode: string; maxUsers: number; effective: string } };
type User = { id: string; email: string; displayName: string; emailVerified: boolean; createdAt: string; lastLoginAt?: string; disabledAt?: string; clients: number; quotations: number; isAdmin: boolean };
type Invite = { id: string; label?: string; maxUses: number; uses: number; expiresAt?: string; createdAt: string; used: boolean; expired: boolean };
const mb = (b: number) => (b / 1048576).toFixed(1) + " MB";
const day = (v?: string) => v ? new Date(v).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

export default function Admin() {
  const router = useRouter(), confirm = useConfirm(), { toast } = useToast();
  const [overview, setOverview] = useState<Overview>(), [users, setUsers] = useState<{ items: User[]; total: number }>({ items: [], total: 0 });
  const [invites, setInvites] = useState<Invite[]>([]), [query, setQuery] = useState(""), [input, setInput] = useState(""), [filter, setFilter] = useState(""), [error, setError] = useState("");
  const [mode, setMode] = useState("open"), [max, setMax] = useState(0), [label, setLabel] = useState(""), [uses, setUses] = useState(1), [days, setDays] = useState(14), [fresh, setFresh] = useState("");

  const load = useCallback(async () => {
    try {
      const [o, u, i] = await Promise.all([api<Overview>("/admin/overview"), api<{ items: User[]; total: number }>("/admin/users?pageSize=50&sort=newest&status=" + filter + "&query=" + encodeURIComponent(query)), api<Invite[]>("/admin/invites")]);
      setOverview(o); setUsers(u); setInvites(i); setMode(o.signup.mode); setMax(o.signup.maxUsers); setError("");
    } catch (e) {
      // Anyone who is not an administrator is simply sent back to the dashboard.
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) router.replace("/dashboard/");
      else setError(e instanceof Error ? e.message : "Could not load the admin console.");
    }
  }, [filter, query, router]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<unknown>) { try { await fn(); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Action failed."); } }
  const remove = async (u: User) => {
    if (await confirm({ title: "Delete " + u.email + "?", message: "Permanently deletes this account and ALL its clients, quotations and files. This cannot be undone.", confirmLabel: "Delete user", tone: "danger" }))
      void run(() => api("/admin/users/" + u.id, { method: "DELETE" }));
  };
  const newInvite = () => run(async () => {
    const r = await api<{ code: string }>("/admin/invites", { method: "POST", body: JSON.stringify({ label, maxUses: uses, expiresInDays: days }) });
    setFresh(r.code); setLabel("");
  });
  const dbPct = overview ? Math.min(100, Math.round(overview.databaseBytes / overview.databaseLimitBytes * 100)) : 0;

  return <Shell>
    <header className="topbar"><div><div className="eyebrow">Owner console</div><h1 className="title">Admin</h1><p className="muted">Control who can sign up, watch storage, and remove abusive accounts.</p></div>
      <button className="button secondary" onClick={() => run(() => api("/admin/cleanup", { method: "POST" }))}>Run clean-up now</button></header>
    {error && <div className="error-notice" role="alert">{error}</div>}
    {overview && <>
      <section className="kpis">
        <div className="kpi"><div className="kpi-label">Users</div><div className="kpi-value">{overview.users}</div><div className="kpi-sub">{overview.verified} verified · {overview.disabled} disabled</div></div>
        <div className="kpi info"><div className="kpi-label">New sign-ups</div><div className="kpi-value">{overview.signups24h}</div><div className="kpi-sub">last 24 h · {overview.signups7d} in 7 days</div></div>
        <div className="kpi good"><div className="kpi-label">Active (7 d)</div><div className="kpi-value">{overview.active7d}</div><div className="kpi-sub">{overview.clients} clients · {overview.quotations} quotations</div></div>
        <div className={"kpi " + (overview.failedLogins24h > 50 ? "warn" : "")}><div className="kpi-label">Failed logins (24 h)</div><div className="kpi-value">{overview.failedLogins24h}</div><div className="kpi-sub">{overview.emailsSent7d} emails sent · {overview.emailsFailed7d} failed (7 d)</div></div>
        <div className={"kpi " + (dbPct > 80 ? "warn" : "info")}><div className="kpi-label">Database</div><div className="kpi-value">{mb(overview.databaseBytes)}</div><div className="kpi-sub">{dbPct}% of {mb(overview.databaseLimitBytes)} free tier</div></div>
      </section>

      <section className="card stack"><h2>Sign-up control</h2>
        <p className="muted">Stops bots and keeps the free database small. “Invite only” needs a code to register; “Closed” blocks everyone new. Currently <b>{overview.signup.effective}</b>.</p>
        <form className="form-grid" onSubmit={e => { e.preventDefault(); void run(() => api("/admin/settings", { method: "PUT", body: JSON.stringify({ signupMode: mode, maxUsers: max }) })); }}>
          <label className="field">Mode<select value={mode} onChange={e => setMode(e.target.value)}><option value="open">Open — anyone can register</option><option value="invite">Invite only</option><option value="closed">Closed</option></select></label>
          <label className="field">Maximum users (0 = no limit)<input type="number" min={0} max={1000000} value={max} onChange={e => setMax(Number(e.target.value))} /></label>
          <div className="form-actions"><button className="button">Save sign-up settings</button></div>
        </form></section>

      <section className="card stack"><h2>Invitation codes</h2>
        {fresh && <div className="notice" role="status">New code (shown once — copy it now): <b className="mono">{fresh}</b> <button className="link-button" onClick={() => { void navigator.clipboard?.writeText(fresh); toast("Code copied."); }}>Copy</button></div>}
        <form className="form-grid" onSubmit={e => { e.preventDefault(); void newInvite(); }}>
          <label className="field">Label (who is it for?)<input maxLength={60} value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Priya – design studio" /></label>
          <label className="field">Uses<input type="number" min={1} max={1000} value={uses} onChange={e => setUses(Number(e.target.value))} /></label>
          <label className="field">Expires in (days, 0 = never)<input type="number" min={0} max={365} value={days} onChange={e => setDays(Number(e.target.value))} /></label>
          <div className="form-actions"><button className="button">Create invitation code</button></div>
        </form>
        {invites.length > 0 && <div className="table-wrap"><table className="table data-table"><thead><tr><th>Label</th><th>Used</th><th>Expires</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{invites.map(i => <tr key={i.id}><td className="cell-main">{i.label || <span className="muted">No label</span>}</td><td data-label="Used">{i.uses}/{i.maxUses}{i.used && <span className="hint"> · used up</span>}</td><td data-label="Expires">{i.expired ? <span className="hint late">Expired</span> : day(i.expiresAt)}</td>
            <td className="cell-actions"><button className="button secondary small danger" onClick={() => run(() => api("/admin/invites/" + i.id, { method: "DELETE" }))}>Revoke</button></td></tr>)}</tbody></table></div>}
      </section>

      <section className="card list-card"><h2>Users ({users.total})</h2>
        <div className="list-toolbar"><SearchBar label="Search users" placeholder="Search by email or name" value={input} onChange={setInput} onSubmit={() => setQuery(input.trim())} onClear={() => { setInput(""); setQuery(""); }} />
          <label className="sort-field">Show<select value={filter} onChange={e => setFilter(e.target.value)}><option value="">All users</option><option value="unverified">Unverified</option><option value="disabled">Disabled</option></select></label></div>
        <div className="table-wrap"><table className="table data-table"><thead><tr><th>User</th><th>Joined</th><th>Last login</th><th className="num">Clients / quotes</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{users.items.map(u => <tr key={u.id}><td className="cell-main"><b>{u.displayName}</b>{u.isAdmin && <span className="badge"> admin</span>}<br /><span className="muted">{u.email}</span> {!u.emailVerified && <span className="hint warn">unverified</span>}{u.disabledAt && <span className="hint late"> disabled</span>}</td>
            <td data-label="Joined">{day(u.createdAt)}</td><td data-label="Last login">{day(u.lastLoginAt)}</td><td className="num" data-label="Clients / quotes">{u.clients} / {u.quotations}</td>
            <td className="cell-actions">{!u.isAdmin && <div className="inline-actions">
              {u.disabledAt ? <button className="button secondary small" onClick={() => run(() => api("/admin/users/" + u.id + "/enable", { method: "POST" }))}>Enable</button>
                : <button className="button secondary small" onClick={() => run(() => api("/admin/users/" + u.id + "/disable", { method: "POST" }))}>Disable</button>}
              <button className="button secondary small danger" onClick={() => remove(u)}>Delete</button></div>}</td></tr>)}</tbody></table></div>
      </section>
    </>}
  </Shell>;
}
