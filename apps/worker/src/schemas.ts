import { z } from "zod";
import { STATUS_NAMES } from "./db";
import { DERIVED_KEY } from "./security";

const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) =>
  z.string().trim().max(max).nullish().transform(v => (v ? v : null));
const num = (min: number, max: number) => z.coerce.number().min(min).max(max);
const phone = z.string().trim().max(40).regex(/^[0-9+()\-.\s]{3,40}$/).nullish().or(z.literal("")).transform(v => (v ? v : null));
const email = z.string().trim().max(254).pipe(z.email());
const optEmail = z.string().trim().max(254).nullish().transform(v => (v ? v : null)).pipe(z.email().nullable());
const url = z.string().trim().max(500).nullish().transform(v => (v ? v : null)).pipe(z.url({ protocol: /^https?$/ }).nullable());
const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v + "T00:00:00Z")), "Invalid date.");
const currency = z.string().trim().length(3).transform(v => v.toUpperCase()).pipe(z.string().regex(/^[A-Z]{3}$/));

// `password` is the browser-derived 256-bit key, not the user's password (see security.ts).
const derivedKey = z.string().regex(DERIVED_KEY);
const turnstileToken = z.string().max(2048).optional();
export const registerSchema = z.object({ email, password: derivedKey, displayName: text(120), turnstileToken, inviteCode: z.string().trim().max(64).optional() });
export const loginSchema = z.object({ email, password: derivedKey, turnstileToken });
export const recoverySchema = z.object({ email, turnstileToken });
export const resetSchema = z.object({ token: text(4000), password: derivedKey });
export const verifySchema = z.object({ token: text(4000) });

export const clientSchema = z.object({
  name: text(160), company: optText(160), email: optEmail, phone, address: optText(1000),
  taxInformation: optText(500), notes: optText(4000),
});

export const deliverableSchema = z.object({
  platform: text(80), name: text(160), defaultRate: num(0, 1_000_000_000), currency,
  description: optText(2000), active: z.boolean().default(true), displayOrder: z.coerce.number().int().min(0).max(10_000).default(0),
  durationMinutes: z.coerce.number().int().min(1).max(100_000).nullish().transform(v => v ?? null),
  revisionCount: z.coerce.number().int().min(0).max(1000).nullish().transform(v => v ?? null),
  notes: optText(4000),
});

// Optional settings keep `undefined` when omitted, so older clients cannot wipe them by accident.
const patchText = (max: number) => z.string().trim().max(max).nullish().transform(v => (v === undefined ? undefined : v || null));
export const NUMBER_STYLES = ["random", "sequential"] as const;

export const profileSchema = z.object({
  name: text(120), businessName: optText(160), phone, website: url, address: optText(1000), taxIdentifier: optText(80),
  currency, timezone: text(80), quotationPrefix: text(20).transform(v => v.toUpperCase()),
  defaultTerms: optText(12000), defaultPaymentTerms: optText(4000), brandColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  // Quotation defaults, document options, e-mail templates and numbering (all optional on update).
  contactEmail: z.string().trim().max(254).nullish().transform(v => (v === undefined ? undefined : v || null)).pipe(z.email().nullable().optional()),
  defaultTaxRate: z.coerce.number().min(0).max(100).optional(),
  defaultValidityDays: z.coerce.number().int().min(1).max(365).optional(),
  defaultNotes: patchText(4000), paymentInstructions: patchText(4000), pdfFooterNote: patchText(160),
  showAmountInWords: z.boolean().optional(), showSignatureLine: z.boolean().optional(),
  emailSubjectTemplate: patchText(150), emailMessageTemplate: patchText(4000),
  numberStyle: z.enum(NUMBER_STYLES).optional(),
  pdfTemplate: z.enum(["classic", "modern", "minimal"]).optional(), pdfTitle: patchText(24), pdfPaper: z.enum(["A4", "Letter"]).optional(),
  pdfDensity: z.enum(["comfortable", "compact"]).optional(), pdfDateFormat: z.enum(["dmy", "mdy", "iso"]).optional(), pdfCurrencyStyle: z.enum(["code", "symbol"]).optional(),
  pdfShowLineNumbers: z.boolean().optional(), pdfShowPlatformTags: z.boolean().optional(), pdfLogoPosition: z.enum(["left", "right"]).optional(),
  pdfLogoSize: z.enum(["small", "medium", "large"]).optional(), pdfWatermarkStatus: z.boolean().optional(),
});
export const changePasswordSchema = z.object({ currentPassword: derivedKey, newPassword: derivedKey });
export const deleteAccountSchema = z.object({ password: derivedKey, confirm: z.literal("DELETE") });

export const packageSchema = z.object({
  name: text(160), description: optText(4000), customPrice: num(0, 1_000_000_000).nullish().transform(v => v ?? null),
  discountAmount: num(0, 1_000_000_000).default(0), active: z.boolean().default(true),
  items: z.array(z.object({ deliverableId: uuid, quantity: z.coerce.number().int().min(1).max(10_000), unitRate: num(0, 10_000_000).nullish().transform(v => v ?? null) })).min(1).max(200),
});

export const platformSchema = z.object({ name: text(80), active: z.boolean().default(true), displayOrder: z.coerce.number().int().min(0).max(10_000).default(0) });
export const socialProfileSchema = z.object({ platform: text(80), handle: text(160), url: z.string().trim().max(500).nullish().transform(v => (v ? v : null)) });

export const quotationSchema = z.object({
  clientId: uuid, campaignName: text(180), issueDate: isoDate, expiryDate: isoDate, currency,
  discountAmount: num(-1e12, 1e12).default(0), taxRate: num(-1e6, 1e6).default(0), adjustmentAmount: num(-1e12, 1e12).default(0),
  paymentTerms: optText(4000), terms: optText(12000), notes: optText(4000), reference: optText(60),
  items: z.array(z.object({ platform: text(80), name: text(160), quantity: z.coerce.number().int().min(1).max(10_000), unitRate: num(0, 10_000_000), description: optText(2000) })).max(200),
  packages: z.array(z.object({ name: text(160), individualValue: num(0, 1_000_000_000), finalPrice: num(0, 1_000_000_000), description: optText(4000) })).max(200),
});

export const statusSchema = z.object({ status: z.enum(STATUS_NAMES) });
export const sendSchema = z.object({
  recipient: email, subject: text(150), message: text(4000), includeExcel: z.boolean().default(false), idempotencyKey: text(100),
});
export type QuotationInput = z.infer<typeof quotationSchema>;

/** Unsaved design settings can be previewed on sample data without saving them. */
export const previewSchema = z.object({
  overrides: z.object({
    brandColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/), pdfFooterNote: patchText(160), paymentInstructions: patchText(4000), showAmountInWords: z.boolean(), showSignatureLine: z.boolean(),
    pdfTemplate: z.enum(["classic", "modern", "minimal"]), pdfTitle: patchText(24), pdfPaper: z.enum(["A4", "Letter"]), pdfDensity: z.enum(["comfortable", "compact"]),
    pdfDateFormat: z.enum(["dmy", "mdy", "iso"]), pdfCurrencyStyle: z.enum(["code", "symbol"]), pdfShowLineNumbers: z.boolean(), pdfShowPlatformTags: z.boolean(),
    pdfLogoPosition: z.enum(["left", "right"]), pdfLogoSize: z.enum(["small", "medium", "large"]), pdfWatermarkStatus: z.boolean(),
  }).partial().optional(),
});
