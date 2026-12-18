import type { Metadata } from "next";
import "../landing.css";
import { PublicFooter, PublicNav } from "@/components/public/PublicChrome";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Terms of use", description: "The simple rules for using QuoteVoice.", alternates: { canonical: "/terms/" } };

export default function Terms() {
  return (
    <div className="lp">
      <PublicNav />
      <main className="lp-wrap lp-narrow lp-doc">
        <h1>Terms of use</h1>
        <p className="lp-meta">Last updated {SITE.updated}</p>
        <p>By creating an account or using QuoteVoice you agree to these terms. They are short on purpose.</p>

        <h2>The service</h2>
        <p>QuoteVoice is a free tool for preparing, sending and tracking quotations. It is provided &ldquo;as is&rdquo;, and features may change or be withdrawn as the product evolves.</p>

        <h2>Your account</h2>
        <ul>
          <li>Give a real email address and keep your password secret. You are responsible for activity on your account.</li>
          <li>Verify your email to send quotations. Disposable email addresses are not accepted.</li>
          <li>We may limit or disable accounts that abuse the service.</li>
        </ul>

        <h2>Acceptable use</h2>
        <ul>
          <li>Do not use QuoteVoice to send spam, scams or unlawful content, or to email people who have not expected to hear from you.</li>
          <li>Do not attempt to break, overload or probe the service, or to access other people&rsquo;s data.</li>
          <li>Use of the service is subject to fair-use limits on storage, quotations and emails.</li>
        </ul>

        <h2>Your content</h2>
        <p>You keep ownership of everything you add. You give us permission to store and process it only to run the service for you, including generating PDFs and delivering emails you choose to send.</p>

        <h2>Quotations are your responsibility</h2>
        <p>QuoteVoice calculates totals from the figures you enter, but you are responsible for the accuracy of prices, tax rates, terms and any agreement you make with your clients. Nothing here is legal, tax or accounting advice.</p>

        <h2>Availability and liability</h2>
        <p>We work to keep the service available and your data safe, but we cannot promise uninterrupted access. Please keep your own copies of important documents. To the extent the law allows, we are not liable for indirect or consequential losses arising from use of the service.</p>

        <h2>Ending your use</h2>
        <p>You can stop using QuoteVoice at any time and ask us to delete your account. We may suspend or end the service or an account where needed to protect the service or other users.</p>

        <h2>Changes and contact</h2>
        <p>We may update these terms and will change the date above when we do. {SITE.contactEmail ? <>Questions: <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>.</> : <>Questions can be sent to the developer through the contact details published on {SITE.url.replace("https://", "")}.</>}</p>
      </main>
      <PublicFooter />
    </div>
  );
}
