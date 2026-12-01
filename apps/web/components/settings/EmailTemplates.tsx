"use client";
import { useRef, useState } from "react";
import { DEFAULT_EMAIL_MESSAGE, DEFAULT_EMAIL_SUBJECT, type Profile } from "@/lib/profile";
import { TEMPLATE_FIELDS, fillTemplate } from "@/lib/template";

type Props = { profile: Profile; busy: boolean; onSave: (patch: Partial<Profile>, message: string) => Promise<void> };
const SAMPLE = { number: "QV-Q-2026-0042", client: "Priya", campaign: "Summer Campaign", total: "INR 53,100.00", validUntil: "30 Jun 2026", business: "Your Studio" };

export function EmailTemplates({ profile, busy, onSave }: Props) {
  const [subject, setSubject] = useState(profile.emailSubjectTemplate || "");
  const [message, setMessage] = useState(profile.emailMessageTemplate || "");
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const business = profile.businessName || profile.name;

  function insert(field: string) { // insert a placeholder at the cursor of the message box
    const el = messageRef.current, token = `{${field}}`;
    if (!el) { setMessage(m => m + token); return; }
    const start = el.selectionStart ?? message.length, end = el.selectionEnd ?? message.length;
    setMessage(message.slice(0, start) + token + message.slice(end));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); });
  }

  return <form className="card stack settings-form" onSubmit={e => {
    e.preventDefault();
    void onSave({ emailSubjectTemplate: subject || null, emailMessageTemplate: message || null }, "Email templates saved. They pre-fill the “Send to your client” form.");
  }}>
    <div><span className="eyebrow">Write it once</span><h2>Email templates</h2><p className="muted">The subject and message that are pre-filled when you send a quotation. You can edit them before every send.</p></div>
    <div className="placeholder-chips" aria-label="Click a placeholder to insert it">
      {TEMPLATE_FIELDS.map(f => <button type="button" key={f} onClick={() => insert(f)} title={`Insert {${f}}`}>{`{${f}}`}</button>)}
    </div>
    <label className="field">Subject<input maxLength={150} placeholder={DEFAULT_EMAIL_SUBJECT} value={subject} onChange={e => setSubject(e.target.value)} /></label>
    <label className="field">Message<textarea ref={messageRef} maxLength={4000} rows={7} placeholder={DEFAULT_EMAIL_MESSAGE} value={message} onChange={e => setMessage(e.target.value)} /></label>
    <div className="preview-box"><small>Preview with sample data</small>
      <b>{fillTemplate(subject || DEFAULT_EMAIL_SUBJECT, { ...SAMPLE, business })}</b>{"\n\n"}{fillTemplate(message || DEFAULT_EMAIL_MESSAGE, { ...SAMPLE, business })}</div>
    <div className="form-actions"><button className="button" disabled={busy}>{busy ? "Saving…" : "Save templates"}</button>
      <button type="button" className="button secondary" onClick={() => { setSubject(""); setMessage(""); }}>Reset to default</button></div>
  </form>;
}
