export type Profile = {
  name: string; businessName?: string | null; phone?: string | null; website?: string | null; address?: string | null; taxIdentifier?: string | null;
  currency: string; timezone: string; quotationPrefix: string; defaultTerms?: string | null; defaultPaymentTerms?: string | null; brandColor: string; logoUrl?: string | null;
  contactEmail?: string | null; defaultTaxRate?: number; defaultValidityDays?: number; defaultNotes?: string | null; paymentInstructions?: string | null;
  pdfFooterNote?: string | null; showAmountInWords?: boolean; showSignatureLine?: boolean;
  pdfTemplate?: "classic" | "modern" | "minimal"; pdfTitle?: string | null; pdfPaper?: "A4" | "Letter"; pdfDensity?: "comfortable" | "compact";
  pdfDateFormat?: "dmy" | "mdy" | "iso"; pdfCurrencyStyle?: "code" | "symbol"; pdfShowLineNumbers?: boolean; pdfShowPlatformTags?: boolean;
  pdfLogoPosition?: "left" | "right"; pdfLogoSize?: "small" | "medium" | "large"; pdfWatermarkStatus?: boolean;
  emailSubjectTemplate?: string | null; emailMessageTemplate?: string | null; numberStyle?: "random" | "sequential";
};

export const DEFAULT_EMAIL_SUBJECT = "Quotation {number}";
export const DEFAULT_EMAIL_MESSAGE = "Hello {client},\n\nPlease find attached our quotation for {campaign}.\n\nThank you,\n{business}";
