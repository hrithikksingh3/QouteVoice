"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { deriveAuthKey } from "@/lib/kdf";
import { breachCount } from "@/lib/breach";
import { PasswordMeter } from "./PasswordMeter";
import { Turnstile, TURNSTILE_ENABLED } from "./Turnstile";
import { Brand } from "./Brand";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const registering = mode === "register";
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [token, setToken] = useState(""), [resetKey, setResetKey] = useState(0);
  const [invite, setInvite] = useState(""), [signup, setSignup] = useState<"open" | "invite" | "closed" | "full">("open");
  useEffect(() => { // ask the server whether registration is open, invite-only, closed or full
    if (!registering) return;
    const code = new URLSearchParams(location.search).get("invite");
    if (code) setInvite(code.slice(0, 64));
    api<{ mode: "open" | "invite" | "closed" | "full" }>("/auth/signup-config").then(c => setSignup(c.mode)).catch(() => undefined);
  }, [registering]);
  const blocked = registering && (signup === "closed" || signup === "full");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      if (TURNSTILE_ENABLED && !token) throw new Error("Please complete the security check below.");
      if (registering && await breachCount(password) > 0) throw new Error("That password appears in known data breaches. Please choose a different one.");
      // Key stretching happens here, in the browser; the API never receives the password itself.
      const derived = await deriveAuthKey(email, password);
      await api("/auth/" + mode, { method: "POST", body: JSON.stringify({
        email: email.trim(), password: derived, ...(token ? { turnstileToken: token } : {}), ...(registering ? { displayName: name.trim(), ...(invite.trim() ? { inviteCode: invite.trim() } : {}) } : {})
      }) });
      // Remove tokens left by versions of the app that used browser storage.
      ["accessToken", "refreshToken", "userEmail"].forEach(key => sessionStorage.removeItem(key));
      router.replace(registering ? "/settings/?welcome=1" : "/dashboard");
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : "We couldn't complete your request. Please try again.");
      setResetKey(k => k + 1);
    } finally { setBusy(false); }
  }

  return <main className="auth-layout">
    <section className="auth-story">
      <Brand light />
      <div className="auth-story-copy">
        <span className="section-kicker"><span className="live-dot" /> BUILT FOR YOUR INDEPENDENT BUSINESS</span>
        <h1>Your talent.<br />Your terms.<br /><em>Your next yes.</em></h1>
        <p>Bring your services, clients and proposals together. Send work you’re proud to put your name on.</p>
        <div className="proposal-art" aria-hidden="true">
          <div className="proposal-art-top"><span>YOUR NEXT COLLABORATION</span><span className="art-label">Ready to send ↗</span></div>
          <h3>A good first impression.<br />Every single time.</h3>
          <div className="art-lines"><i /><i /><i /></div>
          <div className="art-footer"><span>Clear scope. Thoughtful details.</span><b>Made by you.</b></div>
        </div>
      </div>
      <p className="story-footnote">A little less admin. A lot more creating.</p>
    </section>
    <section className="auth-panel">
      <div className="auth-switch">{registering ? "Already have an account?" : "New to QuoteVoice?"} <Link href={registering ? "/login" : "/register"}>{registering ? "Sign in" : "Create an account"} <span aria-hidden="true">↗</span></Link></div>
      <div className="auth-form-wrap">
        <span className="form-kicker">{registering ? "LET’S MAKE IT OFFICIAL" : "YOUR WORKSPACE AWAITS"}</span>
        <h2>{registering ? "Make room for your next big idea." : "Welcome back."}</h2>
        <p className="form-intro">{registering ? "Create your account, set your rates and turn a conversation into a clear proposal." : "Sign in to pick up where you left off. Your clients and quotations are right here."}</p>
        <form className="stack auth-form" onSubmit={submit} aria-busy={busy}>
          {error && <div className="error-notice" role="alert"><span aria-hidden="true">!</span><div>{error}</div></div>}
          {blocked && <div className="warn-banner" role="status"><span>{signup === "closed" ? "Registration is currently closed." : "We have reached our current user limit."} Existing users can still sign in.</span></div>}
          {registering && signup === "invite" && <label className="field">Invitation code<input required maxLength={64} autoComplete="off" placeholder="QV-XXXX-XXXX-XXXX" value={invite} onChange={e => setInvite(e.target.value)} disabled={busy} /><span className="field-hint">QuoteVoice is invite-only right now. Ask the owner for a code.</span></label>}
          {registering && <label className="field">Your name<input required minLength={1} maxLength={120} autoComplete="name" placeholder="How should we call you?" value={name} onChange={e => setName(e.target.value)} disabled={busy} /></label>}
          <label className="field">Email address<input required maxLength={254} type="email" autoComplete="email" placeholder="you@yourstudio.com" value={email} onChange={e => setEmail(e.target.value)} disabled={busy} /></label>
          <label className="field">Password
            <span className="password-field"><input required minLength={registering ? 12 : 1} maxLength={128} type={visible ? "text" : "password"} autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? "Create a strong password" : "Enter your password"} value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
              <button type="button" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
            </span>
            {registering && <><PasswordMeter value={password} /><span className="field-hint">Use at least 12 characters. A memorable phrase works well. We check it against known breaches without sending the password anywhere.</span></>}
          </label>
          <Turnstile onToken={setToken} resetKey={resetKey} />
          <button className="button auth-submit" disabled={busy || blocked} type="submit">{busy ? <><span className="spinner" /> {registering ? "Creating your account…" : "Signing in…"}</> : <>{registering ? "Create your account" : "Sign in"} <span aria-hidden="true">→</span></>}</button>
          {!registering && <Link href="/forgot-password">Forgot your password?</Link>}
        </form>
        <p className="auth-assurance"><span aria-hidden="true">◇</span> Your workspace. Your rates. Your way.</p>
      </div>
      <footer className="auth-footer">QuoteVoice <span>Thoughtful proposals for creative people.</span></footer>
    </section>
  </main>;
}
