"use client";
import { useState } from "react";
import type { Profile } from "@/lib/profile";
import { apiBlob } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

type Props = { profile: Profile; busy: boolean; onSave: (patch: Partial<Profile>, message: string) => Promise<void> };
type Template = NonNullable<Profile["pdfTemplate"]>;

const TEMPLATES: [Template, string, string][] = [
  ["classic", "Classic", "Coloured heading band and a bold table header. Familiar and professional."],
  ["modern", "Modern", "A strong colour banner with the logo and big total. Confident and bright."],
  ["minimal", "Minimal", "Plenty of white space, thin rules and no colour fills. Quiet and elegant."],
];
const SWATCHES = ["#6654D9", "#0F766E", "#B42318", "#1D4ED8", "#C2410C", "#111827", "#9D174D", "#4D7C0F"];

/** A tiny drawing of each template so people can see the difference before choosing. */
function Thumb({ kind, color }: { kind: Template; color: string }) {
  return <svg viewBox="0 0 80 100" width="64" height="80" aria-hidden="true" className="tpl-thumb">
    <rect width="80" height="100" rx="4" fill="#fff" stroke="#d9d6e8" />
    {kind === "modern" && <rect width="80" height="26" rx="4" fill={color} />}
    {kind === "classic" && <rect x="6" y="8" width="68" height="10" fill={color} opacity=".9" />}
    {kind === "minimal" && <rect x="6" y="12" width="30" height="3" fill="#222" />}
    <rect x="6" y="32" width="68" height="3" fill="#c9c6d8" />
    {kind === "classic" && <rect x="6" y="42" width="68" height="7" fill={color} opacity=".25" />}
    {kind === "modern" && <rect x="6" y="42" width="68" height="7" fill={color} opacity=".15" />}
    {kind === "minimal" && <line x1="6" x2="74" y1="46" y2="46" stroke="#999" />}
    <rect x="6" y="54" width="68" height="3" fill="#e1deee" /><rect x="6" y="62" width="68" height="3" fill="#e1deee" />
    <rect x="44" y="76" width="30" height={kind === "minimal" ? 3 : 9} fill={kind === "minimal" ? "#222" : color} />
  </svg>;
}

