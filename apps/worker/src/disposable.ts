/** A short list of well-known throwaway-mailbox domains. Bots love these; real freelancers do not use them. */
const DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "guerrillamail.org", "guerrillamailblock.com", "sharklasers.com", "grr.la", "10minutemail.com", "10minutemail.net",
  "20minutemail.com", "tempmail.com", "temp-mail.org", "temp-mail.io", "tempmail.net", "tempmailo.com", "tempail.com", "yopmail.com", "yopmail.net", "yopmail.fr", "trashmail.com",
  "trashmail.net", "trashmail.de", "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "mailnesia.com", "mintemail.com", "throwawaymail.com", "fakeinbox.com",
  "fakemailgenerator.com", "emailondeck.com", "mohmal.com", "burnermail.io", "spamgourmet.com", "mytemp.email", "inboxkitten.com", "moakt.com", "mailcatch.com", "tmpmail.org",
  "tmpmail.net", "discard.email", "anonbox.net", "spambox.us", "mail.tm", "dropmail.me", "emailfake.com", "harakirimail.com", "jetable.org", "luxusmail.org",
]);

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  if (DOMAINS.has(domain)) return true;
  // also catch subdomains such as foo.mailinator.com
  return [...DOMAINS].some(d => domain.endsWith("." + d));
}
