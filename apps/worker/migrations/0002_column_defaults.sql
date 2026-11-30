-- Databases created by the old .NET (EF Core) migrations have NOT NULL columns without defaults.
-- 0001 uses CREATE TABLE IF NOT EXISTS, so it did not add them. This makes both kinds of database identical.
ALTER TABLE "Users" ALTER COLUMN "EmailVerified" SET DEFAULT false;
ALTER TABLE "Users" ALTER COLUMN "FailedLoginCount" SET DEFAULT 0;
ALTER TABLE "Users" ALTER COLUMN "CreatedAt" SET DEFAULT now();

ALTER TABLE "Profiles" ALTER COLUMN "Currency" SET DEFAULT 'INR';
ALTER TABLE "Profiles" ALTER COLUMN "Timezone" SET DEFAULT 'Asia/Kolkata';
ALTER TABLE "Profiles" ALTER COLUMN "QuotationPrefix" SET DEFAULT 'QV-Q';
ALTER TABLE "Profiles" ALTER COLUMN "BrandColor" SET DEFAULT '#4F46E5';
ALTER TABLE "Profiles" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "Profiles" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "Clients" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "Clients" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "Deliverables" ALTER COLUMN "Active" SET DEFAULT true;
ALTER TABLE "Deliverables" ALTER COLUMN "DisplayOrder" SET DEFAULT 0;
ALTER TABLE "Deliverables" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "Deliverables" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "Packages" ALTER COLUMN "DiscountAmount" SET DEFAULT 0;
ALTER TABLE "Packages" ALTER COLUMN "Active" SET DEFAULT true;
ALTER TABLE "Packages" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "Packages" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "SocialPlatforms" ALTER COLUMN "Active" SET DEFAULT true;
ALTER TABLE "SocialPlatforms" ALTER COLUMN "DisplayOrder" SET DEFAULT 0;
ALTER TABLE "SocialPlatforms" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "SocialPlatforms" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "SocialProfiles" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "SocialProfiles" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "Quotations" ALTER COLUMN "Status" SET DEFAULT 0;
ALTER TABLE "Quotations" ALTER COLUMN "DiscountAmount" SET DEFAULT 0;
ALTER TABLE "Quotations" ALTER COLUMN "TaxRate" SET DEFAULT 0;
ALTER TABLE "Quotations" ALTER COLUMN "AdjustmentAmount" SET DEFAULT 0;
ALTER TABLE "Quotations" ALTER COLUMN "CreatedAt" SET DEFAULT now();
ALTER TABLE "Quotations" ALTER COLUMN "UpdatedAt" SET DEFAULT now();

ALTER TABLE "AuditEvents" ALTER COLUMN "CreatedAt" SET DEFAULT now();

ALTER TABLE "EmailDeliveries" ALTER COLUMN "Status" SET DEFAULT 'pending';
ALTER TABLE "EmailDeliveries" ALTER COLUMN "CreatedAt" SET DEFAULT now();
