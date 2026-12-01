import type { Totals } from "../money";
import { PdfBuilder, jpegImage, pngImage, textWidth, type PdfImage, type PdfPage, type Rgb } from "./pdfwriter";

export interface DocumentModel {
  quote: any; profile: any; totals: Totals;
  creatorLogo?: { bytes: Uint8Array; contentType: string };
  clientLogo?: { bytes: Uint8Array; contentType: string };
}

/** Design options a user can choose in Settings -> PDF & documents (all have safe defaults). */
export interface PdfOptions {
  template: "classic" | "modern" | "minimal"; title: string; paper: "A4" | "Letter"; density: "comfortable" | "compact"; dateFormat: "dmy" | "mdy" | "iso";
  currencyStyle: "code" | "symbol"; lineNumbers: boolean; platformTags: boolean; logoPosition: "left" | "right"; logoSize: "small" | "medium" | "large";
  watermark: boolean; amountInWords: boolean; signatureLine: boolean;
}

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed as readonly string[]).includes(String(value)) ? (value as T) : fallback;

export function pdfOptions(profile: any): PdfOptions {
  return {
    template: pick(profile.pdfTemplate, ["classic", "modern", "minimal"] as const, "classic"),
    title: clean(profile.pdfTitle, 24) || "Quotation",
    paper: pick(profile.pdfPaper, ["A4", "Letter"] as const, "A4"),
    density: pick(profile.pdfDensity, ["comfortable", "compact"] as const, "comfortable"),
    dateFormat: pick(profile.pdfDateFormat, ["dmy", "mdy", "iso"] as const, "dmy"),
    currencyStyle: pick(profile.pdfCurrencyStyle, ["code", "symbol"] as const, "code"),
    lineNumbers: profile.pdfShowLineNumbers !== false,
    platformTags: profile.pdfShowPlatformTags !== false,
    logoPosition: pick(profile.pdfLogoPosition, ["left", "right"] as const, "right"),
    logoSize: pick(profile.pdfLogoSize, ["small", "medium", "large"] as const, "medium"),
    watermark: profile.pdfWatermarkStatus !== false,
    amountInWords: profile.showAmountInWords !== false,
    signatureLine: profile.showSignatureLine !== false,
  };
}

const MX = 36, MT = 34, MB = 52;
const PAPERS = { A4: { W: 595.28, H: 841.89 }, Letter: { W: 612, H: 792 } } as const;
const LOGO_BOX = { small: [100, 44], medium: [150, 68], large: [200, 90] } as const;

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const INK = hex("#20232B"), MUTED = hex("#626A73"), PAPER = hex("#F3F6F7"), LINE = hex("#D9DEE2"), GREEN = hex("#169B45"), WHITE: Rgb = [1, 1, 1];
const WATERMARK = hex("#E7E9EE");
const mix = (c: Rgb, t: number): Rgb => [c[0] + (1 - c[0]) * t, c[1] + (1 - c[1]) * t, c[2] + (1 - c[2]) * t]; // lighten towards white

/** Standard PDF fonts are Latin-1 only: normalise punctuation and replace anything unencodable. */
export function clean(input: unknown, max = 9000): string {
  let s = String(input ?? "").normalize("NFKC")
    .replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
    .replace(/…/g, "...").replace(/[•·]/g, "-").replace(/₹/g, "Rs ").replace(/\t/g, "    ").replace(/\r/g, "")
    .replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, " ");
  s = Array.from(s, ch => (ch.charCodeAt(0) > 0xff ? "?" : ch)).join("");
  s = s.trim();
  return s.length <= max ? s : s.slice(0, max) + "...";
}

