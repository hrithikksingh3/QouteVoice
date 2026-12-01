# PDF generation

## 1. Why hand-written?
Cloudflare's free plan allows ~**10 ms CPU per request**. A general PDF library (`pdf-lib`) needed **25–60 ms** for one page — it would fail. So we wrote a tiny PDF generator: it takes **~5 ms**, adds ~200 lines of code and no dependencies.

| | pdf-lib | our writer |
|---|---|---|
| time (typical quote) | ~60 ms | ~5 ms |
| bundle impact | +400 KB | ~0 |
| fonts | embeds | uses PDF's built-in Helvetica (nothing to embed) |
| unicode | yes | **Latin-1 only** (trade-off) |

## 2. Two layers
```mermaid
flowchart LR
  Q["quotation + client + profile + totals"] --> L["pdf.ts<br/>LAYOUT: where does each thing go?"]
  L --> W["pdfwriter.ts<br/>WRITER: how do we encode it as PDF bytes?"]
  M["fontMetrics.ts<br/>character widths"] --> L
  W --> B["bytes → HTTP response / e-mail attachment"]
```
- **`pdfwriter.ts`** knows PDF syntax: objects, page content streams (`BT … Tj ET`, `re f`, `m l S`), image XObjects, the cross-reference table. It can draw text, rectangles, lines, images.
- **`pdf.ts`** knows *design*: it measures text with Helvetica widths, wraps lines, decides page breaks, draws the header, cards, table, totals and terms.

## 3. Layout of a quotation
**Page 1 (and onward as the table grows)**
1. Header: "Quotation" in the brand colour, number/date/valid-until on the left; **logo** (or business name) on the right.
2. Campaign band.
3. Two equal-height cards: **Quotation by** (you) / **Quotation to** (client) with optional logos.
4. **Scope of work** table: `#`, item/description (+ platform tag), qty, rate, amount — zebra rows, header repeats on every new page.
5. Summary (right-aligned): sub-total, discount, adjustment, tax, **total**, optional *amount in words*, thank-you line, optional signature line.

**Then a fresh page for the "paperwork"** — *always* on its own page so it never splits awkwardly from the financials:
Terms and Conditions · Payment terms · Payment details · Additional notes · contact line.
(If none of these exist, no extra page is added.)

**Every page:** footer with `Business | Quotation number`, optional footer message, and `Page X of Y`.

## 4. Settings that change the PDF
Brand colour · logo · contact email (website/phone fallback) · payment details · footer message · show amount in words · show signature line (Settings → *PDF & documents*).

## 5. Safety for untrusted text
Everything typed by users is **untrusted**. `clean()`:
- normalises smart quotes/dashes/ellipsis, `₹`→`Rs`,
- strips control characters,
- replaces any character outside Latin-1 with `?` (core fonts can't draw it),
- caps length;
and the writer **escapes** `( ) \` and non-ASCII bytes. Very long words are broken so they can't overflow the page. Nothing is interpreted as HTML or script.

## 6. Images
- **JPEG** (gray/RGB) — embedded as-is (the PDF `DCTDecode` filter).
- **PNG** without transparency (gray/RGB/palette, non-interlaced) — the compressed pixel stream is reused (`Predictor 15`).
- **Transparent PNG / WebP** — skipped in the PDF (decoding costs CPU). The *browser* converts uploads to opaque JPEG (`lib/image.ts`), so in practice logos show up.

## 7. Known limits
- Latin-1 only (no Hindi, emoji, Chinese). Names with such characters print `?` in the PDF (Excel is fine).
- No platform icons.
- Page count depends on content; tested with a 6-page document.

## 8. File name & delivery
`quotation-<number-with-safe-chars>.pdf`, `Content-Type: application/pdf`, `Cache-Control: no-store`. Used for **Download** and as the e-mail attachment.

## 9. Tests
`test/pdfwriter.test.ts`: metrics, escaping, image parsing, embedding, **terms-on-own-page**, no empty page, options honoured; `test/api.test.ts`: multi-page hostile-content PDF validated with an *independent* parser (pdf-lib) and rendered visually during development.

## 10. Interview angle
Great story: *measure → find a constraint (10 ms) → build the simplest thing that meets it → test it with an independent parser.* Also be able to explain "what is inside a PDF file" (objects + cross-reference table + content stream).

## 11. Design system (added 2026-12-01)
`documents/pdf.ts` reads options (`pdfOptions(profile)`): **template** `classic | modern | minimal`, `pdfTitle` (up to 24 chars), `pdfPaper` A4/Letter, `pdfDensity` comfortable/compact, `pdfDateFormat` dmy/mdy/iso, `pdfCurrencyStyle` code/symbol (`formatMoney`), line numbers, platform tags, logo position/size, status watermark (Cancelled/Expired, drawn with `textRotated` in `pdfwriter.ts`), amount in words, signature line, footer, brand colour, plus a **Reference/PO** row in the header. They are profile columns (migration `0004`) validated by Zod enums.

**Preview**: `POST /quotations/preview/pdf` with optional `overrides` (a partial of the same options, validated by `previewSchema`) renders a sample quotation with saved settings plus unsaved overrides and returns `application/pdf`, `no-store`. The settings tab opens it in a new tab as a blob URL (the CSP `frame-src` forbids iframes, so it is not embedded). `pdfwriter.test.ts` covers each option.
