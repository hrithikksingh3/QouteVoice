# Excel generation

## 1. What it is
`apps/worker/src/documents/xlsx.ts` builds a real `.xlsx` file by hand. An `.xlsx` is just a **ZIP of XML files**; we write the XML ourselves and zip it with `fflate` (stored, no compression → almost no CPU, ~5 ms). Excel libraries like ExcelJS are 1 MB+ and slow — too heavy for the free Worker.

## 2. Workbook structure (4 sheets)
| Sheet | Contents |
|---|---|
| **Quotation Summary** | business, quotation number, client, campaign, currency, dates, **Subtotal / Discount / Adjustment / Tax rate / Tax / Total** (formulas) and a "Server verified total" cell |
| **Deliverables** | Platform, Deliverable, Quantity, Rate, **Amount = ROUND(C×D,2)** (formula per row) |
| **Packages** | Package, Individual value, Package price |
| **Terms & Conditions** | Payment terms, Terms, Notes (wrapped text) |

## 3. Formulas
```
Subtotal : =SUM(Deliverables!E2:E{n+1}) + SUM(Packages!C2:C{m+1})
Tax      : =ROUND((B10-B11+B12)*B13/100, 2)
Total    : =ROUND(B10-B11+B12+B14, 2)
```
Each formula also stores a **cached value** so viewers that don't recalculate (previewers, phones) still show numbers. `fullCalcOnLoad` tells Excel to recalc on open. The "Server verified total" is the authoritative number from `money.ts`, so a user editing the sheet can see any difference.

## 4. Formatting
Header row in the **brand colour** with white bold text · frozen first row · column widths · `#,##0.00` money format · thin borders · wrapped text on the terms sheet · **A4 fit-to-width** page setup with **print areas** per sheet.

## 5. Safety — formula injection
If a user types a client name like `=HYPERLINK("http://evil")`, opening the file in Excel/CSV tools could execute it. Defences:
1. Text is written as **inline strings** (`t="inlineStr"`), which Excel never evaluates as formulas.
2. Values starting with `=`, `+`, `-`, `@` additionally get a leading `'` (matters if someone exports to CSV).
3. All text is XML-escaped; control characters removed.
Tested with a hostile campaign name containing `=cmd|…` and `<script>`.

## 6. Limits
No logo image, no sheet protection (users may edit — the verified-total cell exists for that reason), no charts.

## 7. Tests
`test/api.test.ts` ("generates an Excel workbook…") unzips the file and asserts sheet names, print areas, formula text, escaping, frozen pane, page setup; `test/money.test.ts` covers `safeText`.

## 8. Interview angle
"What is an xlsx?" (zip of XML) · "Why formulas not values?" (so the sheet stays live and auditable) · "How do you prevent formula injection?" (inline strings + apostrophe + escaping).

## 9. Update 2026-12-01 — the "recover content" bug
Excel showed *"We found a problem with some content"* because `workbook.xml` held a defined name for the print area built from the sheet name `Terms & Notes`; the raw `&` made the XML invalid. Fix: wrap the whole reference in `esc()` (and double any `'` in the sheet name), plus `cellStyles` and `dxfs` added to `styles.xml`. Lesson: **every string placed in XML must be escaped, including names and attributes**, not just cell text. `test/xlsx.test.ts` (devDependency `fast-xml-parser`) runs `XMLValidator.validate` on every part, so invalid XML fails CI. `dev/make-xlsx.ts` writes a sample file for opening by hand.
