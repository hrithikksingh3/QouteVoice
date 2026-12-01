"use client";
import { useState } from "react";
import type { Profile } from "@/lib/profile";

type Props = { profile: Profile; busy: boolean; onSave: (patch: Partial<Profile>, message: string) => Promise<void> };

export function DocumentSettings({ profile, busy, onSave }: Props) {
  const [color, setColor] = useState(profile.brandColor);
  const [contactEmail, setContactEmail] = useState(profile.contactEmail || "");
  const [instructions, setInstructions] = useState(profile.paymentInstructions || "");
  const [footer, setFooter] = useState(profile.pdfFooterNote || "");
  const [words, setWords] = useState(profile.showAmountInWords !== false);
  const [signature, setSignature] = useState(profile.showSignatureLine !== false);
  const name = profile.businessName || profile.name;

  return <form className="card stack settings-form" onSubmit={e => {
    e.preventDefault();
    void onSave({ brandColor: color, contactEmail: contactEmail || null, paymentInstructions: instructions || null, pdfFooterNote: footer || null, showAmountInWords: words, showSignatureLine: signature },
      "Document settings saved. They apply to every PDF you generate from now on.");
  }}>
    <div><span className="eyebrow">What your client sees</span><h2>PDF &amp; documents</h2><p className="muted">Control how your quotation PDF looks. Changes apply to every new PDF and Excel file.</p></div>
    <div className="brand-preview"><i style={{ background: color }} aria-hidden="true" /><div><b style={{ color }}>{name}</b><span className="muted">Quotation heading, table header and totals use this colour</span></div></div>
    <div className="settings-grid">
      <label className="field">Brand colour<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
      <label className="field">Contact email on documents<input type="email" maxLength={254} placeholder="hello@yourstudio.com" value={contactEmail} onChange={e => setContactEmail(e.target.value)} /></label>
    </div>
    <label className="field">Payment details<span className="field-hint">Bank account, UPI id or PayPal. Printed on the terms page of the PDF.</span>
      <textarea maxLength={4000} placeholder={"Account name: …\nBank / IFSC: …\nUPI: …"} value={instructions} onChange={e => setInstructions(e.target.value)} /></label>
    <label className="field">Footer message<span className="field-hint">One short line at the bottom of every page, such as “Thank you for your trust.”</span>
      <input maxLength={160} value={footer} onChange={e => setFooter(e.target.value)} /></label>
    <div className="settings-grid">
      <label className="toggle-row"><input type="checkbox" checked={words} onChange={e => setWords(e.target.checked)} /><div><b>Show amount in words</b><span>“Fifty Three Thousand One Hundred INR only” under the total.</span></div></label>
      <label className="toggle-row"><input type="checkbox" checked={signature} onChange={e => setSignature(e.target.checked)} /><div><b>Show signature line</b><span>An “Authorised representative” line under the summary.</span></div></label>
    </div>
    <div className="form-actions"><button className="button" disabled={busy}>{busy ? "Saving…" : "Save document settings"}</button></div>
  </form>;
}
