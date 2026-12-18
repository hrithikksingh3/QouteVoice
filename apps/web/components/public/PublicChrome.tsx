import Link from "next/link";
import { DEVELOPER } from "@/lib/brand";
import { SITE } from "@/lib/site";

/* eslint-disable @next/next/no-img-element */
export function PublicNav() {
  return (
    <nav className="lp-nav" aria-label="Main">
      <div className="lp-wrap lp-nav-in">
        <Link href="/" className="lp-logo" aria-label="QuoteVoice home"><img src="/icons/icon-192.png" alt="" width={34} height={34} /><span>quote<i>voice</i></span></Link>
        <div className="lp-nav-links">
          <Link href="/#features">Features</Link>
          <Link href="/#how">How it works</Link>
          <Link href="/#faq">FAQ</Link>
        </div>
        <div className="lp-nav-cta">
          <Link href="/login/" className="lp-link">Sign in</Link>
          <Link href="/register/" className="lp-btn lp-btn-primary lp-btn-sm">Get started</Link>
        </div>
      </div>
    </nav>
  );
}

export function PublicFooter() {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap lp-footer-in">
        <span>© {new Date().getFullYear()} {SITE.name}. Made by {DEVELOPER.name}.</span>
        <span className="lp-footer-links"><Link href="/privacy/">Privacy</Link><Link href="/terms/">Terms</Link><Link href="/login/">Sign in</Link></span>
      </div>
    </footer>
  );
}
