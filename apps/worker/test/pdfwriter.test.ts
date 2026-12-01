import { describe, expect, it } from "vitest";
import { zlibSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { PdfBuilder, jpegImage, pngImage, textWidth } from "../src/documents/pdfwriter";
import { buildPdf, formatMoney } from "../src/documents/pdf";
import { calculate } from "../src/money";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer);
  v.setUint32(0, data.length); out.set(new TextEncoder().encode(type), 4); out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** Builds a valid non-interlaced 8-bit PNG (type 2 = RGB, 6 = RGBA) of a flat colour. */
function png(width: number, height: number, type: 2 | 6): Uint8Array {
  const channels = type === 2 ? 3 : 4, row = 1 + width * channels, raw = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) for (let i = 1; i < row; i++) raw[y * row + i] = 200;
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, width); v.setUint32(4, height); ihdr[8] = 8; ihdr[9] = type;
  const parts = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlibSync(raw)), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const JPEG_1X1 = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="), c => c.charCodeAt(0));

describe("PDF writer", () => {
  it("measures Helvetica text from AFM metrics", () => {
    expect(textWidth("Hello", 10)).toBeCloseTo(((722 + 556 + 222 + 222 + 556) / 1000) * 10, 5);
    expect(textWidth("Hello", 10, true)).toBeGreaterThan(textWidth("Hello", 10));
  });

  it("escapes PDF string syntax and Latin-1 bytes", async () => {
    const b = new PdfBuilder({ title: "T (x)", producer: "t" });
    b.addPage(200, 200).text("a) (b \\ é", 10, 10, 9, [0, 0, 0]);
    const doc = await PDFDocument.load(b.build());
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("T (x)");
  });

  it("parses embeddable images and refuses ones that would need decoding", () => {
    expect(png(4, 3, 2) && pngImage(png(4, 3, 2))).toMatchObject({ width: 4, height: 3 });
    expect(pngImage(png(4, 3, 6))).toBeNull(); // alpha channel: skipped
    expect(pngImage(new Uint8Array(40))).toBeNull();
    expect(jpegImage(JPEG_1X1)).toMatchObject({ width: 1, height: 1 });
    expect(jpegImage(new Uint8Array([0xff, 0xd8, 1, 2, 3]))).toBeNull();
  });

  it("embeds logos into a document that independent parsers accept", async () => {
    const quote = { number: "Q-1", campaignName: "C", issueDate: "2026-01-01", expiryDate: "2026-02-01", currency: "INR", taxRate: 0, items: [{ platform: "X", name: "N", quantity: 1, unitRate: 10 }], packages: [], client: { name: "Cl" } };
    const totals = calculate(quote.items, [], 0, 0, 0);
    const bytes = await buildPdf({ quote, profile: { name: "P", brandColor: "#112233" }, totals, creatorLogo: { bytes: png(40, 20, 2), contentType: "image/png" }, clientLogo: { bytes: JPEG_1X1, contentType: "image/jpeg" } });
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text).toContain("/Subtype /Image");
    expect(text).toContain("/DCTDecode");
    expect(text).toContain("/Predictor 15");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    // A logo that cannot be embedded (alpha PNG) must not break generation.
    const noLogo = await buildPdf({ quote, profile: { name: "P", brandColor: "bad" }, totals, creatorLogo: { bytes: png(4, 4, 6), contentType: "image/png" } });
    expect(new TextDecoder("latin1").decode(noLogo)).not.toContain("/Subtype /Image");
  });
});

