# Quotation engine — how prices are calculated

**One implementation, one file: `apps/worker/src/money.ts`.** The browser never computes authoritative totals: it asks `POST /quotations/calculate` for the live preview. PDF, Excel, dashboard and list all call the same code, so a number can never differ between screens.

## 1. The formula
```
itemsSubtotal  = Σ (quantity × unitRate)            for every item line
packagesTotal  = Σ package finalPrice               for every package line
subtotal       = itemsSubtotal + packagesTotal
taxable        = subtotal − discount + adjustment
tax            = round( taxable × taxRate ÷ 100 )
total          = taxable + tax
```
**Worked example** (the one from the product brief):

| Line | Calculation | Amount |
|---|---|---|
| Instagram Reel | 2 × 15,000 | 30,000 |
| Instagram Story | 3 × 4,000 | 12,000 |
| YouTube Short | 1 × 8,000 | 8,000 |
| **Subtotal** | | **50,000** |
| Discount | | − 5,000 |
| Taxable | 50,000 − 5,000 | 45,000 |
| Tax 18 % | 45,000 × 0.18 | 8,100 |
| **Total** | | **53,100** |

## 2. Why money is tricky (and how we handle it)
- Computers store decimals like 0.1 inexactly (`0.1 + 0.2 = 0.30000000000000004`). With money that is a bug.
- So every amount is turned into an **integer number of cents** (`15000.50` → `1500050`) and all arithmetic uses **BigInt** (no overflow even for ₹10⁹ × 10⁴ units).
- **Rounding rule:** *half away from zero* at 2 decimals (`1.005 → 1.01`), applied to each input and to the tax.
- Strings like `"1.005"` are parsed by hand (not `parseFloat`), so even `1.005` rounds correctly.
- The database stores `numeric(18,2)` (exact), never `float`.

## 3. Validation (the rules)
| Rule | Limit |
|---|---|
| lines per quotation | 1 – 200 |
| quantity | integer 1 – 10,000 |
| unit rate | 0 – 10,000,000 |
| package price | 0 – 1,000,000,000 |
| discount | 0 up to the subtotal |
| tax rate | 0 – 100 % |
| adjustment | ± 10,000,000 |
| total | can never be negative |
Violations → `400 VALIDATION_ERROR`.

## 4. Packages
A package stores `individualValue` (sum of its parts) and `finalPrice` (discounted). The original item rates are **never changed**. When added to a quotation, the package becomes a `QuotationPackage` line (name + individualValue + finalPrice).

## 5. Snapshots
When you save a quotation, each line's `name`, `description`, `quantity` and `unitRate` are **copied** into `QuotationItem`. Editing your catalog tomorrow does not touch yesterday's quotation. (This is what accountants and clients expect.)

## 6. Numbering
Style is a profile setting:
- **sequential** → `PREFIX-YYYY-0001, 0002…` using an **atomic** counter (`UPDATE … SET NextQuotationNumber = NextQuotationNumber + 1 … RETURNING`) — two simultaneous requests can never get the same number (a test fires five at once).
- **random** → `PREFIX-YYYY-7F3A9C21B4` — unique, and doesn't reveal your volume.
`(UserId, Number)` is unique in the database as a final safety net.

## 7. Status rules
`Draft → Generated (first download) → Sent (email) → Accepted | Rejected | Expired | Cancelled`. Only drafts are editable. "Expired" can only be set after the expiry date. See the state diagram in [api architecture](api%20architecture.md).

## 8. Where it is used
`routes/quotations.ts` (create/update/calculate/list), `routes/dashboard.ts` (via `totalsFromSubtotals`), `documents/pdf.ts` and `xlsx.ts` (receive the computed totals). Tests: `test/money.test.ts` (18 cases: rounding, limits, 200×10,000×10⁷ exactness).

## 9. Interview angle
"Why not compute in the browser?" → can't trust the client; also guarantees identical PDF/API/UI. "Why BigInt?" → exactness. "Why half-away-from-zero?" → matches how invoices are normally rounded and how Postgres `numeric` rounds. "How did you test it?" → table-driven unit tests plus an end-to-end test of the worked example.
