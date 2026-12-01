-- Business settings: quotation defaults, document options, e-mail templates, numbering.
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "ContactEmail" text;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "DefaultTaxRate" numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "DefaultValidityDays" integer NOT NULL DEFAULT 30;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "DefaultNotes" text;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PaymentInstructions" text;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfFooterNote" text;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "ShowAmountInWords" boolean NOT NULL DEFAULT true;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "ShowSignatureLine" boolean NOT NULL DEFAULT true;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "EmailSubjectTemplate" text;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "EmailMessageTemplate" text;
-- 'random' keeps the old collision-free style; 'sequential' gives PREFIX-YEAR-0001, 0002, ...
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "NumberStyle" text NOT NULL DEFAULT 'random';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "NextQuotationNumber" integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS "IX_Quotations_UserId_ExpiryDate" ON "Quotations" ("UserId", "ExpiryDate");
CREATE INDEX IF NOT EXISTS "IX_RefreshSessions_UserId" ON "RefreshSessions" ("UserId");
