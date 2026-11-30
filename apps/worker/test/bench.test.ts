import { describe, it, expect } from "vitest";
import { buildPdf } from "../src/documents/pdf";
import { buildXlsx } from "../src/documents/xlsx";
import { hashPassword, verifyPassword } from "../src/security";
import { calculate } from "../src/money";

// Workers free plan allows ~10 ms of CPU per request. These guard against regressions
// that would make typical requests blow that budget (thresholds leave headroom for CI noise).
const quote = {
  number: "QV-Q-2026-ABCDEF1234", campaignName: "Summer Campaign", issueDate: "2026-06-01", expiryDate: "2026-07-01", currency: "INR", taxRate: 18,
  paymentTerms: "50% advance", terms: "Standard terms apply. ".repeat(20), notes: null, client: { name: "Priya", company: "Acme", email: "p@acme.test", address: "Mumbai" },
  items: Array.from({ length: 8 }, (_, i) => ({ platform: "Instagram", name: `Reel ${i}`, quantity: 2, unitRate: 15000, description: "30s vertical video" })), packages: [],
};
const profile = { name: "Asha", businessName: "Asha Studio", brandColor: "#4F46E5", address: "Pune", website: "https://asha.example" };

describe("CPU budget (informational timings)", () => {
  it("renders a typical PDF quickly once warm", async () => {
    const totals = calculate(quote.items, [], 0, 18, 0);
    await buildPdf({ quote, profile, totals }); // warm-up (JIT)
    const runs = 5; const start = performance.now();
    for (let i = 0; i < runs; i++) await buildPdf({ quote, profile, totals });
    const pdf = (performance.now() - start) / runs;
    const x0 = performance.now(); for (let i = 0; i < runs; i++) buildXlsx({ quote, profile, totals }); const xlsx = (performance.now() - x0) / runs;
    const key = "pGEN8wppeXsuQ48leAOU9LTTu4jdqpnVN5QTRHwDVGU"; const h0 = performance.now(); for (let i = 0; i < 20; i++) { const hash = await hashPassword(key); await verifyPassword(key, hash); } const pbkdf2 = (performance.now() - h0) / 20;
    console.log(`TIMINGS ms  pdf=${pdf.toFixed(1)}  xlsx=${xlsx.toFixed(1)}  passwordHash+verify=${pbkdf2.toFixed(1)}`);
    expect(pdf).toBeLessThan(250); expect(xlsx).toBeLessThan(100);
  });
});