export function DocumentSettings({ profile, busy, onSave }: Props) {
  const { toast } = useToast();
  const [color, setColor] = useState(profile.brandColor);
  const [contactEmail, setContactEmail] = useState(profile.contactEmail || "");
  const [instructions, setInstructions] = useState(profile.paymentInstructions || "");
  const [footer, setFooter] = useState(profile.pdfFooterNote || "");
  const [words, setWords] = useState(profile.showAmountInWords !== false);
  const [signature, setSignature] = useState(profile.showSignatureLine !== false);
  const [template, setTemplate] = useState<Template>(profile.pdfTemplate || "classic");
  const [title, setTitle] = useState(profile.pdfTitle || "");
  const [paper, setPaper] = useState(profile.pdfPaper || "A4");
  const [density, setDensity] = useState(profile.pdfDensity || "comfortable");
  const [dateFormat, setDateFormat] = useState(profile.pdfDateFormat || "dmy");
  const [currencyStyle, setCurrencyStyle] = useState(profile.pdfCurrencyStyle || "code");
  const [lineNumbers, setLineNumbers] = useState(profile.pdfShowLineNumbers !== false);
  const [platformTags, setPlatformTags] = useState(profile.pdfShowPlatformTags !== false);
  const [logoPosition, setLogoPosition] = useState(profile.pdfLogoPosition || "left");
  const [logoSize, setLogoSize] = useState(profile.pdfLogoSize || "medium");
  const [watermark, setWatermark] = useState(profile.pdfWatermarkStatus !== false);
  const [previewing, setPreviewing] = useState(false);
  const name = profile.businessName || profile.name;

  const design = () => ({
    brandColor: color, pdfTemplate: template, pdfTitle: title.trim() || null, pdfPaper: paper, pdfDensity: density, pdfDateFormat: dateFormat, pdfCurrencyStyle: currencyStyle,
    pdfShowLineNumbers: lineNumbers, pdfShowPlatformTags: platformTags, pdfLogoPosition: logoPosition, pdfLogoSize: logoSize, pdfWatermarkStatus: watermark,
    showAmountInWords: words, showSignatureLine: signature, pdfFooterNote: footer.trim() || null, paymentInstructions: instructions.trim() || null,
  });

  /** Renders a sample quotation with the settings on screen (saved or not) so the effect is visible straight away. */
  async function preview() {
    const tab = window.open("", "_blank"); // opened inside the click so pop-up blockers allow it
    setPreviewing(true);
    try {
      const blob = await apiBlob("/quotations/preview/pdf", { overrides: design() });
      const url = URL.createObjectURL(blob);
      if (tab) tab.location.href = url; else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { tab?.close(); toast(e instanceof Error ? e.message : "Could not build the preview.", "error"); }
    finally { setPreviewing(false); }
  }

  const choice = <T extends string>(label: string, value: T, set: (v: T) => void, options: [T, string][]) =>
    <label className="field">{label}<select value={value} onChange={e => set(e.target.value as T)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;

  return <form className="card stack settings-form" onSubmit={e => {
    e.preventDefault();
    void onSave({ ...design(), contactEmail: contactEmail || null }, "Document settings saved. They apply to every PDF you generate from now on.");
  }}>
    <div><span className="eyebrow">What your client sees</span><h2>PDF &amp; documents</h2><p className="muted">Design your quotation PDF. Use “Preview PDF” to see a sample with your current choices before saving.</p></div>

    <fieldset className="tpl-picker"><legend>Template</legend>
      {TEMPLATES.map(([id, label, text]) => <label key={id} className={"tpl-card" + (template === id ? " selected" : "")}>
        <input type="radio" name="pdf-template" className="sr-only" checked={template === id} onChange={() => setTemplate(id)} />
        <Thumb kind={id} color={color} /><b>{label}</b><span className="muted">{text}</span></label>)}
    </fieldset>

    <div className="brand-preview"><i style={{ background: color }} aria-hidden="true" /><div><b style={{ color }}>{name}</b><span className="muted">Headings, table header and totals use this colour</span></div></div>
    <div className="swatches" role="group" aria-label="Quick colours">{SWATCHES.map(s => <button type="button" key={s} className={"swatch" + (color.toLowerCase() === s.toLowerCase() ? " selected" : "")} style={{ background: s }} aria-label={"Use colour " + s} onClick={() => setColor(s)} />)}</div>

    <div className="settings-grid">
      <label className="field">Brand colour<input type="color" value={color} onChange={e => setColor(e.target.value)} /></label>
      <label className="field">Document title<span className="field-hint">Shown at the top, e.g. QUOTATION, PROPOSAL or ESTIMATE.</span><input maxLength={24} placeholder="QUOTATION" value={title} onChange={e => setTitle(e.target.value)} /></label>
      {choice("Paper size", paper, setPaper, [["A4", "A4 (India, Europe)"], ["Letter", "US Letter"]])}
      {choice("Row spacing", density, setDensity, [["comfortable", "Comfortable"], ["compact", "Compact (more rows per page)"]])}
      {choice("Date format", dateFormat, setDateFormat, [["dmy", "31 Dec 2026"], ["mdy", "Dec 31, 2026"], ["iso", "2026-12-31"]])}
      {choice("Amounts shown as", currencyStyle, setCurrencyStyle, [["code", "INR 12,500.00"], ["symbol", "₹12,500.00"]])}
      {choice("Logo position", logoPosition, setLogoPosition, [["left", "Left"], ["right", "Right"]])}
      {choice("Logo size", logoSize, setLogoSize, [["small", "Small"], ["medium", "Medium"], ["large", "Large"]])}
      <label className="field">Contact email on documents<input type="email" maxLength={254} placeholder="hello@yourstudio.com" value={contactEmail} onChange={e => setContactEmail(e.target.value)} /></label>
    </div>

    <label className="field">Payment details<span className="field-hint">Bank account, UPI id or PayPal. Printed on the terms page of the PDF.</span>
      <textarea maxLength={4000} placeholder={"Account name: …\nBank / IFSC: …\nUPI: …"} value={instructions} onChange={e => setInstructions(e.target.value)} /></label>
    <label className="field">Footer message<span className="field-hint">One short line at the bottom of every page, such as “Thank you for your trust.”</span>
      <input maxLength={160} value={footer} onChange={e => setFooter(e.target.value)} /></label>

    <div className="settings-grid">
      <label className="toggle-row"><input type="checkbox" checked={words} onChange={e => setWords(e.target.checked)} /><div><b>Show amount in words</b><span>“Fifty Three Thousand One Hundred INR only” under the total.</span></div></label>
      <label className="toggle-row"><input type="checkbox" checked={signature} onChange={e => setSignature(e.target.checked)} /><div><b>Show signature line</b><span>An “Authorised representative” line under the summary.</span></div></label>
      <label className="toggle-row"><input type="checkbox" checked={lineNumbers} onChange={e => setLineNumbers(e.target.checked)} /><div><b>Number the rows</b><span>Adds 1, 2, 3 … in the first column.</span></div></label>
      <label className="toggle-row"><input type="checkbox" checked={platformTags} onChange={e => setPlatformTags(e.target.checked)} /><div><b>Show platform under each service</b><span>For example “Instagram” beneath “Reel”.</span></div></label>
      <label className="toggle-row"><input type="checkbox" checked={watermark} onChange={e => setWatermark(e.target.checked)} /><div><b>Watermark finished quotes</b><span>A faint “CANCELLED” or “EXPIRED” stamp across the page when the quotation has that status.</span></div></label>
    </div>

    <div className="form-actions">
      <button className="button" disabled={busy}>{busy ? "Saving…" : "Save document settings"}</button>
      <button type="button" className="button secondary" disabled={previewing} onClick={preview}>{previewing ? "Building preview…" : "Preview PDF"}</button>
    </div>
  </form>;
}
