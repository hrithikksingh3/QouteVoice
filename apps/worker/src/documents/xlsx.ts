import { strToU8, zipSync } from "fflate";
import type { Totals } from "../money";
import { brandColor } from "./pdf";

/**
 * Dependency-light .xlsx writer (OOXML + fflate). Text is written as inline strings, so
 * user content can never be interpreted as a formula; values that start with = + - @ are
 * additionally prefixed with an apostrophe to stay safe if the sheet is exported to CSV.
 */
type Style = 0 | 1 | 2 | 3 | 4 | 5; // default, header, money, bold, wrap, bold money
interface Cell { v?: string | number | null; f?: string; s?: Style }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
export const safeText = (value: unknown): string => {
  const s = value === null || value === undefined ? "" : String(value);
  return s && "=+-@".includes(s[0]) ? "'" + s : s;
};
const colName = (i: number) => String.fromCharCode(65 + i);

interface Sheet { name: string; widths: number[]; rows: Cell[][]; landscape?: boolean; freeze?: boolean }

function sheetXml(sheet: Sheet): string {
  const lastCol = colName(Math.max(0, ...sheet.rows.map(r => r.length - 1)));
  const rowsXml = sheet.rows.map((cells, r) => {
    const body = cells.map((cell, c) => {
      if (cell.v === undefined && !cell.f) return "";
      const ref = `${colName(c)}${r + 1}`, s = cell.s ? ` s="${cell.s}"` : "";
      if (cell.f) return `<c r="${ref}"${s}><f>${esc(cell.f)}</f>${typeof cell.v === "number" ? `<v>${cell.v}</v>` : ""}</c>`;
      if (typeof cell.v === "number") return `<c r="${ref}"${s}><v>${cell.v}</v></c>`;
      return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(String(cell.v ?? ""))}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}" ht="${r === 0 ? 26 : 20}" customHeight="1">${body}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${lastCol}${sheet.rows.length}"/>
<sheetViews><sheetView workbookViewId="0">${sheet.freeze === false ? "" : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews>
<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rowsXml}</sheetData>
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="${sheet.landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const stylesXml = (brand: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${brand.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9DEE2"/></left><right style="thin"><color rgb="FFD9DEE2"/></right><top style="thin"><color rgb="FFD9DEE2"/></top><bottom style="thin"><color rgb="FFD9DEE2"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1"><alignment vertical="center"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/></styleSheet>`;

export interface XlsxModel { quote: any; profile: any; totals: Totals }

export function buildXlsx({ quote: q, profile: p, totals: t }: XlsxModel): Uint8Array {
  const text = (v: unknown, s?: Style): Cell => ({ v: safeText(v), s });
  const lines = q.items.length, packs = q.packages.length;
  const itemSum = q.items.reduce((n: number, i: any) => n + Math.round(i.quantity * i.unitRate * 100) / 100, 0);
  const packSum = q.packages.reduce((n: number, x: any) => n + x.finalPrice, 0);

  const summary: Sheet = { name: "Quotation Summary", widths: [30, 45], rows: [
    [text(p.businessName || p.name, 1), text("", 1)],
    [text(`Quotation ${q.number}`, 3), {}],
    [{}, {}],
    [text("Client"), text(q.client?.company || q.client?.name)],
    [text("Campaign"), text(q.campaignName)],
    [text("Currency"), text(q.currency)],
    [text("Issued"), text(q.issueDate)],
    [text("Valid until"), text(q.expiryDate)],
    [{}, {}],
    [text("Subtotal"), { f: `SUM(Deliverables!E2:E${Math.max(2, lines + 1)})+SUM(Packages!C2:C${Math.max(2, packs + 1)})`, v: Math.round((itemSum + packSum) * 100) / 100, s: 2 }],
    [text("Discount"), { v: t.discount, s: 2 }],
    [text("Adjustment"), { v: t.adjustment, s: 2 }],
    [text("Tax rate (%)"), { v: Number(q.taxRate), s: 2 }],
    [text("Tax"), { f: "ROUND((B10-B11+B12)*B13/100,2)", v: t.tax, s: 2 }],
    [text("Total", 3), { f: "ROUND(B10-B11+B12+B14,2)", v: t.total, s: 5 }],
    [{}, {}],
    [text("Server verified total"), { v: t.total, s: 2 }],
  ] };

  const deliverables: Sheet = { name: "Deliverables", widths: [22, 40, 12, 16, 18], rows: [
    ["Platform", "Deliverable", "Quantity", "Rate", "Amount"].map(h => text(h, 1)),
    ...q.items.map((i: any, n: number): Cell[] => [text(i.platform), text(i.name), { v: i.quantity }, { v: i.unitRate, s: 2 },
      { f: `ROUND(C${n + 2}*D${n + 2},2)`, v: Math.round(i.quantity * i.unitRate * 100) / 100, s: 2 }]),
  ] };

  const packages: Sheet = { name: "Packages", widths: [40, 20, 20], rows: [
    ["Package", "Individual value", "Package price"].map(h => text(h, 1)),
    ...q.packages.map((x: any): Cell[] => [text(x.name), { v: x.individualValue, s: 2 }, { v: x.finalPrice, s: 2 }]),
  ] };

  const terms: Sheet = { name: "Terms & Conditions", widths: [100], rows: [
    [text("Payment terms", 1)], [text(q.paymentTerms, 4)], [{}], [text("Terms & conditions", 1)], [text(q.terms, 4)], [{}], [text("Notes", 1)], [text(q.notes, 4)],
  ], freeze: false };

  const sheets = [summary, deliverables, packages, terms];
  const brand = brandColor(p.brandColor);
  // Print areas, one per sheet.
  const printAreas = sheets.map((s, i) => {
    const last = Math.max(1, s.rows.length), cols = colName(Math.max(0, ...s.rows.map(r => r.length - 1)));
    // The sheet name sits inside XML text, so & < > must be escaped here too ("Terms & Conditions").
    return `<definedName name="_xlnm.Print_Area" localSheetId="${i}">${esc(`'${s.name.replace(/'/g, "''")}'`)}!$A$1:$${cols}$${last}</definedName>`;
  }).join("");

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${printAreas}</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "xl/styles.xml": strToU8(stylesXml(brand)),
  };
  sheets.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s)); });
  return zipSync(files, { level: 0 });
}
