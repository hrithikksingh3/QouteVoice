import { HELVETICA, HELVETICA_BOLD } from "./fontMetrics";

/**
 * A deliberately small PDF 1.4 writer: Helvetica / Helvetica-Bold (PDF core fonts, so nothing
 * is embedded), filled rectangles, lines, and JPEG / simple PNG images. It exists because the
 * Workers free plan allows ~10 ms of CPU per request and general-purpose PDF libraries cost
 * several times that for a one-page document. Text must already be Latin-1 (see `clean`).
 */
export type Rgb = [number, number, number];

export const textWidth = (text: string, size: number, bold = false): number => {
  const table = bold ? HELVETICA_BOLD : HELVETICA;
  let units = 0;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); units += c >= 32 && c <= 255 ? table[c - 32] : 0; }
  return (units * size) / 1000;
};

const num = (n: number) => (Math.round(n * 100) / 100).toString();
const color = (c: Rgb) => c.map(v => num(v)).join(" ");
function pdfString(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x28 || c === 0x29 || c === 0x5c) out += "\\" + text[i];
    else if (c < 32 || c > 126) out += "\\" + (c & 0xff).toString(8).padStart(3, "0");
    else out += text[i];
  }
  return out;
}

export interface PdfImage { width: number; height: number; dict: string; data: Uint8Array }

const be32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

/** Parses a JPEG (grayscale or RGB) so it can be embedded without decoding. */
export function jpegImage(bytes: Uint8Array): PdfImage | null {
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) { i++; continue; }
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) {
      const height = (bytes[i + 5] << 8) | bytes[i + 6], width = (bytes[i + 7] << 8) | bytes[i + 8], comps = bytes[i + 9];
      if (!width || !height || (comps !== 1 && comps !== 3)) return null;
      return { width, height, data: bytes, dict: `/ColorSpace /${comps === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode` };
    }
    i += 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
  }
  return null;
}

/** Parses non-interlaced grayscale / RGB / palette PNGs; the IDAT stream is reused as-is (Predictor 15). */
export function pngImage(bytes: Uint8Array): PdfImage | null {
  if (bytes.length < 33 || bytes[1] !== 0x50) return null;
  const width = be32(bytes, 16), height = be32(bytes, 20), depth = bytes[24], type = bytes[25], interlace = bytes[28];
  if (interlace !== 0 || !width || !height || width > 8192 || height > 8192) return null;
  const idat: Uint8Array[] = []; let palette: Uint8Array | null = null;
  for (let o = 8; o + 12 <= bytes.length;) {
    const len = be32(bytes, o), name = String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]);
    if (o + 12 + len > bytes.length) return null;
    const body = bytes.subarray(o + 8, o + 8 + len);
    if (name === "IDAT") idat.push(body); else if (name === "PLTE") palette = body; else if (name === "IEND") break;
    o += 12 + len;
  }
  if (!idat.length) return null;
  const data = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  idat.reduce((off, c) => (data.set(c, off), off + c.length), 0);
  let space: string, colors: number;
  if (type === 0 && depth === 8) { space = "/DeviceGray"; colors = 1; }
  else if (type === 2 && depth === 8) { space = "/DeviceRGB"; colors = 3; }
  else if (type === 3 && palette && [1, 2, 4, 8].includes(depth)) {
    space = `[/Indexed /DeviceRGB ${palette.length / 3 - 1} <${Array.from(palette, b => b.toString(16).padStart(2, "0")).join("")}>]`; colors = 1;
  } else return null; // alpha channels need decoding: skipped to protect the CPU budget
  return { width, height, data, dict: `/ColorSpace ${space} /BitsPerComponent ${depth} /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${colors} /BitsPerComponent ${depth} /Columns ${width} >>` };
}

export class PdfPage {
  ops: string[] = [];
  constructor(public width: number, public height: number, private imageIndex: (img: PdfImage) => number) {}
  text(value: string, x: number, y: number, size: number, c: Rgb, bold = false) {
    this.ops.push(`BT /${bold ? "F2" : "F1"} ${num(size)} Tf ${color(c)} rg ${num(x)} ${num(y)} Td (${pdfString(value)}) Tj ET`);
  }
  /** Text rotated counter-clockwise by `degrees` around its start point (used for watermarks). */
  textRotated(value: string, x: number, y: number, size: number, c: Rgb, degrees: number, bold = false) {
    const r = (degrees * Math.PI) / 180, cos = Math.cos(r).toFixed(4), sin = Math.sin(r).toFixed(4), negSin = (-Math.sin(r)).toFixed(4);
    this.ops.push(`BT /${bold ? "F2" : "F1"} ${num(size)} Tf ${color(c)} rg ${cos} ${sin} ${negSin} ${cos} ${num(x)} ${num(y)} Tm (${pdfString(value)}) Tj ET`);
  }
  rect(x: number, y: number, w: number, h: number, c: Rgb) { this.ops.push(`${color(c)} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`); }
  line(x1: number, y1: number, x2: number, y2: number, thickness: number, c: Rgb) {
    this.ops.push(`${color(c)} RG ${num(thickness)} w ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`);
  }
  image(img: PdfImage, x: number, y: number, w: number, h: number) { this.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /Im${this.imageIndex(img)} Do Q`); }
}

export class PdfBuilder {
  pages: PdfPage[] = [];
  private images: PdfImage[] = [];
  constructor(private info: { title: string; producer: string }) {}

  addPage(width: number, height: number): PdfPage {
    const page = new PdfPage(width, height, img => { let i = this.images.indexOf(img); if (i < 0) i = this.images.push(img) - 1; return i + 1; });
    this.pages.push(page);
    return page;
  }

  build(): Uint8Array {
    const chunks: Uint8Array[] = []; const offsets: number[] = []; let size = 0;
    const enc = new TextEncoder();
    const push = (data: string | Uint8Array) => { const b = typeof data === "string" ? enc.encode(data) : data; chunks.push(b); size += b.length; };
    const object = (id: number, body: string | (() => void)) => {
      offsets[id] = size; push(`${id} 0 obj\n`);
      if (typeof body === "string") push(body); else body();
      push("\nendobj\n");
    };
    const imageBase = 6, firstPage = imageBase + this.images.length;
    const ids = this.pages.map((_, i) => firstPage + i * 2);
    push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Count ${this.pages.length} /Kids [${ids.map(i => `${i} 0 R`).join(" ")}] >>`);
    object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    object(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    object(5, `<< /Title (${pdfString(this.info.title)}) /Producer (${pdfString(this.info.producer)}) /Creator (${pdfString(this.info.producer)}) >>`);
    this.images.forEach((img, i) => object(imageBase + i, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} ${img.dict} /Length ${img.data.length} >>\nstream\n`);
      push(img.data); push("\nendstream");
    }));
    const xobjects = this.images.length ? ` /XObject << ${this.images.map((_, i) => `/Im${i + 1} ${imageBase + i} 0 R`).join(" ")} >>` : "";
    this.pages.forEach((page, i) => {
      const pageId = ids[i], contentId = pageId + 1;
      object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(page.width)} ${num(page.height)}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects} >> >>`);
      const content = enc.encode(page.ops.join("\n"));
      object(contentId, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push("\nendstream"); });
    });
    const count = firstPage + this.pages.length * 2;
    const xref = size;
    push(`xref\n0 ${count}\n0000000000 65535 f \n` + Array.from({ length: count - 1 }, (_, i) => String(offsets[i + 1]).padStart(10, "0") + " 00000 n \n").join(""));
    push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(size); let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  }
}
