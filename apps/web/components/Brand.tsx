import Link from "next/link";

export function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" className={"brand-lockup" + (light ? " brand-light" : "")} aria-label="QuoteVoice home">
    <span className="brand-symbol" aria-hidden="true">q<span>v</span></span>
    <span>quote<span className="brand-accent">voice</span><span className="brand-dot">.</span></span>
  </Link>;
}
