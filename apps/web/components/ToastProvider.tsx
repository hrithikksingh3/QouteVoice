"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { describeMutation } from "@/lib/notify";

type Tone = "success" | "error" | "info";
type Toast = { id: number; message: string; tone: Tone };
const ToastContext = createContext<{ toast: (message: string, tone?: Tone) => void }>({ toast: () => undefined });
const LIFETIME_MS = 5000;

/**
 * Toast notifications. Screens can call `toast()` for specific messages, and in addition every create / update /
 * delete made through `lib/api.ts` raises a toast automatically (success or failure). A screen's own toast wins:
 * the automatic one waits a moment and is dropped if a specific message arrives, so nobody sees two.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pending = useRef<number[]>([]);
  const counter = useRef(0);

  const push = useCallback((message: string, tone: Tone) => {
    const id = ++counter.current;
    setToasts(items => [...items.filter(i => i.message !== message), { id, message, tone }].slice(-4));
    window.setTimeout(() => setToasts(items => items.filter(item => item.id !== id)), LIFETIME_MS);
  }, []);

  const toast = useCallback((message: string, tone: Tone = "success") => {
    pending.current.forEach(window.clearTimeout); pending.current = [];
    push(message, tone);
  }, [push]);

  useEffect(() => {
    const onMutation = (event: Event) => {
      const { method, path, ok, message } = (event as CustomEvent<{ method: string; path: string; ok: boolean; message?: string }>).detail;
      const text = ok ? describeMutation(method, path) : message;
      if (!text) return;
      const timer = window.setTimeout(() => { pending.current = pending.current.filter(t => t !== timer); push(text, ok ? "success" : "error"); }, 450);
      pending.current.push(timer);
    };
    window.addEventListener("quotevoice:mutation", onMutation);
    return () => { window.removeEventListener("quotevoice:mutation", onMutation); pending.current.forEach(window.clearTimeout); };
  }, [push]);

  return <ToastContext.Provider value={{ toast }}>{children}
    <div className="toast-stack" aria-live="polite" aria-atomic="false">{toasts.map(item =>
      <div key={item.id} className={"toast " + item.tone} role={item.tone === "error" ? "alert" : "status"}>
        <span aria-hidden="true">{item.tone === "success" ? "✓" : item.tone === "error" ? "!" : "i"}</span>
        <p>{item.message}</p>
        <button type="button" aria-label="Dismiss notification" onClick={() => setToasts(items => items.filter(t => t.id !== item.id))}>{"×"}</button>
        <i className="toast-timer" style={{ animationDuration: LIFETIME_MS + "ms" }} aria-hidden="true" />
      </div>)}</div></ToastContext.Provider>;
}
export const useToast = () => useContext(ToastContext);
