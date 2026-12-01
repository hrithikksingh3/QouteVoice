"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, apiFile } from "@/lib/api";
import { breachCount } from "@/lib/breach";
import { deriveAuthKey } from "@/lib/kdf";
import { PasswordMeter } from "@/components/PasswordMeter";
import { useToast } from "@/components/ToastProvider";
import { useConfirm } from "@/components/ConfirmProvider";

type Storage = { clients: number; services: number; packages: number; quotations: number; archivedTotal: number };
type Activity = { activeSessions: number; events: { type: string; createdAt: string }[] };
const LABELS: Record<string, string> = {
  USER_REGISTERED: "Account created", LOGIN_SUCCESS: "Signed in", LOGIN_FAILED: "Failed sign-in attempt", PASSWORD_CHANGED: "Password changed",
  PASSWORD_CHANGE_FAILED: "Password change refused (wrong current password)", PASSWORD_RESET: "Password reset by email link", SESSIONS_REVOKED: "Signed out of all devices",
  EMAIL_VERIFIED: "Email verified", PROFILE_UPDATED: "Business settings updated", PROFILE_LOGO_UPDATED: "Logo updated", DATA_EXPORTED: "Data exported",
  QUOTATION_CREATED: "Quotation created", QUOTATION_UPDATED: "Quotation edited", QUOTATION_GENERATED: "Quotation downloaded", QUOTATION_SENT: "Quotation emailed",
  QUOTATION_EMAIL_FAILED: "Quotation email failed", CLIENT_CREATED: "Client added", CLIENT_UPDATED: "Client edited", CLIENT_ARCHIVED: "Client archived",
  DELIVERABLE_CREATED: "Service added", PACKAGE_CREATED: "Package added", DELIVERABLES_STARTER_ADDED: "Suggested services added",
};
const label = (type: string) => LABELS[type] || type.replaceAll("_", " ").toLowerCase().replace(/^./, c => c.toUpperCase());

