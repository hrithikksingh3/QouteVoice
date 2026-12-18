import type { Metadata } from "next";
import "../landing.css";
import { PublicFooter, PublicNav } from "@/components/public/PublicChrome";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy policy", description: "What QuoteVoice stores, who processes it and how you can delete it.", alternates: { canonical: "/privacy/" } };

export default function Privacy() {
  return (
    <div className="lp">
      <PublicNav />
      <main className="lp-wrap lp-narrow lp-doc">
        <h1>Privacy policy</h1>
        <p className="lp-meta">Last updated {SITE.updated}</p>
        <p>QuoteVoice helps you build and send quotations. This page explains, in plain language, what we keep and why. We collect only what the app needs to work.</p>

        <h2>What we store</h2>
        <ul>
          <li><b>Account:</b> your name, email address and a protected form of your password. Your password is turned into a key in your browser before it is sent, and we store only a salted hash of that key, never the password itself.</li>
          <li><b>Your content:</b> business profile, logo, services, packages, clients, quotations and the settings you choose.</li>
          <li><b>Activity needed to run the service:</b> sign-in sessions, a record of emails sent from the app (recipient, subject, status) and basic security counters such as failed sign-ins.</li>
        </ul>

        <h2>What we do not do</h2>
        <ul>
          <li>We do not sell your data and we do not show ads.</li>
          <li>We do not use advertising or cross-site tracking cookies, and we do not run third-party analytics.</li>
          <li>We never email your clients on our own. Messages are sent only when you press send.</li>
        </ul>

        <h2>Cookies</h2>
        <p>We use only essential, HttpOnly cookies to keep you signed in. They are not readable by scripts and are not used for tracking.</p>

        <h2>Who processes your data</h2>
        <p>To run the service we use these providers, each only for its job: Cloudflare (application servers and logo storage), Neon (database), Resend (delivering emails you send and account emails) and Render (serving the website). Their handling of data is governed by their own policies.</p>

        <h2>Your quotations and your clients</h2>
        <p>The clients and quotations you add belong to you. You are responsible for having a lawful reason to store your clients&rsquo; details and to email them.</p>

        <h2>Retention and deletion</h2>
        <ul>
          <li>You can delete clients, packages, services and quotations at any time from the app. Deletion is permanent.</li>
          <li>Unverified accounts that stay inactive, and expired quotations, are cleaned up automatically.</li>
          <li>To delete your whole account and its data, contact us using the details below and we will remove it.</li>
        </ul>

        <h2>Security</h2>
        <p>Connections use HTTPS. Sign-in uses secure session cookies, requests are protected against cross-site forgery, and sign-in attempts are rate limited. No system is perfectly secure, so please use a strong, unique password.</p>

        <h2>Contact</h2>
        <p>{SITE.contactEmail ? <>Questions or requests: <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>.</> : <>Questions or deletion requests can be sent to the developer through the contact details published on {SITE.url.replace("https://", "")}.</>}</p>
      </main>
      <PublicFooter />
    </div>
  );
}
