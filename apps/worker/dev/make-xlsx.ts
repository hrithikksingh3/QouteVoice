// Dev helper: writes a sample workbook so it can be opened in Excel / validated by other tools.
//   npx tsx dev/make-xlsx.ts <output-path>
import { writeFileSync } from "node:fs";
import { buildXlsx } from "../src/documents/xlsx";
import { calculate } from "../src/money";

const quote = {
  number: "CV-H-2026-1B66D7E7A3", campaignName: "Summer & Winter <Sale> \"2026\"", issueDate: "2026-06-01", expiryDate: "2026-07-01", currency: "INR", taxRate: 18,
  paymentTerms: "50% advance & balance on delivery", terms: "Standard terms apply.\nSecond line.", notes: "=SUM(1+1) should stay text", client: { name: "Priya", company: "Acme & Co" },
  items: [{ platform: "Instagram", name: "Collab/Promotional Reel", quantity: 1, unitRate: 4000, description: "30s" }, { platform: "YouTube", name: "+Short", quantity: 3, unitRate: 1500.5 }],
  packages: [{ name: "starter", individualValue: 5000, finalPrice: 4000, description: "testing" }],
};
const profile = { name: "Asha", businessName: "coders & voice", brandColor: "#4F46E5" };
const totals = calculate(quote.items, quote.packages, 2, 18, 0);
writeFileSync(process.argv[2] ?? "sample.xlsx", buildXlsx({ quote, profile, totals }));
console.log("written");
