"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/errors";
import { Brand } from "./Brand";
import { DEVELOPER } from "@/lib/brand";

const links = [
  ["/dashboard", "Overview", "◫"], ["/quotations", "Quotations", "▤"],
  ["/clients", "Clients", "♧"], ["/packages", "Packages", "◇"], ["/settings", "Settings", "⚙"]
] as const;
const P = (d: string) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const ICONS: Record<string, React.ReactNode> = {
  "/dashboard": P("M4 13h6V4H4v9zm0 7h6v-5H4v5zm10 0h6v-9h-6v9zm0-16v5h6V4h-6z"),
  "/quotations": P("M7 3h8l4 4v14H7V3zm8 0v4h4M10 12h6M10 16h6"),
  "/clients": P("M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 11a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM20 19v-1.2a3 3 0 0 0-2.2-2.9M15.5 4.8a3.2 3.2 0 0 1 0 6"),
  "/packages": P("M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 9l8-4.5M12 12v9M12 12L4 7.5"),
  "/settings": P("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-2a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"),
  "/admin": P("M12 3l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.3 6.8 19l1-5.8L3.6 9.1l5.8-.8L12 3z"),
};
type Account = { displayName: string; email: string; isAdmin?: boolean };

export function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [account, setAccount] = useState<Account>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [more, setMore] = useState(false), [menu, setMenu] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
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

  useEffect(() => { setMore(false); setMenu(false); }, [path]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest(".user-menu")) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [menu]);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMore(false); };
    window.addEventListener("keydown", onKey);
    sheet.current?.querySelector<HTMLElement>("a,button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);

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

  const tabs: [string, string][] = [["/dashboard", "Home"], ["/quotations", "Quotes"], ["/clients", "Clients"]];
  const moreLinks: [string, string][] = [["/packages", "Packages"], ["/settings", "Settings"], ...(account.isAdmin ? [["/admin", "Admin"] as [string, string]] : [])];
  const isActive = (href: string) => path === href || path === href + "/" || (href === "/quotations" && path.startsWith("/quotations"));
  const moreActive = moreLinks.some(([href]) => isActive(href));

  return <div className="shell">
    <header className="m-top"><Brand href="/dashboard/" /><button className="m-avatar" aria-label="Open menu" onClick={() => setMore(true)}>{account.displayName.slice(0, 1).toUpperCase()}</button></header>
    <nav className="m-tabs" aria-label="Main navigation (mobile)">
      {tabs.slice(0, 2).map(([href, label]) => <Link key={href} href={href} className={isActive(href) ? "on" : ""} aria-current={isActive(href) ? "page" : undefined}>{ICONS[href]}<span>{label}</span></Link>)}
      <Link href="/quotations/new" className="m-fab" aria-label="Create quotation"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></Link>
      <Link href="/clients" className={isActive("/clients") ? "on" : ""} aria-current={isActive("/clients") ? "page" : undefined}>{ICONS["/clients"]}<span>Clients</span></Link>
      <button type="button" className={moreActive || more ? "on" : ""} aria-haspopup="dialog" aria-expanded={more} onClick={() => setMore(true)}><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg><span>More</span></button>
    </nav>
    {more && <div className="m-sheet-backdrop" onClick={() => setMore(false)}><div className="m-sheet" ref={sheet} role="dialog" aria-modal="true" aria-label="More" onClick={e => e.stopPropagation()}>
      <div className="m-sheet-grip" aria-hidden="true" />
      <div className="account-summary"><span className="avatar">{account.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{account.displayName}</strong><small>{account.email}</small></div></div>
      <div className="m-sheet-links">{moreLinks.map(([href, label]) => <Link key={href} href={href} className={isActive(href) ? "on" : ""}>{ICONS[href]}<span>{label}</span></Link>)}</div>
      <button className="button secondary m-signout" disabled={busy} onClick={signOut}>{busy ? "Signing out…" : "Sign out"}</button>
      <p className="m-credit">Developed by {DEVELOPER.linkedin ? <a href={DEVELOPER.linkedin} target="_blank" rel="noopener noreferrer">{DEVELOPER.name}</a> : <b>{DEVELOPER.name}</b>}</p>
    </div></div>}
    <aside className="sidebar">
      <Brand href="/dashboard/" />
      <p className="nav-label">YOUR WORKSPACE</p>
      <nav className="nav" aria-label="Main navigation">{[...links, ...(account.isAdmin ? [["/admin", "Admin", "★"] as const] : [])].map(([href, label, icon]) => {
        const active = path === href || (href === "/quotations" && path.startsWith("/quotations"));
        return <Link className={active ? "active" : ""} aria-current={active ? "page" : undefined} href={href} key={href}><span aria-hidden="true" className="nav-icon">{ICONS[href] ?? icon}</span><span className="nav-text">{label}</span></Link>;
      })}</nav>
      <Link className="sidebar-create" href="/quotations/new"><span aria-hidden="true">＋</span> Create quotation</Link>
      <div className="sidebar-note"><span aria-hidden="true">✦</span><b>Make a great impression.</b><p>Your next collaboration starts with a clear proposal.</p></div>
      <div className="sidebar-footer"><Link className="account-summary account-link" href="/settings/?tab=profile" title="Your profile and settings"><span className="avatar">{account.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{account.displayName}</strong><small>{account.email}</small></div></Link>
        <button disabled={busy} onClick={signOut}>{busy ? "Signing out…" : "Sign out"} <span aria-hidden="true">↗</span></button>
      </div>
    </aside>
    <div className="workspace-body"><div className="workspace-bar"><span>Workspace <span className="breadcrumb-separator">/</span> {[...links, ["/admin", "Admin", ""] as const].find(([href]) => isActive(href))?.[1] || "Quotation"}</span>
      <span className="bar-right"><span className="credit">Developed by {DEVELOPER.linkedin
          ? <a href={DEVELOPER.linkedin} target="_blank" rel="noopener noreferrer" title={"Connect with " + DEVELOPER.name + " on LinkedIn"} aria-label={"Developed by " + DEVELOPER.name + " (opens LinkedIn in a new tab)"}>{DEVELOPER.name}</a>
          : <b>{DEVELOPER.name}</b>}</span>
        <span className="user-menu"><button type="button" className="user-menu-button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
          <span className="avatar">{account.displayName.slice(0, 1).toUpperCase()}</span><span className="user-menu-name">{account.displayName}</span><span aria-hidden="true" className="chev">▾</span></button>
          {menu && <div className="user-menu-pop" role="menu">
            <div className="user-menu-head"><strong>{account.displayName}</strong><small>{account.email}</small></div>
            <Link role="menuitem" href="/settings/?tab=profile">Business profile</Link>
            <Link role="menuitem" href="/settings/?tab=documents">PDF &amp; documents</Link>
            <Link role="menuitem" href="/settings/?tab=security">Account &amp; security</Link>
            {account.isAdmin && <Link role="menuitem" href="/admin">Admin console</Link>}
            <button role="menuitem" type="button" disabled={busy} onClick={signOut}>{busy ? "Signing out…" : "Sign out"}</button>
          </div>}</span></span></div>
      <main className="main">{error && <div className="error-notice" role="alert">{error}</div>}{children}</main>
    </div>
  </div>;
}
