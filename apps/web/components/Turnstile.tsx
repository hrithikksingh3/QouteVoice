"use client";
import { useEffect, useRef } from "react";

/**
 * Cloudflare Turnstile bot check (free). Renders nothing unless NEXT_PUBLIC_TURNSTILE_SITE_KEY is set at
 * build time, so the app works unchanged until you enable it (see Brain/security.md).
 */
export const TURNSTILE_ENABLED = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

declare global { interface Window { turnstile?: { render: (el: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void; reset: (id?: string) => void } } }

export function Turnstile({ onToken, resetKey = 0 }: { onToken: (token: string) => void; resetKey?: number }) {
  const box = useRef<HTMLDivElement>(null), widget = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!TURNSTILE_ENABLED) return;
    let cancelled = false;
    const mount = () => {
      if (cancelled || !box.current || !window.turnstile || widget.current) return;
      widget.current = window.turnstile.render(box.current, {
        sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY, theme: "light",
        callback: (token: string) => onToken(token), "expired-callback": () => onToken(""), "error-callback": () => onToken(""),
      });
    };
    if (window.turnstile) mount();
    else if (!document.getElementById("turnstile-script")) {
      const script = document.createElement("script");
      script.id = "turnstile-script"; script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; script.async = true; script.defer = true;
      script.onload = mount; document.head.appendChild(script);
    } else document.getElementById("turnstile-script")!.addEventListener("load", mount);
    return () => { cancelled = true; if (widget.current && window.turnstile) { window.turnstile.remove(widget.current); widget.current = undefined; } };
  }, [onToken]);
  useEffect(() => { if (resetKey && widget.current && window.turnstile) { window.turnstile.reset(widget.current); onToken(""); } }, [resetKey, onToken]);
  return TURNSTILE_ENABLED ? <div ref={box} className="turnstile-box" /> : null;
}
