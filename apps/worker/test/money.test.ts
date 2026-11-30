import { describe, expect, it } from "vitest";
import { calculate, toCents } from "../src/money";
import { safeText } from "../src/documents/xlsx";
import { amountInWords, clean, formatMoney } from "../src/documents/pdf";

const line = (quantity: number, unitRate: number | string) => ({ quantity, unitRate });

describe("pricing engine", () => {
  it("matches the worked example from the product brief", () => {
    // 2 x 15,000 + 3 x 4,000 + 1 x 8,000 = 50,000; -5,000 discount; 18% tax on 45,000 = 8,100
    const t = calculate([line(2, 15000), line(3, 4000), line(1, 8000)], [], 5000, 18, 0);
    expect(t).toMatchObject({ subtotal: 50000, discount: 5000, tax: 8100, total: 53100 });
  });

  it("rounds half away from zero to two decimals without float drift", () => {
    expect(toCents("1.005")).toBe(101n);
    expect(toCents(1.005)).toBe(101n);
    expect(toCents(0.1 + 0.2)).toBe(30n);
    expect(toCents("-1.005")).toBe(-101n);
    expect(toCents(1e-7)).toBe(0n);
    expect(calculate([line(3, "0.10")], [], 0, 0, 0).total).toBe(0.3);
    // tax = 33.33 * 7.5% = 2.49975 -> 2.50
    expect(calculate([line(1, "33.33")], [], 0, "7.5", 0).tax).toBe(2.5);
  });

  it("adds packages at their final price and supports adjustments", () => {
    const t = calculate([line(1, 1000)], [{ finalPrice: 42000, individualValue: 50000 }], 0, 0, -500);
    expect(t.subtotal).toBe(43000);
    expect(t.total).toBe(42500);
  });

  it.each([
    ["negative discount", () => calculate([line(1, 10)], [], -1, 0, 0)],
    ["discount above subtotal", () => calculate([line(1, 10)], [], 11, 0, 0)],
    ["tax above 100", () => calculate([line(1, 10)], [], 0, 101, 0)],
    ["negative total", () => calculate([line(1, 10)], [], 0, 0, -11)],
    ["zero quantity", () => calculate([line(0, 10)], [], 0, 0, 0)],
    ["absurd quantity", () => calculate([line(10_001, 10)], [], 0, 0, 0)],
    ["fractional quantity", () => calculate([line(1.5, 10)], [], 0, 0, 0)],
    ["negative rate", () => calculate([line(1, -10)], [], 0, 0, 0)],
    ["no lines", () => calculate([], [], 0, 0, 0)],
    ["too many lines", () => calculate(Array.from({ length: 201 }, () => line(1, 1)), [], 0, 0, 0)],
    ["NaN amount", () => calculate([line(1, NaN)], [], 0, 0, 0)],
  ])("rejects %s", (_name, run) => { expect(run).toThrow(); });

  it("stays exact for the largest permitted values", () => {
    const t = calculate(Array.from({ length: 200 }, () => line(10_000, 10_000_000)), [], 0, 100, 0);
    expect(t.subtotal).toBe(200 * 10_000 * 10_000_000);
    expect(t.tax).toBe(t.subtotal);
  });
});

describe("document safety helpers", () => {
  it("neutralises spreadsheet formula injection", () => {
    for (const evil of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)"]) expect(safeText(evil)).toBe("'" + evil);
    expect(safeText("Normal text")).toBe("Normal text");
    expect(safeText(null)).toBe("");
  });

  it("makes arbitrary text encodable by the standard PDF fonts", () => {
    expect(clean("Café “quoted” – ₹1,000 हिन्दी \u0000")).not.toMatch(/[^ -ÿ\n]/);
    expect(clean("x".repeat(20000), 100).length).toBe(103);
  });

  it("formats money and words", () => {
    expect(formatMoney(1234567.5, "INR")).toBe("INR 1,234,567.50");
    expect(amountInWords(53100, "INR")).toBe("Fifty Three Thousand One Hundred INR only");
    expect(amountInWords(0.5, "USD")).toBe("Zero USD and 50/100 only");
  });
});
