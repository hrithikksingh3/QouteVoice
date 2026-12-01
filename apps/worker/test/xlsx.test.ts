import { describe, expect, it } from "vitest";
import { XMLValidator } from "fast-xml-parser";
import { strFromU8, unzipSync } from "fflate";
import { buildXlsx } from "../src/documents/xlsx";
import { calculate } from "../src/money";

const quote = {
  number: "CV-H-2026-1B66D7E7A3", campaignName: "Summer & Winter <Sale> \"2026\" 'x'", issueDate: "2026-06-01", expiryDate: "2026-07-01", currency: "INR", taxRate: 18,
  paymentTerms: "50% advance & balance <on> delivery", terms: "Line one\nLine two \u0007 control char", notes: "=SUM(1+1) must stay text",
  client: { name: "Priya & Co", company: "Acme <Brands>" },
  items: [{ platform: "Instagram", name: "Collab/Promotional Reel", quantity: 1, unitRate: 4000, description: "30s" }, { platform: "YouTube", name: "+Short", quantity: 3, unitRate: 1500.5 }],
  packages: [{ name: "starter & more", individualValue: 5000, finalPrice: 4000, description: "testing" }],
};
const profile = { name: "Asha", businessName: "coders & voice", brandColor: "#4F46E5" };

describe("xlsx file structure (what Excel validates when it opens a workbook)", () => {
  const files = unzipSync(buildXlsx({ quote, profile, totals: calculate(quote.items, quote.packages, 2, 18, 0) }));

  it("contains every part Excel requires", () => {
    expect(Object.keys(files).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml",
      "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml", "xl/worksheets/sheet4.xml"]);
  });

  it("every XML part is well-formed (regression: an unescaped & in a print-area name made Excel offer to 'recover' the file)", () => {
    for (const [name, bytes] of Object.entries(files)) expect(XMLValidator.validate(strFromU8(bytes)), name).toBe(true);
  });

  it("escapes sheet names containing & everywhere they appear", () => {
    const workbook = strFromU8(files["xl/workbook.xml"]);
    expect(workbook).toContain('<sheet name="Terms &amp; Conditions"');
    expect(workbook).toContain("'Terms &amp; Conditions'!$A$1:$A$8");
    expect(workbook).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
  });

  it("keeps hostile text as text and strips control characters", () => {
    const terms = strFromU8(files["xl/worksheets/sheet4.xml"]);
    expect(terms).toContain("'=SUM(1+1) must stay text");
    expect(terms).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    expect(terms).toContain("&lt;on&gt;");
  });

  it("references only styles, sheets and relationships that exist, with rows in ascending order", () => {
    const styles = strFromU8(files["xl/styles.xml"]);
    const cellXfs = Number(/<cellXfs count="(\d+)"/.exec(styles)![1]);
    for (let i = 1; i <= 4; i++) {
      const sheet = strFromU8(files[`xl/worksheets/sheet${i}.xml`]);
      for (const m of sheet.matchAll(/ s="(\d+)"/g)) expect(Number(m[1])).toBeLessThan(cellXfs);
      const rows = [...sheet.matchAll(/<row r="(\d+)"/g)].map(m => Number(m[1]));
      expect(rows).toEqual([...rows].sort((a, b) => a - b));
    }
    const rels = strFromU8(files["xl/_rels/workbook.xml.rels"]);
    for (let i = 1; i <= 4; i++) expect(rels).toContain(`worksheets/sheet${i}.xml`);
    expect(rels).toContain("styles.xml");
  });
});
