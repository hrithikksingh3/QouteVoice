# Quotation engine

One implementation: `apps/worker/src/money.ts`. The browser never computes authoritative totals (it calls `POST /quotations/calculate`); PDF, Excel, dashboard and API all use the same function.

```
subtotal   = Σ (quantity × unitRate) + Σ package final prices
taxable    = subtotal − discount + adjustment
tax        = round(taxable × taxRate / 100)
total      = taxable + tax
```
- Money is held as integer minor units (BigInt); no floating point touches a financial value.
- Rounding: half away from zero to 2 decimals, applied to every input amount and to the tax.
- Limits: 1–200 lines; quantity 1–10,000 (integer); unit rate 0–10,000,000; package price 0–1,000,000,000; discount 0 up to the subtotal; tax rate 0–100%; adjustment ±10,000,000; total can never be negative.
- Worked example: 2×15,000 + 3×4,000 + 1×8,000 = 50,000; discount 5,000; tax 18% of 45,000 = 8,100; total 53,100.
- Packages store `individualValue` and `finalPrice`; original item prices are never altered. Currency is per quotation.
- Status: Draft → Generated (on first download) → Sent (after email) → Accepted / Rejected / Expired / Cancelled; only drafts are editable; only Draft/Cancelled can be deleted (soft).
