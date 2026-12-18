/**
 * Public-site settings in ONE place. Edit here or set the NEXT_PUBLIC_* variables at build time.
 * While CONTACT_EMAIL is empty the legal pages explain how to reach the developer without a dead mailto link.
 */
export const SITE = {
  name: "QuoteVoice",
  tagline: "Professional quotations for creators and independent businesses",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://quotevoice.codersvoice.me",
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "",
  updated: "18 December 2026",
};
