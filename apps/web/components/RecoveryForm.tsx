"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {api} from "@/lib/api";
import {deriveAuthKey} from "@/lib/kdf";
import {Brand} from "./Brand";
export function RecoveryForm({mode}:{mode:"forgot-password"|"reset-password"|"verify-email"}) {
  const [token,setToken]=useState(""); const [linkEmail,setLinkEmail]=useState(""); const [value,setValue]=useState("");
  const [busy,setBusy]=useState(false); const [done,setDone]=useState(false); const [error,setError]=useState("");
  useEffect(()=>{const h=new URLSearchParams(location.hash.slice(1));setToken(h.get("token")||"");setLinkEmail(h.get("email")||"");history.replaceState(null,"",location.pathname)},[]);
  async function submit(e:React.FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {await api(`/auth/${mode}`,{method:"POST",body:JSON.stringify(mode==="forgot-password"?{email:value}:mode==="reset-password"?{token,email:linkEmail,password:await deriveAuthKey(linkEmail,value)}:{token})});setDone(true)}
    catch {setError(mode==="forgot-password"?"We couldn’t process this request. Please try again shortly.":"This link is invalid or expired. Request a new link and try again.")}
    finally {setBusy(false)}
  }
  const title=mode==="forgot-password"?"Forgot your password?":mode==="reset-password"?"A fresh start.":"Verify your email.";
  return <main className="recovery-page"><Brand/><section className="card recovery-card"><h1>{title}</h1>
    {done?<div role="status"><p>{mode==="forgot-password"?"If an account exists for that address, you’ll receive a reset link shortly. Check your inbox and spam folder.":mode==="reset-password"?"Your password has been reset and previous sessions signed out.":"Your email is now verified."}</p><Link className="button" href="/login">Back to sign in</Link></div>:
    <form className="stack" onSubmit={submit}>
      <p className="muted">{mode==="forgot-password"?"We’ll email you a secure link to choose a new password.":"Links expire after 30 minutes for your security."}</p>
      {error&&<div className="error-notice" role="alert">{error}</div>}
      {mode!=="verify-email"&&<label className="field">{mode==="forgot-password"?"Email address":"New password"}<input required type={mode==="forgot-password"?"email":"password"} minLength={mode==="reset-password"?12:undefined} maxLength={mode==="reset-password"?128:254} autoComplete={mode==="forgot-password"?"email":"new-password"} value={value} onChange={e=>setValue(e.target.value)}/></label>}
      <button className="button" disabled={busy||mode!=="forgot-password"&&!token||mode==="reset-password"&&!linkEmail}>{busy?"Please wait…":mode==="forgot-password"?"Send reset link":mode==="reset-password"?"Reset password":"Verify email"}</button>
      <Link href="/login">Back to sign in</Link>
    </form>}
  </section></main>;
}
