"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type ConfirmOptions = { title: string; message: string; confirmLabel?: string; cancelLabel?: string; tone?: "danger" | "default" };
type Confirm = (options: ConfirmOptions) => Promise<boolean>;

// Without a provider (e.g. in unit tests) fall back to the browser's own dialog, so every caller always works.
const fallback: Confirm = async o => (typeof window !== "undefined" ? window.confirm(`${o.title}\n\n${o.message}`) : false);
const ConfirmContext = createContext<Confirm>(fallback);

/** An accessible confirmation dialog (native <dialog>: focus trap, Escape to cancel) used for every destructive action. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);

  const confirm = useCallback<Confirm>(o => new Promise<boolean>(resolve => { resolver.current = resolve; setOptions(o); }), []);
  const close = (value: boolean) => { resolver.current?.(value); resolver.current = undefined; setOptions(null); };

  useEffect(() => {
    const el = dialog.current;
    if (options && el && !el.open) el.showModal();
    if (!options && el?.open) el.close();
  }, [options]);

  return <ConfirmContext.Provider value={confirm}>{children}
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-message" onCancel={e => { e.preventDefault(); close(false); }}>
      {options && <div className="stack">
        <h2 id="confirm-title">{options.title}</h2>
        <p id="confirm-message" className="muted" style={{ whiteSpace: "pre-wrap" }}>{options.message}</p>
        <div className="form-actions">
          <button type="button" className={"button" + (options.tone === "danger" ? " danger-solid" : "")} onClick={() => close(true)} autoFocus={options.tone !== "danger"}>{options.confirmLabel || "Confirm"}</button>
          <button type="button" className="button secondary" onClick={() => close(false)} autoFocus={options.tone === "danger"}>{options.cancelLabel || "Cancel"}</button>
        </div>
      </div>}
    </dialog></ConfirmContext.Provider>;
}
export const useConfirm = () => useContext(ConfirmContext);
