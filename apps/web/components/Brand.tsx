import Link from "next/link";
import Image from "next/image";

export function Brand({ light = false, href = "/" }: { light?: boolean; href?: string }) {
  return <Link href={href} className={"brand-lockup" + (light ? " brand-light" : "")} aria-label="QuoteVoice home">
    <Image className="brand-logo" src="/icons/icon-192.png" alt="" width={38} height={38} priority />
    <span>quote<span className="brand-accent">voice</span><span className="brand-dot">.</span></span>
  </Link>;
}
