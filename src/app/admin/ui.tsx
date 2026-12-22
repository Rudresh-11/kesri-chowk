"use client";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ActionResult } from "./actions";

export const field =
  "block h-11 rounded-lg border border-lime/20 bg-teak px-3 text-base outline-none focus:border-kesar focus-visible:ring-2 focus-visible:ring-kesar/40";
export const primary =
  "inline-flex h-11 items-center justify-center rounded-full bg-kesar px-5 font-bold text-teak hover:bg-kesar-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar disabled:opacity-60";
export const secondary =
  "inline-flex h-11 items-center justify-center rounded-full border border-lime/25 px-4 font-semibold hover:border-kesar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar disabled:opacity-60";
export const danger =
  "inline-flex h-11 items-center justify-center rounded-full border border-laterite/70 px-4 font-semibold text-[#f0a089] hover:bg-laterite/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-laterite disabled:opacity-60";

type Action = (prev: ActionResult, fd: FormData) => Promise<ActionResult>;

/** A form bound to a server action; shows its result next to the button. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  confirm,
  quiet,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  /** Ask before submitting. */
  confirm?: string;
  /** Don't show a success message (errors always show). */
  quiet?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnSuccess) form.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={form}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {state && !state.ok && (
        <p role="alert" className="basis-full text-sm font-semibold text-[#f0a089]">
          {state.error}
        </p>
      )}
      {state?.ok && state.message && !quiet && (
        <p role="status" className="basis-full text-sm text-cane">
          {state.message}
        </p>
      )}
    </form>
  );
}

export function Submit({
  children,
  pendingText,
  className = primary,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? (pendingText ?? "Saving…") : children}
    </button>
  );
}

const NAV = [
  { href: "/admin", label: "Today" },
  { href: "/admin/menu", label: "Menu" },
  { href: "/admin/tables", label: "Tables & QR" },
  { href: "/admin/sales", label: "Sales" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin" className="-mx-1 flex gap-1 overflow-x-auto">
      {NAV.map((n) => {
        const active = n.href === "/admin" ? path === "/admin" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-full px-4 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-kesar ${
              active ? "bg-kesar text-teak" : "text-lime-dim hover:text-lime"
            }`}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
