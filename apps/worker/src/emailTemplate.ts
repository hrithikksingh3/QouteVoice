/**
 * Branded HTML e-mails. Table layout + inline styles only (what Gmail/Outlook/Apple Mail reliably render):
 * no images to block, no external CSS. Every dynamic value is HTML-escaped. A plain-text part is always sent too.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const safeColor = (c?: string) => (c && /^#[0-9A-Fa-f]{6}$/.test(c) ? c : "#6654D9");
const safeUrl = (u: string) => (/^https:\/\/|^http:\/\/localhost/.test(u) ? u : "#");

export interface EmailContent {
  /** Name shown in the dark header (QuoteVoice, or the sender's business for quotations). */
  brandName: string;
  /** Accent colour (button, small label). */
  color?: string;
  /** Small caps label above the heading, e.g. "ACCOUNT SECURITY". */
  kicker: string;
  heading: string;
  /** Plain paragraphs; line breaks inside a paragraph are kept. */
  paragraphs: string[];
  button?: { label: string; url: string };
  /** Optional key/value card (quotation number, total ...). */
  facts?: [string, string][];
  /** Grey note under the content, e.g. "This link expires in 30 minutes". */
  note?: string;
  footer: string;
  /** Hidden preview line shown by inboxes next to the subject. */
  preheader?: string;
}

export function renderEmail(c: EmailContent): string {
  const color = safeColor(c.color);
  const initial = esc((c.brandName.trim()[0] || "Q").toUpperCase());
  const paras = c.paragraphs.map(p => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#3b3a4f;white-space:pre-wrap">${esc(p)}</p>`).join("");
  const facts = c.facts?.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 20px;background:#f7f6fc;border:1px solid #e6e3f4;border-radius:12px"><tr><td style="padding:14px 18px">${
    c.facts.map(([k, v]) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:5px 0;font-size:13px;color:#7a7890">${esc(k)}</td><td align="right" style="padding:5px 0;font-size:14px;font-weight:700;color:#1b1a2e">${esc(v)}</td></tr></table>`).join("")}</td></tr></table>` : "";
  const button = c.button ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 22px"><tr><td style="border-radius:10px;background:${color}"><a href="${esc(safeUrl(c.button.url))}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">${esc(c.button.label)}</a></td></tr></table>
    <p style="margin:0 0 18px;font-size:12px;line-height:1.6;color:#8a88a0">Button not working? Copy this link into your browser:<br><a href="${esc(safeUrl(c.button.url))}" style="color:${color};word-break:break-all">${esc(c.button.url)}</a></p>` : "";
  const note = c.note ? `<div style="margin:4px 0 0;padding:12px 16px;background:#f1f9f4;border-radius:10px;font-size:13px;line-height:1.55;color:#2f6b4a">${esc(c.note)}</div>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.heading)}</title></head>
<body style="margin:0;padding:0;background:#f3f2f9;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(c.preheader ?? c.heading)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f2f9"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e6e3f4">
<tr><td style="background:#1b1a2e;padding:22px 28px"><table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="width:40px;height:40px;background:${color};border-radius:11px;text-align:center;font-size:20px;font-weight:800;color:#fff;line-height:40px">${initial}</td>
<td style="padding-left:12px;font-size:19px;font-weight:800;color:#ffffff;letter-spacing:-.2px">${esc(c.brandName)}</td></tr></table></td></tr>
<tr><td style="padding:32px 30px 26px">
<div style="font-size:11px;font-weight:800;letter-spacing:1.4px;color:${color};margin-bottom:10px">${esc(c.kicker.toUpperCase())}</div>
<h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:#1b1a2e;letter-spacing:-.4px">${esc(c.heading)}</h1>
${paras}${facts}${button}${note}</td></tr>
<tr><td style="padding:18px 30px 24px;border-top:1px solid #eeecf7;font-size:12px;line-height:1.6;color:#8a88a0">${esc(c.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Account e-mails (verify address / reset password) in the QuoteVoice look. */
export function accountEmail(kind: "verify" | "reset", link: string): { subject: string; text: string; html: string } {
  const verify = kind === "verify";
  const heading = verify ? "Confirm your email address" : "Reset your password";
  const lead = verify ? "Welcome to QuoteVoice! Please confirm this is your email so you can send quotations to clients." : "We received a request to reset the password for your QuoteVoice account. Choose a new one with the button below.";
  const label = verify ? "Verify my email" : "Choose a new password";
  const footer = "QuoteVoice · Thoughtful proposals for creative people. If you did not request this, you can safely ignore this message — nothing will change.";
  return {
    subject: verify ? "Verify your QuoteVoice email" : "Reset your QuoteVoice password",
    text: `${heading}\n\n${lead}\n\n${label}: ${link}\n\nThis link works for 30 minutes and can be used once.\nIf you did not request this, ignore this message.\n\nQuoteVoice`,
    html: renderEmail({ brandName: "QuoteVoice", kicker: verify ? "Account" : "Account security", heading, paragraphs: [lead], button: { label, url: link }, note: "This link works for 30 minutes and can be used once.", footer, preheader: lead }),
  };
}

/** The e-mail a client receives with a quotation, in the sender's own name and brand colour. */
export function quotationEmail(o: { business: string; color?: string; message: string; number: string; campaign: string; validUntil: string; total: string; excel: boolean }): string {
  return renderEmail({
    brandName: o.business, color: o.color, kicker: "New quotation", heading: o.campaign || `Quotation ${o.number}`,
    paragraphs: o.message.split(/\n{2,}/).map(p => p.trim()).filter(Boolean),
    facts: [["Quotation", o.number], ["Valid until", o.validUntil], ["Total", o.total]],
    note: `Your quotation is attached as a PDF${o.excel ? " and an Excel file" : ""}. Just reply to this email if you have any questions.`,
    footer: `Sent on behalf of ${o.business} using QuoteVoice.`, preheader: `${o.number} · ${o.total} · valid until ${o.validUntil}`,
  });
}
