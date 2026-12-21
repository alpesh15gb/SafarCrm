"use client";

import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactElement, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, X } from "lucide-react";
import { Button, cx } from "./ui";
import type { ActionResult } from "@/lib/auth";

// ---------------------------------------------------------------- toasts
type ToastItem = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: "ok" | "error") => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function Toaster({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), tone === "error" ? 6000 : 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(92vw,380px)] -translate-x-1/2 flex-col gap-2 md:left-auto md:right-4 md:translate-x-0">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cx(
              "animate-pop pointer-events-auto rounded-xl border px-3.5 py-2.5 text-sm font-medium shadow-pop",
              t.tone === "ok" ? "border-white/10 bg-navy text-white" : "border-red-200 bg-red-50 text-red-700",
            )}
          >
            {t.tone === "ok" && <Check className="mr-1.5 inline h-4 w-4 text-emerald-400" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Run a server action with a toast and a refresh. */
export function useAction() {
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = useCallback(
    <T,>(fn: () => Promise<ActionResult<T>>, opts?: { success?: string; then?: (r: ActionResult<T> & { ok: true }) => void; refresh?: boolean }) =>
      new Promise<boolean>((resolve) =>
        start(async () => {
          try {
            const r = await fn();
            if (r.ok) {
              const msg = opts?.success ?? r.message;
              if (msg) toast(msg);
              opts?.then?.(r);
              if (opts?.refresh !== false) router.refresh();
              resolve(true);
            } else {
              toast(r.error, "error");
              resolve(false);
            }
          } catch (e) {
            toast(e instanceof Error ? e.message : "Something went wrong", "error");
            resolve(false);
          }
        }),
      ),
    [toast, router],
  );
  return { run, pending };
}

// ---------------------------------------------------------------- dialog
/** `dirty`: something was typed and not saved, so Esc, × and Cancel ask before closing. A footer that has a Cancel button
 *  takes `close` (footer={(close) => …}) so that button asks too. */
export function Dialog({ open, onClose, title, children, footer, wide, dirty = false }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode | ((close: () => void) => ReactNode); wide?: boolean; dirty?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const close = () => { if (dirty) setAsking(true); else onClose(); };
  // the question takes the cursor; "Keep editing" gives it back to the box being typed in (or the dialog, so Esc still works)
  useEffect(() => {
    const d = ref.current, was = document.activeElement;
    if (!asking || !d) return;
    keep.current?.focus();
    return () => { if (d.open) (was instanceof HTMLElement && d.contains(was) ? was : d).focus(); };
  }, [asking]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // the browser puts the cursor on the Close button; move it to the first box you can type in
      requestAnimationFrame(() => {
        d.querySelector<HTMLElement>("[data-dialog-body] input:not([type]):not([disabled]), [data-dialog-body] input[type=text]:not([disabled]), [data-dialog-body] input[type=search]:not([disabled]), [data-dialog-body] textarea:not([disabled])")?.focus();
      });
    }
    if (!open && d.open) d.close();
  }, [open]);
  // nothing left to lose (saved, or cleared again), or closed: the question goes away
  useEffect(() => { if (!open || !dirty) setAsking(false); }, [open, dirty]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); close(); }}
      // browsers let a second Esc close a dialog without asking the page, so with unsaved input Esc is handled here
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !dirty || e.defaultPrevented || (e.target as HTMLElement).closest("dialog") !== ref.current) return;
        e.preventDefault();
        setAsking(!asking);
      }}
      className={cx(
        "m-auto max-h-[92vh] w-[calc(100vw-24px)] rounded-2xl border border-black/5 bg-white p-0 text-ink shadow-pop outline-none backdrop:bg-gray-900/35 backdrop:backdrop-blur-[3px] open:animate-pop",
        wide ? "max-w-3xl" : "max-w-lg",
      )}
    >
      {open && (
        <div className="flex max-h-[92vh] flex-col">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
            <button type="button" onClick={close} className="rounded-lg p-1.5 text-muted hover:bg-gray-100 hover:text-ink" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div data-dialog-body className="overflow-y-auto px-5 py-4">{children}</div>
          {asking && dirty ? (
            <div role="alertdialog" aria-label="Discard changes?" className="flex flex-wrap items-center justify-end gap-2 border-t border-amber-200 bg-amber-50 px-5 py-3">
              <p className="mr-auto text-sm text-amber-900"><b>Discard changes?</b> What you typed is not saved.</p>
              <Button ref={keep} onClick={() => setAsking(false)}>Keep editing</Button>
              <Button variant="danger" onClick={() => { setAsking(false); onClose(); }}>Discard</Button>
            </div>
          ) : footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-gray-50/70 px-5 py-3">{typeof footer === "function" ? footer(close) : footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Confirm({ open, onClose, title, text, confirmLabel = "Confirm", onConfirm, pending, children }: {
  open: boolean; onClose: () => void; title: string; text?: string; confirmLabel?: string; onConfirm: () => void; pending?: boolean; children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>Keep</Button>
          <Button variant="primary" className="!border-red-600 !bg-red-600 hover:!bg-red-700" disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {text && <p className="text-muted">{text}</p>}
      {children}
    </Dialog>
  );
}

// ---------------------------------------------------------------- copy
export function CopyButton({ text, label, className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title={`Copy ${text}`}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        await navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className={cx("inline-flex items-center gap-1 rounded px-1 text-muted hover:bg-gray-100 hover:text-ink", className)}
    >
      {label}
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export function MaxId({ id, className }: { id: string; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-0.5 font-mono text-[13px] font-semibold", className)}>
      {id}
      <CopyButton text={id} />
    </span>
  );
}

// ---------------------------------------------------------------- menu
export function Menu({ trigger, children, align = "right" }: { trigger: ReactNode; children: ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);
  const items = () => Array.from(list.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
  useEffect(() => {
    if (!open) return;
    if (byKeyboard.current) list.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      ref.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
    };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);
  // ↓ on the button opens the menu; ↑ ↓ Home End move between its items
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || (e.target as HTMLElement).matches("input, select, textarea")) return;
    e.preventDefault();
    if (!open) { byKeyboard.current = true; setOpen(true); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "Home" ? 0 : e.key === "End" || (e.key === "ArrowUp" && at < 0) ? all.length - 1 : at + (e.key === "ArrowDown" ? 1 : -1);
    all[(to + all.length) % all.length]?.focus();
  };
  return (
    <div ref={ref} className="relative" onKeyDown={onKeyDown}>
      {/* a click made with Enter or Space has no click count */}
      <div onClick={(e) => { byKeyboard.current = e.detail === 0; setOpen((o) => !o); }}>
        {isValidElement(trigger) ? cloneElement(trigger as ReactElement<React.AriaAttributes>, { "aria-haspopup": true, "aria-expanded": open }) : trigger}
      </div>
      {open && (
        <div
          ref={list}
          onClick={() => setOpen(false)}
          className={cx(
            "animate-pop absolute z-50 mt-1.5 min-w-52 rounded-xl border border-line bg-white p-1 shadow-pop [&>*]:block [&>*]:w-full [&>*]:rounded-lg [&>*]:px-2.5 [&>*]:py-2 [&>*]:text-left [&>*]:text-[13.5px] [&>*:hover]:bg-gray-100/80",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function More({ title = "More details", children, defaultOpen }: { title?: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-line bg-white">
      <summary className="cursor-pointer select-none list-none px-3 py-2 text-sm font-medium text-muted hover:text-ink">
        <span className="mr-1 inline-block transition-transform group-open:rotate-90">›</span> {title}
      </summary>
      <div className="border-t border-line p-3">{children}</div>
    </details>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx("inline-flex cursor-pointer items-center gap-2 text-sm", disabled && "opacity-50")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx("relative h-5 w-9 shrink-0 rounded-full transition-colors", checked ? "bg-coral" : "bg-gray-300")}
      >
        <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      {label}
    </label>
  );
}
