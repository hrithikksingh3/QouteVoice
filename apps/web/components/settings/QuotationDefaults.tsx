"use client";
import { useState } from "react";
import type { Profile } from "@/lib/profile";

type Props = { profile: Profile; busy: boolean; onSave: (patch: Partial<Profile>, message: string) => Promise<void> };

export function QuotationDefaults({ profile, busy, onSave }: Props) {
  const [taxRate, setTaxRate] = useState(String(profile.defaultTaxRate ?? 0));
  const [days, setDays] = useState(String(profile.defaultValidityDays ?? 30));
  const [notes, setNotes] = useState(profile.defaultNotes || "");
  const [style, setStyle] = useState<"random" | "sequential">(profile.numberStyle || "random");
  const [prefix, setPrefix] = useState(profile.quotationPrefix);
  const year = new Date().getFullYear();
  const example = `${(prefix || "QV-Q").toUpperCase()}-${year}-${style === "sequential" ? "0001" : "7F3A9C21B4"}`;

  return <form className="card stack settings-form" onSubmit={e => {
    e.preventDefault();
    void onSave({ defaultTaxRate: Number(taxRate) || 0, defaultValidityDays: Math.max(1, Math.min(365, Math.round(Number(days)) || 30)), defaultNotes: notes || null, numberStyle: style, quotationPrefix: prefix }, "Quotation defaults saved. New quotations will start with these values.");
  }}>
    <div><span className="eyebrow">Save time on every proposal</span><h2>Quotation defaults</h2><p className="muted">New quotations start with these values. You can still change them on each quotation.</p></div>
    <div className="settings-grid">
      <label className="field">Default tax / GST rate (%)<input type="number" inputMode="decimal" min={0} max={100} step="0.01" value={taxRate} onChange={e => setTaxRate(e.target.value)} /><span className="field-hint">Applied to the amount after discount. Use 0 if you do not charge tax.</span></label>
      <label className="field">Quotation valid for (days)<input type="number" min={1} max={365} step={1} value={days} onChange={e => setDays(e.target.value)} /><span className="field-hint">Sets the “valid until” date automatically.</span></label>
    </div>
    <label className="field">Default notes<textarea maxLength={4000} placeholder="For example: Prices exclude shipping of products. Thank you for the opportunity!" value={notes} onChange={e => setNotes(e.target.value)} /></label>
    <h3>Quotation numbering</h3>
    <div className="settings-grid">
      <label className="field">Number prefix<input required maxLength={20} pattern="[A-Za-z0-9-]+" value={prefix} onChange={e => setPrefix(e.target.value)} /></label>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}><legend>Number style</legend>
        <label className="toggle-row"><input type="radio" name="style" checked={style === "sequential"} onChange={() => setStyle("sequential")} /><div><b>Sequential</b><span>0001, 0002, 0003… Easy to track and quote over the phone.</span></div></label>
        <label className="toggle-row" style={{ marginTop: 8 }}><input type="radio" name="style" checked={style === "random"} onChange={() => setStyle("random")} /><div><b>Random</b><span>A unique code. Does not reveal how many quotations you have sent.</span></div></label>
      </fieldset>
    </div>
    <div className="preview-box"><small>Your next quotation number will look like</small><b className="mono">{example}</b></div>
    <div className="form-actions"><button className="button" disabled={busy}>{busy ? "Saving…" : "Save defaults"}</button></div>
  </form>;
}
