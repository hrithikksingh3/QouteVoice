# PDF generation

`apps/worker/src/documents/pdf.ts` (layout) on `pdfwriter.ts` (PDF 1.4 writer). A4, 36 pt side margins, brand-colour header and table band, "Quotation by / to" cards, scope-of-work table that paginates with a repeated header, summary (subtotal, discount, adjustment, tax, total, amount in words), terms, payment terms, notes, footer with `Business | number` and `Page x of y`.

- Fonts: PDF core Helvetica / Helvetica-Bold (not embedded). Text is sanitised to Latin-1; other scripts print as `?`; `₹` prints as `Rs`. Money is shown as `INR 1,234.00`.
- Logos: JPEG (grayscale/RGB) and non-interlaced 8-bit gray/RGB/palette PNG are embedded as-is. Alpha PNG and WebP are skipped (no decoding on the free CPU budget). The web app re-encodes uploads to opaque JPEG.
- Long text wraps and flows across pages; very long words are broken; fields are length-clipped.
- Filename: `quotation-<number sanitised>.pdf`.
- Cost: about 5 ms for a typical quote. Output is validated in tests with an independent parser (pdf-lib).
