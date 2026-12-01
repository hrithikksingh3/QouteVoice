-- User management / signup control
ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "DisabledAt" timestamptz;
ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "LastLoginAt" timestamptz;
CREATE INDEX IF NOT EXISTS "IX_Users_CreatedAt" ON "Users" ("CreatedAt");

-- Settings the owner can change at runtime (signup mode, user cap) without redeploying
CREATE TABLE IF NOT EXISTS "AppSettings" (
  "Key" text PRIMARY KEY, "Value" text NOT NULL, "UpdatedAt" timestamptz NOT NULL DEFAULT now());

-- One-time / limited-use invitation codes (only a SHA-256 hash of the code is stored)
CREATE TABLE IF NOT EXISTS "Invites" (
  "Id" uuid PRIMARY KEY, "CodeHash" text NOT NULL, "Label" text, "MaxUses" integer NOT NULL DEFAULT 1, "Uses" integer NOT NULL DEFAULT 0,
  "ExpiresAt" timestamptz, "CreatedAt" timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS "IX_Invites_CodeHash" ON "Invites" ("CodeHash");

-- Quotation reference / PO number (printed on the PDF)
ALTER TABLE "Quotations" ADD COLUMN IF NOT EXISTS "Reference" text;

-- PDF design options
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfTemplate" text NOT NULL DEFAULT 'classic';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfTitle" text;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfPaper" text NOT NULL DEFAULT 'A4';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfDensity" text NOT NULL DEFAULT 'comfortable';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfDateFormat" text NOT NULL DEFAULT 'dmy';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfCurrencyStyle" text NOT NULL DEFAULT 'code';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfShowLineNumbers" boolean NOT NULL DEFAULT true;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfShowPlatformTags" boolean NOT NULL DEFAULT true;
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfLogoPosition" text NOT NULL DEFAULT 'right';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfLogoSize" text NOT NULL DEFAULT 'medium';
ALTER TABLE "Profiles" ADD COLUMN IF NOT EXISTS "PdfWatermarkStatus" boolean NOT NULL DEFAULT true;
