import { describe, expect, it } from "vitest";
import { accountEmail, quotationEmail } from "../src/emailTemplate";

describe("branded e-mails", () => {
  it("account e-mail has a button, a plain-text twin and the link", () => {
    const m = accountEmail("reset", "https://quotevoice.onrender.com/reset-password/#token=abc&email=a%40b.c");
    expect(m.html).toContain("Choose a new password");
    expect(m.html).toContain("https://quotevoice.onrender.com/reset-password/#token=abc&amp;email=a%40b.c");
    expect(m.text).toContain("#token=abc&email=a%40b.c");
  });
  it("escapes everything the sender typed and ignores a bad colour", () => {
    const html = quotationEmail({ business: "<script>x</script>", color: "red;}", message: "Hi <b>there</b>\n\nBye", number: "Q-1", campaign: "A & B", validUntil: "2026-12-31", total: "INR 10.00", excel: true });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<b>there");
    expect(html).toContain("A &amp; B");
    expect(html).toContain("#6654D9");
    expect(html).toContain("PDF and an Excel file");
  });
  it("never links to a javascript: URL", () => {
    expect(accountEmail("verify", "javascript:alert(1)").html).not.toContain('href="javascript:');
  });
});
