-- QuoteVoice schema (PostgreSQL / Neon). Idempotent: safe on a new database and on
-- the database previously created by the .NET EF Core migrations (same table names).
CREATE TABLE IF NOT EXISTS "Users" (
  "Id" uuid PRIMARY KEY, "Email" text NOT NULL, "PasswordHash" text NOT NULL, "DisplayName" text NOT NULL,
  "EmailVerified" boolean NOT NULL DEFAULT false, "FailedLoginCount" integer NOT NULL DEFAULT 0,
  "LockedUntil" timestamptz, "CreatedAt" timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS "IX_Users_Email" ON "Users" ("Email");

CREATE TABLE IF NOT EXISTS "RefreshSessions" (
  "Id" uuid PRIMARY KEY, "UserId" uuid NOT NULL, "TokenHash" text NOT NULL,
  "ExpiresAt" timestamptz NOT NULL, "RevokedAt" timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS "IX_RefreshSessions_TokenHash" ON "RefreshSessions" ("TokenHash");

CREATE TABLE IF NOT EXISTS "Profiles" (
  "Id" uuid PRIMARY KEY, "Name" text NOT NULL, "BusinessName" text, "Phone" text, "Website" text, "Address" text,
  "TaxIdentifier" text, "Currency" text NOT NULL DEFAULT 'INR', "Timezone" text NOT NULL DEFAULT 'Asia/Kolkata',
  "QuotationPrefix" text NOT NULL DEFAULT 'QV-Q', "DefaultTerms" text, "DefaultPaymentTerms" text,
  "BrandColor" text NOT NULL DEFAULT '#4F46E5', "LogoUrl" text, "UserId" uuid NOT NULL,
  "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS "IX_Profiles_UserId" ON "Profiles" ("UserId");

CREATE TABLE IF NOT EXISTS "Clients" (
  "Id" uuid PRIMARY KEY, "Name" text NOT NULL, "Company" text, "Email" text, "Phone" text, "Address" text,
  "TaxInformation" text, "Notes" text, "LogoUrl" text, "UserId" uuid NOT NULL,
  "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE INDEX IF NOT EXISTS "IX_Clients_UserId_Name" ON "Clients" ("UserId", "Name");

CREATE TABLE IF NOT EXISTS "Deliverables" (
  "Id" uuid PRIMARY KEY, "Platform" text NOT NULL, "Name" text NOT NULL, "Description" text,
  "DefaultRate" numeric(18,2) NOT NULL, "Currency" text NOT NULL, "Active" boolean NOT NULL DEFAULT true,
  "DisplayOrder" integer NOT NULL DEFAULT 0, "DurationMinutes" integer, "RevisionCount" integer, "Notes" text,
  "UserId" uuid NOT NULL, "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE INDEX IF NOT EXISTS "IX_Deliverables_UserId_Platform_Active" ON "Deliverables" ("UserId", "Platform", "Active");

CREATE TABLE IF NOT EXISTS "Packages" (
  "Id" uuid PRIMARY KEY, "Name" text NOT NULL, "Description" text, "CustomPrice" numeric(18,2),
  "DiscountAmount" numeric(18,2) NOT NULL DEFAULT 0, "Active" boolean NOT NULL DEFAULT true, "UserId" uuid NOT NULL,
  "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE TABLE IF NOT EXISTS "PackageItem" (
  "Id" uuid PRIMARY KEY, "ServicePackageId" uuid NOT NULL REFERENCES "Packages" ("Id") ON DELETE CASCADE,
  "DeliverableId" uuid NOT NULL REFERENCES "Deliverables" ("Id") ON DELETE CASCADE,
  "Quantity" integer NOT NULL, "UnitRate" numeric(18,2) NOT NULL);
CREATE INDEX IF NOT EXISTS "IX_PackageItem_ServicePackageId" ON "PackageItem" ("ServicePackageId");
CREATE INDEX IF NOT EXISTS "IX_PackageItem_DeliverableId" ON "PackageItem" ("DeliverableId");

CREATE TABLE IF NOT EXISTS "SocialPlatforms" (
  "Id" uuid PRIMARY KEY, "Name" text NOT NULL, "Active" boolean NOT NULL DEFAULT true, "DisplayOrder" integer NOT NULL DEFAULT 0,
  "UserId" uuid NOT NULL, "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE TABLE IF NOT EXISTS "SocialProfiles" (
  "Id" uuid PRIMARY KEY, "Platform" text NOT NULL, "Handle" text NOT NULL, "Url" text, "UserId" uuid NOT NULL,
  "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE INDEX IF NOT EXISTS "IX_SocialProfiles_UserId_Platform" ON "SocialProfiles" ("UserId", "Platform");

CREATE TABLE IF NOT EXISTS "Quotations" (
  "Id" uuid PRIMARY KEY, "Number" text NOT NULL, "ClientId" uuid NOT NULL REFERENCES "Clients" ("Id") ON DELETE CASCADE,
  "CampaignName" text NOT NULL, "IssueDate" date NOT NULL, "ExpiryDate" date NOT NULL, "Currency" text NOT NULL,
  "Status" integer NOT NULL DEFAULT 0, "DiscountAmount" numeric(18,2) NOT NULL DEFAULT 0, "TaxRate" numeric(5,2) NOT NULL DEFAULT 0,
  "AdjustmentAmount" numeric(18,2) NOT NULL DEFAULT 0, "PaymentTerms" text, "Terms" text, "Notes" text, "UserId" uuid NOT NULL,
  "CreatedAt" timestamptz NOT NULL DEFAULT now(), "UpdatedAt" timestamptz NOT NULL DEFAULT now(), "DeletedAt" timestamptz);
CREATE INDEX IF NOT EXISTS "IX_Quotations_ClientId" ON "Quotations" ("ClientId");
CREATE UNIQUE INDEX IF NOT EXISTS "IX_Quotations_UserId_Number" ON "Quotations" ("UserId", "Number");
CREATE INDEX IF NOT EXISTS "IX_Quotations_UserId_Status_CreatedAt" ON "Quotations" ("UserId", "Status", "CreatedAt");

CREATE TABLE IF NOT EXISTS "QuotationItem" (
  "Id" uuid PRIMARY KEY, "QuotationId" uuid NOT NULL REFERENCES "Quotations" ("Id") ON DELETE CASCADE,
  "Platform" text NOT NULL, "Name" text NOT NULL, "Description" text, "Quantity" integer NOT NULL, "UnitRate" numeric(18,2) NOT NULL);
CREATE INDEX IF NOT EXISTS "IX_QuotationItem_QuotationId" ON "QuotationItem" ("QuotationId");
CREATE TABLE IF NOT EXISTS "QuotationPackage" (
  "Id" uuid PRIMARY KEY, "QuotationId" uuid NOT NULL REFERENCES "Quotations" ("Id") ON DELETE CASCADE,
  "Name" text NOT NULL, "Description" text, "IndividualValue" numeric(18,2) NOT NULL, "FinalPrice" numeric(18,2) NOT NULL);
CREATE INDEX IF NOT EXISTS "IX_QuotationPackage_QuotationId" ON "QuotationPackage" ("QuotationId");

CREATE TABLE IF NOT EXISTS "AuditEvents" (
  "Id" uuid PRIMARY KEY, "UserId" uuid, "Type" text NOT NULL, "EntityType" text, "EntityId" uuid, "Metadata" text,
  "CreatedAt" timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS "IX_AuditEvents_UserId_EntityId" ON "AuditEvents" ("UserId", "EntityId");

CREATE TABLE IF NOT EXISTS "EmailDeliveries" (
  "Id" uuid PRIMARY KEY, "QuotationId" uuid NOT NULL, "IdempotencyKey" text NOT NULL, "Recipient" text NOT NULL,
  "Status" text NOT NULL DEFAULT 'pending', "ProviderMessageId" text, "FailureReason" text, "CreatedAt" timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS "IX_EmailDeliveries_IdempotencyKey" ON "EmailDeliveries" ("IdempotencyKey");

-- Fixed-window rate limiting. The Workers free plan shares no memory between isolates.
CREATE TABLE IF NOT EXISTS "RateLimits" (
  "Key" text NOT NULL, "Window" bigint NOT NULL, "Count" integer NOT NULL DEFAULT 1, PRIMARY KEY ("Key", "Window"));

-- Preserve the order in which lines were entered.
ALTER TABLE "QuotationItem" ADD COLUMN IF NOT EXISTS "Position" integer NOT NULL DEFAULT 0;
ALTER TABLE "QuotationPackage" ADD COLUMN IF NOT EXISTS "Position" integer NOT NULL DEFAULT 0;
ALTER TABLE "PackageItem" ADD COLUMN IF NOT EXISTS "Position" integer NOT NULL DEFAULT 0;
