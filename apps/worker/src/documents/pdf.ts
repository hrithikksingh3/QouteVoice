import type { Totals } from "../money";
import { PdfBuilder, jpegImage, pngImage, textWidth, type PdfImage, type PdfPage, type Rgb } from "./pdfwriter";

export interface DocumentModel {
  quote: any; profile: any; totals: Totals;
  creatorLogo?: { bytes: Uint8Array; contentType: string };
  clientLogo?: { bytes: Uint8Array; contentType: string };
}

const W = 595.28, H = 841.89, MX = 36, MT = 34, MB = 52, CW = W - 2 * MX;

const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const INK = hex("#20232B"), MUTED = hex("#626A73"), PAPER = hex("#F3F6F7"), LINE = hex("#D9DEE2"), GREEN = hex("#169B45"), WHITE: Rgb = [1, 1, 1];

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

export function formatMoney(value: number, currency: string): string {
  const [whole, frac] = Math.abs(value).toFixed(2).split(".");
  return `${value < 0 ? "-" : ""}${clean(currency, 3)} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${frac}`;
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
    const group = whole % 1000;
    if (group > 0) groups.unshift(threeDigits(group) + (position ? " " + units[position] : ""));
  }
  return `${groups.join(" ") || "Zero"} ${clean(currency, 3)}${rest > 0 ? ` and ${String(rest).padStart(2, "0")}/100` : ""} only`;
}