export const brandColor = (value: string | undefined) => (/^#[0-9A-Fa-f]{6}$/.test(value ?? "") ? value! : "#6D28D9");

const group = (n: number) => { const [whole, frac] = Math.abs(n).toFixed(2).split("."); return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac}`; };

export function formatMoney(value: number, currency: string, style: "code" | "symbol" = "code"): string {
  const sign = value < 0 ? "-" : "", code = clean(currency, 3);
  if (style === "symbol") {
    const symbol = ({ USD: "$", GBP: "£", JPY: "¥", CAD: "C$", AUD: "A$", INR: "Rs ", EUR: "EUR ", AED: "AED ", CHF: "CHF " } as Record<string, string>)[code];
    if (symbol) return `${sign}${symbol}${group(value)}`;
  }
  return `${sign}${code} ${group(value)}`;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function threeDigits(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(ONES[Math.floor(n / 100)] + " Hundred"); n %= 100; }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""));
  else if (n > 0) parts.push(ONES[n]);
  return parts.join(" ");
}
export function amountInWords(value: number, currency: string): string {
  const cents = Math.round(Math.max(0, value) * 100);
  let whole = Math.floor(cents / 100);
  const rest = cents % 100;
  const units = ["", "Thousand", "Million", "Billion", "Trillion"];
  const groups: string[] = [];
  for (let position = 0; whole > 0; position++, whole = Math.floor(whole / 1000)) {
    const g = whole % 1000;
    if (g > 0) groups.unshift(threeDigits(g) + (position ? " " + units[position] : ""));
  }
  return `${groups.join(" ") || "Zero"} ${clean(currency, 3)}${rest > 0 ? ` and ${String(rest).padStart(2, "0")}/100` : ""} only`;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const MONTHS_LONG = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatDate(iso: string, style: PdfOptions["dateFormat"] = "dmy"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return clean(iso, 20);
  const month = Number(m[2]) - 1;
  if (style === "iso") return `${m[1]}-${m[2]}-${m[3]}`;
  if (style === "mdy") return `${MONTHS_LONG[month]} ${Number(m[3])}, ${m[1]}`;
  return `${m[3]} ${MONTHS[month]} ${m[1]}`;
}

interface Font { bold: boolean; widthOfTextAtSize(text: string, size: number): number }

/** Thin adapter so layout code reads like a drawing API. */
class Page {
  constructor(private p: PdfPage) {}
  drawText(v: string, o: { x: number; y: number; size: number; font: Font; color: Rgb }) { this.p.text(v, o.x, o.y, o.size, o.color, o.font.bold); }
  drawRectangle(o: { x: number; y: number; width: number; height: number; color: Rgb }) { this.p.rect(o.x, o.y, o.width, o.height, o.color); }
  drawLine(o: { start: { x: number; y: number }; end: { x: number; y: number }; thickness: number; color: Rgb }) { this.p.line(o.start.x, o.start.y, o.end.x, o.end.y, o.thickness, o.color); }
  drawImage(img: PdfImage, o: { x: number; y: number; width: number; height: number }) { this.p.image(img, o.x, o.y, o.width, o.height); }
  drawRotated(v: string, o: { x: number; y: number; size: number; color: Rgb; degrees: number }) { this.p.textRotated(v, o.x, o.y, o.size, o.color, o.degrees, true); }
}

export async function buildPdf(model: DocumentModel): Promise<Uint8Array> {
  const { quote, profile, totals } = model;
  const opt = pdfOptions(profile);
  const { W, H } = PAPERS[opt.paper], CW = W - 2 * MX;
  const compact = opt.density === "compact", dens = compact ? 0.78 : 1;
  const TITLE = opt.title, TITLE_UP = TITLE.toUpperCase();
  const doc = new PdfBuilder({ title: `${TITLE} ${clean(quote.number, 60)}`, producer: "QuoteVoice" });
  const regular: Font = { bold: false, widthOfTextAtSize: (t, size) => textWidth(t, size, false) };
  const bold: Font = { bold: true, widthOfTextAtSize: (t, size) => textWidth(t, size, true) };
  const brand = hex(brandColor(profile.brandColor));
  const business = clean(profile.businessName || profile.name, 70);
  const money = (n: number) => formatMoney(n, quote.currency, opt.currencyStyle);
  const date = (iso: string) => formatDate(iso, opt.dateFormat);
  const watermark = opt.watermark && ["Cancelled", "Expired"].includes(quote.status) ? String(quote.status).toUpperCase() : "";

  // JPEG and simple PNG logos are embedded as-is. Anything needing decoding (alpha PNG, WebP) is
  // skipped so document generation stays within the Workers free-plan CPU budget.
  const embed = (logo?: DocumentModel["creatorLogo"]): PdfImage | undefined => {
    if (!logo) return undefined;
    try {
      return (logo.contentType === "image/jpeg" ? jpegImage(logo.bytes) : logo.contentType === "image/png" ? pngImage(logo.bytes) : null) ?? undefined;
    } catch { return undefined; }
  };
  const creatorLogo = embed(model.creatorLogo), clientLogo = embed(model.clientLogo);

  let page!: Page, y = 0;
  const newPage = (continuation: boolean) => {
    page = new Page(doc.addPage(W, H));
    y = H - MT;
    if (watermark) { // drawn first, so everything else sits on top of it
      const size = 86, w = textWidth(watermark, size, true), a = (35 * Math.PI) / 180;
      page.drawRotated(watermark, { x: W / 2 - (w / 2) * Math.cos(a), y: H / 2 - (w / 2) * Math.sin(a), size, color: WATERMARK, degrees: 35 });
    }
    if (continuation) {
      page.drawText(`${TITLE} ${clean(quote.number, 60)}`, { x: MX, y: y - 10, size: 9, font: bold, color: brand });
      page.drawText(business, { x: W - MX - bold.widthOfTextAtSize(business, 9), y: y - 10, size: 9, font: bold, color: MUTED });
      page.drawLine({ start: { x: MX, y: y - 18 }, end: { x: W - MX, y: y - 18 }, thickness: 0.5, color: LINE });
      y -= 38;
    }
  };
  const ensure = (height: number) => { if (y - height < MB) newPage(true); };

  const wrap = (text: string, font: Font, size: number, width: number): string[] => {
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
      let line = "";
      for (const word of paragraph.split(/ +/)) {
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width) { // break very long words
          let cut = w.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
          if (line) { lines.push(line); line = ""; }
          lines.push(w.slice(0, cut)); w = w.slice(cut);
        }
        const attempt = line ? line + " " + w : w;
        if (line && font.widthOfTextAtSize(attempt, size) > width) { lines.push(line); line = w; } else line = attempt;
      }
      lines.push(line);
    }
    return lines;
  };
  const text = (value: string, x: number, size: number, font: Font, color: Rgb, align: "l" | "r" | "c" = "l", right = x) => {
    const w = font.widthOfTextAtSize(value, size);
    page.drawText(value, { x: align === "r" ? right - w : align === "c" ? x + (right - x - w) / 2 : x, y, size, font, color });
  };
  const fit = (image: PdfImage, maxW: number, maxH: number) => {
    const s = Math.min(maxW / image.width, maxH / image.height, 1);
    return { w: image.width * s, h: image.height * s };
  };
  const clip = (value: string, size: number, font: Font, max: number) => {
    let shown = value;
    while (shown.length > 1 && font.widthOfTextAtSize(shown, size) > max) shown = shown.slice(0, -2) + "-";
    return shown;
  };

  // ================= Header =================
  newPage(false);
  const [logoMaxW, logoMaxH] = LOGO_BOX[opt.logoSize];
  const logoLeft = opt.logoPosition === "left";
  const metaRows: [string, string][] = [[`${TITLE} #`, clean(quote.number, 100)], ["Date", date(quote.issueDate)], ["Valid until", date(quote.expiryDate)]];
  if (quote.reference) metaRows.push(["Reference", clean(quote.reference, 60)]);
  const modern = opt.template === "modern", minimal = opt.template === "minimal";
  const bandH = Math.max(112, 70 + logoMaxH * 0.5 + metaRows.length * 6);
  const top = y;
  const onBand = modern; // text colours switch to white on the coloured band
  const titleColor = onBand ? WHITE : minimal ? INK : brand;
  const labelColor = onBand ? mix(brand, 0.78) : MUTED;
  const valueColor = onBand ? WHITE : INK;

  if (modern) page.drawRectangle({ x: 0, y: H - bandH, width: W, height: bandH, color: brand });

  // title + meta block (aligned to the side opposite the logo)
  const titleX = logoLeft ? W - MX : MX; // right edge when mirrored
  const putRight = logoLeft;
  y = top - 24;
  text(TITLE, titleX, 25, bold, titleColor, putRight ? "r" : "l", titleX);
  y -= 22;
  for (const [label, value] of metaRows) {
    if (putRight) { text(`${label}  `, 0, 9, regular, labelColor, "r", titleX - bold.widthOfTextAtSize(value, 9)); text(value, 0, 9, bold, valueColor, "r", titleX); }
    else { text(label, MX, 9, regular, labelColor); text(value, MX + 112, 9, bold, valueColor); }
    y -= 14;
  }
  const afterMeta = y;

  // logo (or business name) block
  const markRight = !logoLeft, markX = markRight ? W - MX : MX;
  if (creatorLogo) {
    const { w, h } = fit(creatorLogo, logoMaxW, logoMaxH);
    const px = markRight ? W - MX - w : MX;
    if (modern) page.drawRectangle({ x: px - 8, y: top - h - 8 + 8, width: w + 16, height: h + 16, color: WHITE }); // contrast box for the logo on the band
    page.drawImage(creatorLogo, { x: px, y: top - h, width: w, height: h });
  } else {
    const shown = clip(business, 21, bold, CW / 2);
    y = top - 18;
    text(shown, markX, 21, bold, onBand ? WHITE : INK, markRight ? "r" : "l", markX);
    y -= 14; text("CREATIVE STUDIO", markX, 7, bold, onBand ? mix(brand, 0.78) : brand, markRight ? "r" : "l", markX);
  }
  y = modern ? H - bandH - 22 : afterMeta - 14;
  if (minimal) { page.drawLine({ start: { x: MX, y: y + 6 }, end: { x: W - MX, y: y + 6 }, thickness: 1.5, color: brand }); y -= 14; }

  // ================= Campaign =================
  const campaign = wrap(clean(quote.campaignName, 180), bold, 13, CW - 14);
  const campaignHeight = 22 + campaign.length * 16;
  if (!minimal) page.drawRectangle({ x: MX, y: y - campaignHeight + 4, width: 3, height: campaignHeight, color: brand });
  const cx = minimal ? MX : MX + 12;
  y -= 8; text("PROJECT / CAMPAIGN", cx, 7, bold, MUTED);
  for (const line of campaign) { y -= 16; text(line, cx, 13, bold, INK); }
  y -= 24;

  // ================= Party cards =================
  const colW = (CW - 18) / 2;
  const party = (x: number, heading: string, primary: string, contact: string | null, email: string | null, address: string | null, tax: string | null, logo?: PdfImage) => {
    const rows: [string, string, boolean][] = [["Name", clean(primary, 260), true]];
    if (contact && contact !== primary) rows.push(["Contact", clean(contact, 260), false]);
    if (email) rows.push(["Email", clean(email, 260), false]);
    if (address) rows.push(["Address", clean(address, 260), false]);
    if (tax) rows.push(["Tax ID", clean(tax, 260), false]);
    const textW = colW - 30 - 55 - (logo ? 70 : 0);
    const laid = rows.map(([label, value, strong]) => ({ label, strong, lines: wrap(value, strong ? bold : regular, strong ? 10 : 8.5, textW) }));
    const height = Math.max((rows.length > 1 ? 112 : 82) * (compact ? 0.85 : 1), 44 + laid.reduce((n, r) => n + r.lines.length * 12 + 5, 0));
    return { height, draw: (yTop: number, boxHeight = height) => {
      if (minimal) page.drawLine({ start: { x, y: yTop }, end: { x: x + colW, y: yTop }, thickness: 1, color: LINE });
      else page.drawRectangle({ x, y: yTop - boxHeight, width: colW, height: boxHeight, color: modern ? mix(brand, 0.92) : PAPER });
      if (modern) page.drawRectangle({ x, y: yTop - boxHeight, width: 3, height: boxHeight, color: brand });
      let yy = yTop - 22;
      page.drawText(heading, { x: x + 15, y: yy, size: 7, font: bold, color: modern ? brand : MUTED });
      yy -= 18;
      for (const row of laid) {
        page.drawText(row.label, { x: x + 15, y: yy, size: 8, font: regular, color: MUTED });
        for (const line of row.lines) { page.drawText(line, { x: x + 70, y: yy, size: row.strong ? 10 : 8.5, font: row.strong ? bold : regular, color: INK }); yy -= 12; }
        yy -= 5;
      }
      if (logo) { const { w, h } = fit(logo, 64, 52); page.drawImage(logo, { x: x + colW - 15 - w, y: yTop - 15 - h, width: w, height: h }); }
    } };
  };
  const c = quote.client ?? {};
  const left = party(MX, "PREPARED BY", business, profile.name, null, profile.address, profile.taxIdentifier, creatorLogo);
  const right = party(MX + colW + 18, "PREPARED FOR", c.company || c.name || "Client", c.name, c.email, c.address, c.taxInformation, clientLogo);
  const cardH = Math.max(left.height, right.height);
  ensure(cardH);
  left.draw(y, cardH); right.draw(y, cardH);
  y -= cardH + 22;

  // ================= Scope of work =================
  const amountW = 105, rateW = 92, qtyW = 48, numW = opt.lineNumbers ? 32 : 0;
  const cols = { n: MX, item: MX + numW, qty: MX + CW - amountW - rateW - qtyW, rate: MX + CW - amountW - rateW, amount: MX + CW - amountW };
  const headerH = 30 * (compact ? 0.85 : 1);
  const tableHeader = () => {
    const textColor = minimal ? brand : WHITE;
    if (minimal) page.drawLine({ start: { x: MX, y: y - headerH }, end: { x: W - MX, y: y - headerH }, thickness: 1.5, color: brand });
    else page.drawRectangle({ x: MX, y: y - headerH, width: CW, height: headerH, color: modern ? INK : brand });
    y -= headerH * 0.63;
    if (opt.lineNumbers) text("#", cols.n + 10, 8, bold, textColor);
    text("ITEM / DESCRIPTION", cols.item + 10, 8, bold, textColor);
    text("QTY.", cols.qty, 8, bold, textColor, "c", cols.rate); text("RATE", 0, 8, bold, textColor, "r", cols.amount - 10); text("AMOUNT", 0, 8, bold, textColor, "r", W - MX - 10);
    y -= headerH * 0.37;
  };
  ensure(80);
  text("SCOPE OF WORK", MX, 8, bold, brand); y -= 9;
  tableHeader();
  const itemW = cols.qty - cols.item - 20;
  type Row = { name: string; tag: string; description: string | null; qty: number; rate: number; amount: number };
  const rows: Row[] = [
    ...quote.items.map((i: any): Row => ({ name: i.name, tag: String(i.platform).toUpperCase(), description: i.description, qty: i.quantity, rate: i.unitRate, amount: Math.round(i.quantity * i.unitRate * 100) / 100 })),
    ...quote.packages.map((p: any): Row => ({ name: p.name, tag: "PACKAGE", description: p.description, qty: 1, rate: p.finalPrice, amount: p.finalPrice })),
  ];
  const pad = 18 * dens;
  rows.forEach((row, index) => {
    const nameLines = wrap(clean(row.name, 180), bold, 9, itemW);
    const descLines = row.description ? wrap(clean(row.description, 430), regular, 7.5, itemW) : [];
    const tagH = opt.platformTags ? 13 * dens : 0;
    const height = pad + 2 + nameLines.length * 11 + tagH + descLines.length * 10 + (descLines.length ? 3 : 0) + 6 * dens;
    if (y - height < MB) { newPage(true); tableHeader(); }
    if (!minimal && index % 2 === 1) page.drawRectangle({ x: MX, y: y - height, width: CW, height, color: PAPER });
    if (minimal) page.drawLine({ start: { x: MX, y: y - height }, end: { x: W - MX, y: y - height }, thickness: 0.5, color: LINE });
    let yy = y - pad;
    if (opt.lineNumbers) page.drawText(String(index + 1), { x: cols.n + 10, y: yy, size: 9, font: regular, color: INK });
    for (const line of nameLines) { page.drawText(line, { x: cols.item + 10, y: yy, size: 9, font: bold, color: INK }); yy -= 11; }
    if (opt.platformTags) { page.drawText(clean(row.tag, 70), { x: cols.item + 10, y: yy - 2, size: 6.8, font: bold, color: brand }); yy -= 13 * dens; }
    for (const line of descLines) { page.drawText(line, { x: cols.item + 10, y: yy, size: 7.5, font: regular, color: MUTED }); yy -= 10; }
    const base = y - pad;
    const q = String(row.qty), r = money(row.rate), a = money(row.amount);
    page.drawText(q, { x: cols.qty + (cols.rate - cols.qty - regular.widthOfTextAtSize(q, 9)) / 2, y: base, size: 9, font: regular, color: INK });
    page.drawText(r, { x: cols.amount - 10 - regular.widthOfTextAtSize(r, 9), y: base, size: 9, font: regular, color: INK });
    page.drawText(a, { x: W - MX - 10 - bold.widthOfTextAtSize(a, 9), y: base, size: 9, font: bold, color: INK });
    y -= height;
  });
  y -= 22;

  // ================= Summary =================
  const lines: [string, string, Rgb][] = [["Sub total", money(totals.subtotal), INK]];
  if (totals.discount !== 0) lines.push(["Discount", "- " + money(totals.discount), GREEN]);
  if (totals.adjustment !== 0) lines.push(["Adjustment", money(totals.adjustment), INK]);
  if (totals.tax !== 0) lines.push([`Tax (${Number(quote.taxRate)}%)`, money(totals.tax), INK]);
  const words = opt.amountInWords ? wrap(amountInWords(totals.total, quote.currency), regular, 9.5, 230) : [];
  ensure(lines.length * 22 + 130 + words.length * 13);
  const sx = W - MX - 250;
  for (const [label, value, color] of lines) {
    text(label, sx, 10, regular, color); text(value, 0, 10, bold, color, "r", W - MX); y -= 22;
  }
  if (modern) {
    page.drawRectangle({ x: sx - 12, y: y - 16, width: 262, height: 34, color: brand });
    y -= 6; text("Total", sx, 14, regular, WHITE); text(money(totals.total), 0, 16, bold, WHITE, "r", W - MX - 2); y -= 8;
  } else {
    page.drawLine({ start: { x: sx, y: y + 6 }, end: { x: W - MX, y: y + 6 }, thickness: minimal ? 1.5 : 0.8, color: minimal ? brand : LINE });
    y -= 14; text("Total", sx, 16, regular, INK); text(money(totals.total), 0, 17, bold, minimal ? brand : INK, "r", W - MX);
  }
  if (opt.amountInWords) {
    y -= 24; text("Amount payable in words", sx, 8, regular, MUTED);
    for (const line of words) { y -= 13; text(line, sx, 9.5, regular, INK); }
  }
  y -= 18; text("Thank you for considering this quotation.", sx, 8.5, regular, MUTED);
  if (opt.signatureLine) {
    y -= 34; page.drawLine({ start: { x: W - MX - 122, y: y + 12 }, end: { x: W - MX, y: y + 12 }, thickness: 0.8, color: LINE });
    text("Authorised representative", 0, 7.5, regular, MUTED, "r", W - MX);
    y -= 30;
  } else y -= 16;

  // ================= Terms, payment details and notes: their own page(s), never split from the financials =================
  const section = (title: string, body: string) => {
    ensure(48); text(title, MX, 12, bold, brand); y -= 8;
    page.drawLine({ start: { x: MX, y }, end: { x: MX + 36, y }, thickness: 1.5, color: brand }); y -= 16;
    for (const line of wrap(body, regular, 9, CW)) { ensure(16); text(line, MX, 9, regular, MUTED); y -= 14; }
    y -= 14;
  };
  const termsText = clean(quote.terms), paymentText = clean(quote.paymentTerms), notesText = clean(quote.notes);
  const instructions = clean(profile.paymentInstructions);
  const contact = clean(profile.contactEmail || profile.website || profile.phone, 180);
  if (termsText || paymentText || notesText || instructions) {
    newPage(true);
    if (termsText) section("Terms and Conditions", termsText);
    if (paymentText) section("Payment terms", paymentText);
    if (instructions) section("Payment details", instructions);
    if (notesText) section("Additional notes", notesText);
    if (contact) { ensure(20); text(`For any enquiries, contact ${contact}`, MX, 9, bold, INK); }
  } else if (contact) {
    ensure(24); text(`For any enquiries, contact ${contact}`, MX, 9, bold, INK);
  }

  // ================= Footer on every page =================
  let footerNote = clean(profile.pdfFooterNote, 160);
  while (footerNote.length > 1 && regular.widthOfTextAtSize(footerNote, 7) > CW) footerNote = footerNote.slice(0, -2) + "-";
  const pages = doc.pages.map(p => new Page(p));
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: MX, y: 40 }, end: { x: W - MX, y: 40 }, thickness: 0.5, color: LINE });
    if (footerNote) p.drawText(footerNote, { x: MX + (CW - regular.widthOfTextAtSize(footerNote, 7)) / 2, y: 16, size: 7, font: regular, color: MUTED });
    p.drawText(`${business}  |  ${clean(quote.number, 60)}`, { x: MX, y: 28, size: 7, font: regular, color: MUTED });
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, { x: W - MX - regular.widthOfTextAtSize(label, 7), y: 28, size: 7, font: regular, color: MUTED });
  });
  return doc.build();
}
