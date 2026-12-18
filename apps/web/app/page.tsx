import type { Metadata } from "next";
import Link from "next/link";
import "./landing.css";
import { PublicFooter, PublicNav } from "@/components/public/PublicChrome";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "QuoteVoice — professional quotations for creators and freelancers" },
  description: "Build branded quotations in minutes, send them as PDF or Excel, and track every proposal from draft to accepted. Free, fast and private.",
  alternates: { canonical: "/" },
};

const FEATURES = [
  { icon: "M7 3h7l5 5v13H7z M14 3v5h5 M10 13h6 M10 17h6", title: "Quotations in minutes", text: "Pick a client, add services or a ready-made package, and QuoteVoice does the maths: discounts, tax, adjustments and totals, always to the paisa." },
  { icon: "M4 6h16M4 12h16M4 18h10", title: "Your rate card, saved", text: "Keep every service with its platform and rate once. Reuse them on any quotation, and bundle them into packages with a bundle price." },
  { icon: "M5 4h14v16H5z M9 8h6 M9 12h6 M9 16h3", title: "PDFs that look like you", text: "Three templates, your logo and brand colour, paper size, spacing, watermark and a live preview, so every proposal looks custom-made." },
  { icon: "M3 7l9 6 9-6M4 5h16v14H4z", title: "Send it from the app", text: "Email the PDF (and Excel) straight to your client in a branded message. Every send is recorded against the quotation." },
  { icon: "M5 19V9M12 19V5M19 19v-7", title: "Know where you stand", text: "A dashboard shows total quoted, what you have won, what is waiting for a reply and your win rate, month by month." },
  { icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", title: "Private by design", text: "Your password is turned into a key in your browser and never sent in the clear. Sessions use secure HttpOnly cookies, and you can delete your data any time." },
];

const STEPS = [
  { n: "1", title: "Set up once", text: "Add your business name, logo, brand colour, services and default terms." },
  { n: "2", title: "Build a quotation", text: "Choose a client and line items. Totals, tax and numbering are automatic." },
  { n: "3", title: "Send and track", text: "Email a polished PDF, then mark it sent, accepted or rejected as the reply comes in." },
];

const FAQ = [
  { q: "Is QuoteVoice free?", a: "Yes. You can create an account and use every feature at no cost." },
  { q: "Who is it for?", a: "Freelancers, creators, agencies and small studios who send proposals for brand work, shoots, campaigns or services and want them to look professional without a spreadsheet." },
  { q: "Does it work on my phone?", a: "Yes. The layout adapts to phones and tablets, and you can install it to your home screen like an app." },
  { q: "Can I use my own branding?", a: "Yes. Add your logo and brand colour, choose a PDF template, and your quotations and emails carry your name, not ours." },
  { q: "Can I export to Excel?", a: "Yes. Every quotation can be downloaded or sent as an Excel workbook alongside the PDF." },
  { q: "What happens to my data?", a: "It is yours. You can delete clients, quotations and your account at any time, and deletions are permanent. See the privacy page for details." },
];

/* eslint-disable @next/next/no-img-element */
export default function Landing() {
  return (
    <div className="lp">
      <PublicNav />
      <header className="lp-hero">
        <div className="lp-wrap lp-hero-grid">
          <div>
            <span className="lp-pill">Free · No credit card</span>
            <h1>Send quotations that win the work.</h1>
            <p className="lp-lead">QuoteVoice turns your rates into polished, branded proposals in minutes. Build them, email them as PDF or Excel, and track every reply in one calm workspace.</p>
            <div className="lp-cta">
              <Link className="lp-btn lp-btn-primary" href="/register/">Create your free account</Link>
              <Link className="lp-btn lp-btn-ghost" href="/login/">Sign in</Link>
            </div>
            <p className="lp-note">Works on desktop, tablet and phone. Install it like an app.</p>
          </div>
          <div className="lp-shot lp-shot-hero">
            <img src="/screens/dashboard.png" alt="QuoteVoice dashboard showing total quoted, won value, win rate and a monthly chart" width={2160} height={1350} />
          </div>
        </div>
      </header>

      <section className="lp-section" id="features">
        <div className="lp-wrap">
          <p className="lp-eyebrow">Everything in one place</p>
          <h2>Built for people who sell their time and talent</h2>
          <div className="lp-grid">
            {FEATURES.map(f => (
              <article className="lp-card" key={f.title}>
                <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={f.icon} /></svg>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section lp-alt" id="how">
        <div className="lp-wrap lp-split">
          <div>
            <p className="lp-eyebrow">How it works</p>
            <h2>From first call to signed yes</h2>
            <ol className="lp-steps">
              {STEPS.map(s => <li key={s.n}><b>{s.n}</b><div><h3>{s.title}</h3><p>{s.text}</p></div></li>)}
            </ol>
          </div>
          <div className="lp-shot"><img loading="lazy" src="/screens/quotation-view.png" alt="A quotation with line items, totals and a send-to-client panel" width={2160} height={1350} /></div>
        </div>
      </section>

      <section className="lp-section" id="pdf">
        <div className="lp-wrap lp-split lp-rev">
          <div className="lp-shot lp-shot-doc"><img loading="lazy" src="/screens/pdf-modern.png" alt="A branded quotation PDF using the Modern template" width={1190} height={1683} /></div>
          <div>
            <p className="lp-eyebrow">Documents</p>
            <h2>A proposal you are proud to put your name on</h2>
            <ul className="lp-list">
              <li>Classic, Modern and Minimal templates</li>
              <li>Your logo, brand colour, title and footer note</li>
              <li>A4 or Letter, comfortable or compact spacing</li>
              <li>Status watermark, line numbers, amount in words and a signature line</li>
              <li>Live preview before you save, plus matching Excel export</li>
            </ul>
            <Link className="lp-btn lp-btn-primary" href="/register/">Try it free</Link>
          </div>
        </div>
      </section>

      <section className="lp-section lp-alt" id="mobile">
        <div className="lp-wrap lp-split">
          <div>
            <p className="lp-eyebrow">On the go</p>
            <h2>Quote from the sofa, the set or the train</h2>
            <p className="lp-lead2">A real mobile layout with a bottom tab bar, card lists and one-tap actions, and a tablet layout that keeps your sidebar close. Add it to your home screen and it opens like any other app.</p>
          </div>
          <div className="lp-shot lp-shot-phone"><img loading="lazy" src="/screens/m-quotations.png" alt="QuoteVoice quotations list on a phone" width={780} height={1688} /></div>
        </div>
      </section>

      <section className="lp-section" id="faq">
        <div className="lp-wrap lp-narrow">
          <p className="lp-eyebrow">Questions</p>
          <h2>Good to know</h2>
          {FAQ.map(f => <details className="lp-faq" key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}
        </div>
      </section>

      <section className="lp-final">
        <div className="lp-wrap">
          <h2>Your next proposal is five minutes away.</h2>
          <p>Create a free account and send your first quotation today.</p>
          <Link className="lp-btn lp-btn-light" href="/register/">Get started free</Link>
        </div>
      </section>
      <PublicFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org", "@type": "SoftwareApplication", name: SITE.name, applicationCategory: "BusinessApplication", operatingSystem: "Web, iOS, Android",
        description: SITE.tagline, url: SITE.url, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      }) }} />
    </div>
  );
}