export function AccountSecurity() {
  const router = useRouter(), { toast } = useToast(), confirm = useConfirm();
  const [storage, setStorage] = useState<Storage>();
  const [me, setMe] = useState<{ email: string; emailVerified: boolean }>(), [activity, setActivity] = useState<Activity>();
  const [current, setCurrent] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState("");
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [confirmText, setConfirmText] = useState(""), [deletePassword, setDeletePassword] = useState("");

  const refresh = () => api<Activity>("/account/activity").then(setActivity).catch(() => undefined);
  useEffect(() => { api<{ email: string; emailVerified: boolean }>("/auth/me").then(setMe).catch(() => undefined); void refresh(); api<Storage>("/account/storage").then(setStorage).catch(() => undefined); }, []);

  async function run(name: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(name); setError("");
    try { await work(); } catch (e) { const m = e instanceof Error ? e.message : "Something went wrong."; setError(m); toast(m, "error"); }
    finally { setBusy(""); }
  }

  const changePassword = (e: React.FormEvent) => { e.preventDefault(); void run("password", async () => {
    if (!me) return;
    if (next.length < 12) throw new Error("Use at least 12 characters for the new password.");
    if (next !== again) throw new Error("The two new passwords do not match.");
    if (await breachCount(next) > 0) throw new Error("That password appears in known data breaches. Please choose a different one.");
    await api("/account/change-password", { method: "POST", body: JSON.stringify({ currentPassword: await deriveAuthKey(me.email, current), newPassword: await deriveAuthKey(me.email, next) }) });
    setCurrent(""); setNext(""); setAgain(""); toast("Password changed. Your other devices were signed out."); void refresh();
  }); };

  const signOutEverywhere = () => run("sessions", async () => {
    if (!await confirm({ title: "Sign out everywhere?", message: "You will be signed out of every device, including this one.", confirmLabel: "Sign out all devices", tone: "danger" })) return;
    await api("/account/logout-all", { method: "POST" }); router.replace("/login");
  });

  const download = () => run("export", async () => {
    const blob = await apiFile("/account/export");
    const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = "quotevoice-export.json"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast("Your data was downloaded."); void refresh();
  });

  const deleteAccount = (e: React.FormEvent) => { e.preventDefault(); void run("delete", async () => {
    if (!me) return;
    await api("/account/delete", { method: "POST", body: JSON.stringify({ password: await deriveAuthKey(me.email, deletePassword), confirm: "DELETE" }) });
    router.replace("/register");
  }); };

  return <div className="stack">
    {error && <div className="error-notice" role="alert">{error}</div>}

    <section className="card stack settings-form"><div><span className="eyebrow">Sign-in</span><h2>Your account</h2></div>
      <p>Signed in as <b>{me?.email || "…"}</b> · {me?.emailVerified ? <span className="status status-accepted">Email verified</span> : <span className="status status-sent">Email not verified</span>}</p>
      {me && !me.emailVerified && <div><button className="button secondary" disabled={!!busy} onClick={() => run("verify", async () => { await api("/auth/request-verification", { method: "POST" }); toast("If your email is not verified, a link is on its way."); })}>Send verification email</button></div>}
    </section>

    <form className="card stack settings-form" onSubmit={changePassword}><div><h2>Change password</h2><p className="muted">Your password never leaves this browser. Other devices are signed out when you change it.</p></div>
      <div className="settings-grid">
        <label className="field">Current password<input type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} /></label>
        <label className="field">New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={next} onChange={e => setNext(e.target.value)} /><PasswordMeter value={next} /></label>
        <label className="field">Repeat new password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={again} onChange={e => setAgain(e.target.value)} /></label>
      </div>
      <div className="form-actions"><button className="button" disabled={!!busy || !me}>{busy === "password" ? "Updating…" : "Update password"}</button></div>
    </form>

    <section className="card stack settings-form"><div><h2>Devices &amp; activity</h2><p className="muted">{activity ? `${activity.activeSessions} active sign-in${activity.activeSessions === 1 ? "" : "s"}.` : "Loading…"} If something looks unfamiliar, sign out everywhere and change your password.</p></div>
      <div><button className="button secondary" disabled={!!busy} onClick={signOutEverywhere}>Sign out of all devices</button></div>
      {activity?.events.length ? <ul className="activity-list" aria-label="Recent activity">{activity.events.slice(0, 12).map((ev, i) => <li key={i}><span>{label(ev.type)}</span><time dateTime={ev.createdAt}>{new Date(ev.createdAt).toLocaleString()}</time></li>)}</ul> : null}
    </section>

    <section className="card stack settings-form"><div><h2>Storage</h2><p className="muted">QuoteVoice runs on a small free database, so deleting things you no longer need keeps everything fast for everyone.</p></div>
      {storage ? <div className="kpis"><div className="kpi"><div className="kpi-label">Clients</div><div className="kpi-value">{storage.clients}</div></div><div className="kpi"><div className="kpi-label">Services</div><div className="kpi-value">{storage.services}</div></div><div className="kpi"><div className="kpi-label">Packages</div><div className="kpi-value">{storage.packages}</div></div><div className="kpi"><div className="kpi-label">Quotations</div><div className="kpi-value">{storage.quotations}</div></div></div> : <p className="muted">Loading…</p>}
      {storage && storage.archivedTotal > 0 && <div className="warn-banner"><span>{storage.archivedTotal} old archived item{storage.archivedTotal === 1 ? "" : "s"} from an earlier version are still stored.</span>
        <button className="button secondary" disabled={!!busy} onClick={() => run("purge", async () => { if (!await confirm({ title: "Permanently remove archived items?", message: "This deletes " + storage.archivedTotal + " archived item(s) for good. They no longer appear anywhere in the app.", confirmLabel: "Remove permanently", tone: "danger" })) return; await api("/account/purge-archived", { method: "POST" }); setStorage(await api<Storage>("/account/storage")); })}>Remove them</button></div>}
    </section>

    <section className="card stack settings-form"><div><h2>Your data</h2><p className="muted">Download everything QuoteVoice stores about you (profile, clients, services, packages, quotations, activity) as one JSON file.</p></div>
      <div><button className="button secondary" disabled={!!busy} onClick={download}>{busy === "export" ? "Preparing…" : "Download my data"}</button></div></section>

    <form className="danger-zone stack" onSubmit={deleteAccount}><h3>Delete account</h3>
      <p className="muted">Permanently deletes your account, clients, quotations and logos. This cannot be undone. Download your data first if you need a copy.</p>
      <div className="settings-grid">
        <label className="field">Type <b>DELETE</b> to confirm<input autoComplete="off" value={confirmText} onChange={e => setConfirmText(e.target.value)} /></label>
        <label className="field">Your password<input type="password" autoComplete="current-password" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} /></label>
      </div>
      <div><button className="button danger-solid" disabled={!!busy || confirmText !== "DELETE" || !deletePassword}>{busy === "delete" ? "Deleting…" : "Permanently delete my account"}</button></div>
    </form>
  </div>;
}
