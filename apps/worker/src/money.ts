import { HttpError } from "./errors";

/**
 * Decimal-safe money. Every amount is held as an integer count of minor units (BigInt) so
 * no floating point arithmetic touches a financial value. Rounding: half away from zero,
 * to 2 decimal places, applied to each input line and to the computed tax.
 */
export function toCents(value: number | string): bigint {
  let text = typeof value === "number" ? (Number.isFinite(value) ? String(value) : "") : value.trim();
  if (/e/i.test(text)) text = Number(text).toFixed(12);
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text);
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) throw new HttpError(400, "VALIDATION_ERROR", "Invalid amount.");
  const frac = (m[3] ?? "").padEnd(3, "0");
  let cents = BigInt((m[2] || "0") + frac.slice(0, 2));
  if (frac.charCodeAt(2) >= 53) cents += 1n; // third decimal digit >= 5 rounds away from zero
  return m[1] === "-" ? -cents : cents;
}

export const fromCents = (cents: bigint): number => Number(cents) / 100;
export const round2 = (value: number | string): number => fromCents(toCents(value));

export interface PricingItem { quantity: number; unitRate: number | string }
export interface PricingPackage { finalPrice: number | string; individualValue?: number | string }
export interface Totals {
  itemsSubtotal: number; packagesSubtotal: number; subtotal: number;
  discount: number; adjustment: number; tax: number; total: number;
}

const bad = (message: string) => new HttpError(400, "VALIDATION_ERROR", message);

/** The single pricing engine: subtotal - discount + adjustment, then tax on that, = total. */
export function calculate(items: PricingItem[], packages: PricingPackage[], discount: number | string, taxRate: number | string, adjustment: number | string): Totals {
  const discountC = toCents(discount), rateC = toCents(taxRate), adjC = toCents(adjustment);
  if (discountC < 0n || discountC > 100_000_000_000n || rateC < 0n || rateC > 10_000n ||
      adjC < -1_000_000_000n || adjC > 1_000_000_000n) throw bad("Invalid pricing adjustment.");
  if (items.length + packages.length < 1 || items.length + packages.length > 200) throw bad("A quotation must contain 1 to 200 lines.");

  let itemsC = 0n, packagesC = 0n;
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10_000) throw bad("Quantity must be between 1 and 10,000.");
    const rate = toCents(item.unitRate);
    if (rate < 0n || rate > 1_000_000_000n) throw bad("Invalid line price.");
    itemsC += BigInt(item.quantity) * rate;
  }
  for (const pack of packages) {
    const price = toCents(pack.finalPrice);
    if (price < 0n || price > 100_000_000_000n) throw bad("Invalid line price.");
    if (pack.individualValue !== undefined) {
      const value = toCents(pack.individualValue);
      if (value < 0n || value > 100_000_000_000n) throw bad("Invalid line price.");
    }
    packagesC += price;
  }
  return totalsFromSubtotals(itemsC, packagesC, discountC, rateC, adjC);
}

/** Final step of the pricing engine, shared by the quotation endpoints and the dashboard. */
export function totalsFromSubtotals(itemsC: bigint, packagesC: bigint, discountC: bigint, rateC: bigint, adjC: bigint): Totals {
  const subtotal = itemsC + packagesC;
  if (discountC > subtotal) throw bad("Discount cannot exceed subtotal.");
  const taxable = subtotal - discountC + adjC;
  if (taxable < 0n) throw bad("Adjustments cannot make the total negative.");
  const tax = (taxable * rateC + 5_000n) / 10_000n;
  return {
    itemsSubtotal: fromCents(itemsC), packagesSubtotal: fromCents(packagesC), subtotal: fromCents(subtotal),
    discount: fromCents(discountC), adjustment: fromCents(adjC), tax: fromCents(tax), total: fromCents(taxable + tax),
  };
}

export const formatMoney = (value: number, currency: string): string =>
  `${currency} ${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