describe("PDF layout: terms on their own page", () => {
  const base = { number: "Q-1", campaignName: "C", issueDate: "2026-01-01", expiryDate: "2026-02-01", currency: "INR", taxRate: 0, items: [{ platform: "X", name: "N", quantity: 1, unitRate: 10 }], packages: [], client: { name: "Cl" } };
  const totals = calculate(base.items, [], 0, 0, 0);
  const pageTexts = (bytes: Uint8Array) => [...new TextDecoder("latin1").decode(bytes).matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(m => m[1]);

  it("keeps the financial summary on page 1 and starts terms, payment terms and notes together on page 2", async () => {
    const quote = { ...base, terms: "Terms body", paymentTerms: "Payment body", notes: "Notes body" };
    const bytes = await buildPdf({ quote, profile: { name: "P" }, totals });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
    const [first, second] = pageTexts(bytes);
    expect(first).toContain("Sub total");
    expect(first).not.toMatch(/Terms and Conditions|Payment terms|Additional notes/);
    for (const heading of ["Terms and Conditions", "Payment terms", "Additional notes", "Terms body", "Payment body", "Notes body"]) expect(second).toContain(heading);
  });

  it("does not add an empty page when there are no terms, payment terms, notes or payment details", async () => {
    const bytes = await buildPdf({ quote: base, profile: { name: "P", website: "https://x.example" }, totals });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    expect(pageTexts(bytes)[0]).toContain("For any enquiries");
  });

  it("honours the profile's PDF options", async () => {
    const profile = { name: "P", showAmountInWords: false, showSignatureLine: false, pdfFooterNote: "Thanks for your trust", paymentInstructions: "Bank: HDFC 1234" };
    const bytes = await buildPdf({ quote: base, profile, totals });
    const [first, second] = pageTexts(bytes);
    expect(first).not.toContain("Amount payable in words");
    expect(first).not.toContain("Authorised representative");
    expect(first).toContain("Thanks for your trust");
    expect(second).toContain("Payment details");
    expect(second).toContain("Bank: HDFC 1234");
  });
});

describe("PDF design options", () => {
  const baseQuote = { number: "Q-9", campaignName: "Camp", issueDate: "2026-06-01", expiryDate: "2026-07-01", currency: "USD", taxRate: 0, status: "Draft", reference: "PO-5",
    items: [{ platform: "Instagram", name: "Reel", quantity: 2, unitRate: 1500, description: "short" }], packages: [], client: { name: "Cl", company: "Acme" } };
  const totals = calculate(baseQuote.items, [], 0, 0, 0);
  const render = async (profile: Record<string, unknown> = {}, quote: Record<string, unknown> = {}) => {
    const bytes = await buildPdf({ quote: { ...baseQuote, ...quote }, profile: { name: "P", brandColor: "#112233", ...profile }, totals });
    const text = new TextDecoder("latin1").decode(bytes);
    return { bytes, text, pages: (await PDFDocument.load(bytes)).getPageCount() };
  };

  it("uses the chosen title everywhere, and A4 or US Letter paper", async () => {
    const a4 = await render();
    expect(a4.text).toContain("MediaBox [0 0 595.28 841.89]");
    expect(a4.text).toContain("(Quotation)");
    const custom = await render({ pdfTitle: "Proposal", pdfPaper: "Letter" });
    expect(custom.text).toContain("MediaBox [0 0 612 792]");
    expect(custom.text).toContain("(Proposal)");
    expect(custom.text).toContain("Proposal #");
    expect(custom.text).not.toContain("(Quotation)");
  });

  it("formats dates and money as chosen, and prints the reference", async () => {
    expect((await render()).text).toContain("01 JUN 2026");
    expect((await render({ pdfDateFormat: "mdy" })).text).toContain("Jun 1, 2026");
    expect((await render({ pdfDateFormat: "iso" })).text).toContain("2026-06-01");
    expect((await render()).text).toContain("USD 3,000.00");
    expect((await render({ pdfCurrencyStyle: "symbol" })).text).toContain("$3,000.00");
    expect((await render({ pdfCurrencyStyle: "symbol" }, { currency: "INR" })).text).toContain("Rs 3,000.00");
    expect((await render({ pdfCurrencyStyle: "symbol" }, { currency: "ZZZ" })).text).toContain("ZZZ 3,000.00"); // unknown symbol falls back to the code
    expect((await render()).text).toContain("PO-5");
    expect(formatMoney(-5, "GBP", "symbol")).toBe("-£5.00");
  });

  it("can hide line numbers and platform tags", async () => {
    const full = await render();
    expect(full.text).toContain("(INSTAGRAM)");
    expect(full.text).toMatch(/\(#\) Tj/);
    const bare = await render({ pdfShowLineNumbers: false, pdfShowPlatformTags: false });
    expect(bare.text).not.toContain("(INSTAGRAM)");
    expect(bare.text).not.toMatch(/\(#\) Tj/);
  });

  it("offers three genuinely different templates that all stay valid PDFs", async () => {
    const outputs = await Promise.all((["classic", "modern", "minimal"] as const).map(pdfTemplate => render({ pdfTemplate })));
    expect(new Set(outputs.map(o => o.text)).size).toBe(3);
    for (const o of outputs) { expect(o.pages).toBeGreaterThanOrEqual(1); expect(o.text).toContain("Sub total"); expect(o.text).toContain("Camp"); }
    expect((await render({ pdfTemplate: "bogus" })).text).toBe((await render()).text); // unknown values fall back to classic
  });

  it("mirrors the header when the logo is on the left, and honours the logo size", async () => {
    const logo = { bytes: png(300, 100, 2), contentType: "image/png" };
    const logoPdf = (profile: Record<string, unknown>) => buildPdf({ quote: baseQuote, profile: { name: "P", brandColor: "#112233", ...profile }, totals, creatorLogo: logo }).then(b => new TextDecoder("latin1").decode(b));
    const [right, left, large, small] = await Promise.all([logoPdf({}), logoPdf({ pdfLogoPosition: "left" }), logoPdf({ pdfLogoSize: "large" }), logoPdf({ pdfLogoSize: "small" })]);
    expect(new Set([right, left, large, small]).size).toBe(4);
    expect(/q ([\d.]+) 0 0 [\d.]+ 36 /.test(left)).toBe(true); // image placed at the left margin
  });

  it("compact density fits more rows on a page", async () => {
    const many = { items: Array.from({ length: 80 }, (_, i) => ({ platform: "X", name: `Item ${i}`, quantity: 1, unitRate: 10, description: "d" })) };
    const t = calculate(many.items, [], 0, 0, 0);
    const pages = async (pdfDensity: string) => (await PDFDocument.load(await buildPdf({ quote: { ...baseQuote, ...many }, profile: { name: "P", pdfDensity }, totals: t }))).getPageCount();
    expect(await pages("compact")).toBeLessThan(await pages("comfortable"));
  });

  it("stamps CANCELLED / EXPIRED across every page unless switched off", async () => {
    expect((await render({}, { status: "Cancelled" })).text).toContain("(CANCELLED)");
    expect((await render({}, { status: "Expired" })).text).toContain("(EXPIRED)");
    expect((await render({}, { status: "Sent" })).text).not.toMatch(/\((CANCELLED|EXPIRED)\)/);
    expect((await render({ pdfWatermarkStatus: false }, { status: "Cancelled" })).text).not.toContain("(CANCELLED)");
    const long = await render({}, { status: "Cancelled", items: Array.from({ length: 40 }, (_, i) => ({ platform: "X", name: `Item ${i}`, quantity: 1, unitRate: 10 })) });
    expect(long.pages).toBeGreaterThan(1);
    expect((long.text.match(/\(CANCELLED\)/g) ?? []).length).toBe(long.pages);
  });

  it("never lets hostile option values reach the document", async () => {
    const r = await render({ pdfTitle: "Evil ) Tj /Pwn", pdfDateFormat: "../../x", pdfPaper: "Folio" });
    expect(r.text).not.toContain("/Pwn Tj");
    expect(r.text).toContain("MediaBox [0 0 595.28 841.89]");
  });
});