export async function buildPdf(model: DocumentModel): Promise<Uint8Array> {
  const { quote, profile, totals } = model;
  const doc = new PdfBuilder({ title: `Quotation ${clean(quote.number, 60)}`, producer: "QuoteVoice" });
  const regular: Font = { bold: false, widthOfTextAtSize: (t, size) => textWidth(t, size, false) };
  const bold: Font = { bold: true, widthOfTextAtSize: (t, size) => textWidth(t, size, true) };
  const brand = hex(brandColor(profile.brandColor));
  const business = clean(profile.businessName || profile.name, 70);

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
    if (continuation) {
      page.drawText(`Quotation ${clean(quote.number, 60)}`, { x: MX, y: y - 10, size: 9, font: bold, color: brand });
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

  // ---- Header ----
  newPage(false);
  const top = y;
  y = top - 24; text("Quotation", MX, 25, bold, brand);
  const meta: [string, string][] = [["Quotation #", clean(quote.number, 100)], ["Quotation date", fmtDate(quote.issueDate)], ["Valid until", fmtDate(quote.expiryDate)]];
  y -= 22;
  for (const [label, value] of meta) { text(label, MX, 9, regular, MUTED); text(value, MX + 112, 9, bold, INK); y -= 14; }
  if (creatorLogo) {
    const { w, h } = fit(creatorLogo, 150, 68);
    page.drawImage(creatorLogo, { x: W - MX - w, y: top - h, width: w, height: h });
  } else {
    const saved = y; y = top - 18;
    let shown = business;
    while (shown.length > 1 && bold.widthOfTextAtSize(shown, 21) > CW / 2) shown = shown.slice(0, -2) + "-";
    text(shown, W - MX - bold.widthOfTextAtSize(shown, 21), 21, bold, INK);
    y -= 14; text("CREATIVE STUDIO", 0, 7, bold, brand, "r", W - MX);
    y = saved;
  }
  y -= 14;

  // ---- Campaign ----
  const campaign = wrap(clean(quote.campaignName, 180), bold, 13, CW - 14);
  const campaignHeight = 22 + campaign.length * 16;
  page.drawRectangle({ x: MX, y: y - campaignHeight + 4, width: 3, height: campaignHeight, color: brand });
  y -= 8; text("PROJECT / CAMPAIGN", MX + 12, 7, bold, MUTED);
  for (const line of campaign) { y -= 16; text(line, MX + 12, 13, bold, INK); }
  y -= 24;

  // ---- Party cards ----
  const colW = (CW - 18) / 2;
  const party = (x: number, heading: string, primary: string, contact: string | null, email: string | null, address: string | null, tax: string | null, logo?: PdfImage) => {
    const rows: [string, string, boolean][] = [["Name", clean(primary, 260), true]];
    if (contact && contact !== primary) rows.push(["Contact", clean(contact, 260), false]);
    if (email) rows.push(["Email", clean(email, 260), false]);
    if (address) rows.push(["Address", clean(address, 260), false]);
    if (tax) rows.push(["Tax ID", clean(tax, 260), false]);
    const textW = colW - 30 - 55 - (logo ? 70 : 0);
    const laid = rows.map(([label, value, strong]) => ({ label, strong, lines: wrap(value, strong ? bold : regular, strong ? 10 : 8.5, textW) }));
    const height = Math.max(rows.length > 1 ? 112 : 82, 44 + laid.reduce((n, r) => n + r.lines.length * 12 + 5, 0));
    return { height, draw: (yTop: number, boxHeight = height) => {
      page.drawRectangle({ x, y: yTop - boxHeight, width: colW, height: boxHeight, color: PAPER });
      let yy = yTop - 22;
      page.drawText(heading, { x: x + 15, y: yy, size: 7, font: bold, color: MUTED });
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
  const left = party(MX, "QUOTATION BY", business, profile.name, null, profile.address, profile.taxIdentifier, creatorLogo);
  const right = party(MX + colW + 18, "QUOTATION TO", c.company || c.name || "Client", c.name, c.email, c.address, c.taxInformation, clientLogo);
  const cardH = Math.max(left.height, right.height);
  ensure(cardH);
  left.draw(y, cardH); right.draw(y, cardH);
  y -= cardH + 22;

  // ---- Scope of work ----
  const cols = { n: MX, item: MX + 32, qty: MX + CW - 105 - 92 - 48, rate: MX + CW - 105 - 92, amount: MX + CW - 105 };
  const tableHeader = () => {
    page.drawRectangle({ x: MX, y: y - 30, width: CW, height: 30, color: brand });
    y -= 19;
    text("#", cols.n + 10, 8, bold, WHITE); text("ITEM / DESCRIPTION", cols.item + 10, 8, bold, WHITE);
    text("QTY.", cols.qty, 8, bold, WHITE, "c", cols.rate); text("RATE", 0, 8, bold, WHITE, "r", cols.amount - 10); text("AMOUNT", 0, 8, bold, WHITE, "r", W - MX - 10);
    y -= 11;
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
  rows.forEach((row, index) => {
    const nameLines = wrap(clean(row.name, 180), bold, 9, itemW);
    const descLines = row.description ? wrap(clean(row.description, 430), regular, 7.5, itemW) : [];
    const height = 20 + nameLines.length * 11 + 9 + descLines.length * 10 + (descLines.length ? 3 : 0);
    if (y - height < MB) { newPage(true); tableHeader(); }
    if (index % 2 === 1) page.drawRectangle({ x: MX, y: y - height, width: CW, height, color: PAPER });
    let yy = y - 18;
    page.drawText(String(index + 1), { x: cols.n + 10, y: yy, size: 9, font: regular, color: INK });
    for (const line of nameLines) { page.drawText(line, { x: cols.item + 10, y: yy, size: 9, font: bold, color: INK }); yy -= 11; }
    page.drawText(clean(row.tag, 70), { x: cols.item + 10, y: yy - 2, size: 6.8, font: bold, color: brand }); yy -= 13;
    for (const line of descLines) { page.drawText(line, { x: cols.item + 10, y: yy, size: 7.5, font: regular, color: MUTED }); yy -= 10; }
    const base = y - 18;
    const q = String(row.qty), r = formatMoney(row.rate, quote.currency), a = formatMoney(row.amount, quote.currency);
    page.drawText(q, { x: cols.qty + (cols.rate - cols.qty - regular.widthOfTextAtSize(q, 9)) / 2, y: base, size: 9, font: regular, color: INK });
    page.drawText(r, { x: cols.amount - 10 - regular.widthOfTextAtSize(r, 9), y: base, size: 9, font: regular, color: INK });
    page.drawText(a, { x: W - MX - 10 - bold.widthOfTextAtSize(a, 9), y: base, size: 9, font: bold, color: INK });
    y -= height;
  });
  y -= 22;

  // ---- Summary ----
  const cur = quote.currency;
  const lines: [string, string, Rgb][] = [["Sub total", formatMoney(totals.subtotal, cur), INK]];
  if (totals.discount !== 0) lines.push(["Discount", "- " + formatMoney(totals.discount, cur), GREEN]);
  if (totals.adjustment !== 0) lines.push(["Adjustment", formatMoney(totals.adjustment, cur), INK]);
  if (totals.tax !== 0) lines.push([`Tax (${Number(quote.taxRate)}%)`, formatMoney(totals.tax, cur), INK]);
  const showWords = profile.showAmountInWords !== false, showSignature = profile.showSignatureLine !== false;
  const words = showWords ? wrap(amountInWords(totals.total, cur), regular, 9.5, 230) : [];
  ensure(lines.length * 22 + 120 + words.length * 13);
  const sx = W - MX - 250;
  for (const [label, value, color] of lines) {
    text(label, sx, 10, regular, color); text(value, 0, 10, bold, color, "r", W - MX); y -= 22;
  }
  page.drawLine({ start: { x: sx, y: y + 6 }, end: { x: W - MX, y: y + 6 }, thickness: 0.8, color: LINE });
  y -= 14; text("Total", sx, 16, regular, INK); text(formatMoney(totals.total, cur), 0, 17, bold, INK, "r", W - MX);
  if (showWords) {
    y -= 24; text("Amount payable in words", sx, 8, regular, MUTED);
    for (const line of words) { y -= 13; text(line, sx, 9.5, regular, INK); }
  }
  y -= 18; text("Thank you for considering this quotation.", sx, 8.5, regular, MUTED);
  if (showSignature) {
    y -= 34; page.drawLine({ start: { x: W - MX - 122, y: y + 12 }, end: { x: W - MX, y: y + 12 }, thickness: 0.8, color: LINE });
    text("Authorised representative", 0, 7.5, regular, MUTED, "r", W - MX);
    y -= 30;
  } else y -= 16;

  // ---- Terms, payment details and notes: always on their own page(s), never split from the financials ----
  const section = (title: string, body: string) => {
    ensure(48); text(title, MX, 12, bold, brand); y -= 8;
    page.drawLine({ start: { x: MX, y }, end: { x: MX + 36, y }, thickness: 1.5, color: brand }); y -= 16;
    for (const line of wrap(body, regular, 9, CW)) { ensure(16); text(line, MX, 9, regular, MUTED); y -= 14; }
    y -= 14;
  };
  const termsText = clean(quote.terms), paymentText = clean(quote.paymentTerms), notesText = clean(quote.notes);
  const instructions = clean(profile.paymentInstructions);
  const contact = clean(profile.website || profile.phone, 180);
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

  // ---- Footer on every page ----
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

interface Font { bold: boolean; widthOfTextAtSize(text: string, size: number): number }

/** Thin adapter so layout code reads like a drawing API. */
class Page {
  constructor(private p: PdfPage) {}
  drawText(v: string, o: { x: number; y: number; size: number; font: Font; color: Rgb }) { this.p.text(v, o.x, o.y, o.size, o.color, o.font.bold); }
  drawRectangle(o: { x: number; y: number; width: number; height: number; color: Rgb }) { this.p.rect(o.x, o.y, o.width, o.height, o.color); }
  drawLine(o: { start: { x: number; y: number }; end: { x: number; y: number }; thickness: number; color: Rgb }) { this.p.line(o.start.x, o.start.y, o.end.x, o.end.y, o.thickness, o.color); }
  drawImage(img: PdfImage, o: { x: number; y: number; width: number; height: number }) { this.p.image(img, o.x, o.y, o.width, o.height); }
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : clean(iso, 20);
}
