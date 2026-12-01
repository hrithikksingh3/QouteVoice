"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { Brand } from "./Brand";
import { DEVELOPER } from "@/lib/brand";

const links = [
  ["/dashboard", "Overview", "◫"], ["/quotations", "Quotations", "▤"],
  ["/clients", "Clients", "♧"], ["/packages", "Packages", "◇"], ["/settings", "Settings", "⚙"]
] as const;
type Account = { displayName: string; email: string; isAdmin?: boolean };

export function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [account, setAccount] = useState<Account>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try { setAccount(await api<Account>("/auth/me")); }
    catch (exception) {
      if (exception instanceof ApiError && exception.status === 401) router.replace("/login");
      else setError("We're having trouble opening your workspace. Please try again.");
    }
  }, [router]);
  useEffect(() => {
    ["accessToken", "refreshToken", "userEmail"].forEach(key => sessionStorage.removeItem(key));
    void load();
    const ended = () => router.replace("/login");
    window.addEventListener("quotevoice:session-ended", ended);
    return () => window.removeEventListener("quotevoice:session-ended", ended);
  }, [load, router]);

  async function signOut() {
    setBusy(true);
    try { await api("/auth/logout", { method: "POST" }); router.replace("/login"); }
    catch { setError("We couldn't finish signing you out. Please try again."); }
    finally { setBusy(false); }
  }
  if (!account) return <main className="session-page"><Brand /><div className="card session-card">
    <h1>{error ? "Let’s try that again." : "Opening your workspace"}</h1>
    <p className="muted">{error || "Getting everything ready for you…"}</p>
    {error ? <div className="stack"><button className="button" onClick={load}>Try again</button><Link href="/login">Back to sign in</Link></div> : <span className="spinner dark-spinner" />}
  </div></main>;

  return <div className="shell">
    <aside className="sidebar">
      <Brand />
      <p className="nav-label">YOUR WORKSPACE</p>
      <nav className="nav" aria-label="Main navigation">{[...links, ...(account.isAdmin ? [["/admin", "Admin", "★"] as const] : [])].map(([href, label, icon]) => {
        const active = path === href || (href === "/quotations" && path.startsWith("/quotations"));
        return <Link className={active ? "active" : ""} aria-current={active ? "page" : undefined} href={href} key={href}><span aria-hidden="true" className="nav-icon">{icon}</span>{label}</Link>;
      })}</nav>
      <Link className="sidebar-create" href="/quotations/new"><span aria-hidden="true">＋</span> Create quotation</Link>
      <div className="sidebar-note"><span aria-hidden="true">✦</span><b>Make a great impression.</b><p>Your next collaboration starts with a clear proposal.</p></div>
      <div className="sidebar-footer"><div className="account-summary"><span className="avatar">{account.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{account.displayName}</strong><small>{account.email}</small></div></div>
        <button disabled={busy} onClick={signOut}>{busy ? "Signing out…" : "Sign out"} <span aria-hidden="true">↗</span></button>
      </div>
    </aside>
    <div className="workspace-body"><div className="workspace-bar"><span>Workspace <span className="breadcrumb-separator">/</span> {links.find(([href]) => href === path)?.[1] || "Quotation"}</span><span className="credit">Developed by {DEVELOPER.linkedin
          ? <a href={DEVELOPER.linkedin} target="_blank" rel="noopener noreferrer" title={"Connect with " + DEVELOPER.name + " on LinkedIn"} aria-label={"Developed by " + DEVELOPER.name + " (opens LinkedIn in a new tab)"}>{DEVELOPER.name}</a>
          : <b>{DEVELOPER.name}</b>}</span></div>
      <main className="main">{error && <div className="error-notice" role="alert">{error}</div>}{children}</main>
    </div>
  </div>;
}
