"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useCart } from "@/lib/cart";
import { inr } from "@/data/menu";
import { placeOrder, totals, type OrderMode, type OrderResult, type PaymentMethod } from "@/lib/api";
import { Stepper } from "./Menu";
import { BagIcon } from "./Nav";

type Step = "bag" | "checkout" | "done";

const MODES: { id: OrderMode; label: string; hint: string }[] = [
  { id: "pickup", label: "Pickup", hint: "Ready in about 20 minutes" },
  { id: "delivery", label: "Delivery", hint: "Within 8 km, about 40 minutes" },
  { id: "dinein", label: "At my table", hint: "Already seated? Send it to the kitchen" },
];
const PAYMENTS: { id: PaymentMethod; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "card", label: "Card" },
  { id: "cash", label: "Pay at counter / on delivery" },
];

export default function CartDrawer() {
  const { lines, open, setOpen, clear, count } = useCart();
  const [step, setStep] = useState<Step>("bag");
  const [mode, setMode] = useState<OrderMode>("pickup");
  const [pay, setPay] = useState<PaymentMethod>("upi");
  const [form, setForm] = useState({ name: "", phone: "", address: "", table: "", note: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<OrderResult | null>(null);
  const [snapshot, setSnapshot] = useState<typeof lines>([]);
  const panel = useRef<HTMLDivElement>(null);
  const t = totals(lines, mode);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; prev?.focus?.(); };
  }, [open, setOpen]);

  useEffect(() => { if (!open && step === "done") setStep("bag"); }, [open, step]);

  const errors = {
    name: form.name.trim().length < 2 ? "Enter your name" : "",
    phone: !/^[6-9]\d{9}$/.test(form.phone.replace(/\D/g, "").slice(-10)) ? "Enter a 10-digit mobile number" : "",
    address: mode === "delivery" && form.address.trim().length < 8 ? "Enter a delivery address" : "",
    table: mode === "dinein" && !form.table.trim() ? "Enter your table number" : "",
  };
  const valid = !Object.values(errors).some(Boolean);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!valid || !lines.length) return;
    setBusy(true);
    const r = await placeOrder({
      lines: lines.map((l) => ({ id: l.dish.id, qty: l.qty, price: l.dish.price })),
      mode, payment: pay,
      customer: { name: form.name, phone: form.phone, address: form.address || undefined, table: form.table || undefined, note: form.note || undefined },
    });
    setSnapshot(lines);
    setResult(r);
    clear();
    setBusy(false);
    setStep("done");
  }

  const err = (k: keyof typeof errors) => (touched && errors[k] ? errors[k] : "");

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          />
          <motion.aside
            ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="cart-title"
            initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 36 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[480px] flex-col bg-teak-2 outline-none"
          >
            <div className="flex items-center justify-between border-b border-lime/10 px-6 py-5">
              <h2 id="cart-title" className="display text-3xl">
                {step === "bag" ? "Your order" : step === "checkout" ? "Checkout" : "Order placed"}
              </h2>
              <button onClick={() => setOpen(false)} className="grid h-10 w-10 place-items-center rounded-full border border-lime/20 hover:border-lime" aria-label="Close">✕</button>
            </div>

            {step === "bag" && (
              <>
                <div className="flex-1 overflow-y-auto px-6">
                  {!lines.length ? (
                    <div className="flex h-full flex-col items-center justify-center gap-5 text-center">
                      <BagIcon className="h-10 w-10 text-lime/40" />
                      <p className="display max-w-[22ch] text-2xl">Nothing here yet. Start with a thali.</p>
                      <a href="#menu" onClick={() => setOpen(false)} className="btn btn-gold">See the menu</a>
                    </div>
                  ) : (
                    <ul className="divide-y divide-lime/10">
                      {lines.map((l) => (
                        <li key={l.dish.id} className="flex items-center gap-4 py-5">
                          {l.dish.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={l.dish.image} alt="" className="h-16 w-16 rounded-xl object-cover" />
                          ) : (
                            <div className="mr grid h-16 w-16 place-items-center rounded-xl bg-teak-3 text-2xl text-kesar/70">{l.dish.name[0]}</div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="display truncate text-lg">{l.dish.name}</p>
                            <p className="text-sm tabular-nums text-lime/60">{inr(l.dish.price * l.qty)}</p>
                          </div>
                          <Stepper dish={l.dish} size="sm" />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {lines.length > 0 && (
                  <div className="border-t border-lime/10 px-6 py-5">
                    <fieldset>
                      <legend className="mb-3 text-sm text-lime/60">How would you like it?</legend>
                      <div className="grid grid-cols-3 gap-2" role="radiogroup">
                        {MODES.map((m) => (
                          <button key={m.id} role="radio" aria-checked={mode === m.id} onClick={() => setMode(m.id)} className="chip !rounded-xl !px-2 !py-2.5 text-center">
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <p className="mt-2 text-sm text-lime/55">{MODES.find((m) => m.id === mode)!.hint}</p>
                    </fieldset>
                    <Totals t={t} />
                    <button onClick={() => setStep("checkout")} className="btn btn-gold mt-5 w-full">Continue to checkout, {inr(t.total)}</button>
                  </div>
                )}
              </>
            )}

            {step === "checkout" && (
              <form onSubmit={submit} noValidate className="flex flex-1 flex-col overflow-hidden">
                <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6">
                  <button type="button" onClick={() => setStep("bag")} className="text-sm text-lime/60 underline-offset-4 hover:underline">Back to your order</button>
                  <Field label="Name" error={err("name")}>
                    <input className="field" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={!!err("name")} />
                  </Field>
                  <Field label="Mobile number" error={err("phone")}>
                    <input className="field" inputMode="tel" autoComplete="tel" placeholder="98xxxxxxxx" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} aria-invalid={!!err("phone")} />
                  </Field>
                  {mode === "delivery" && (
                    <Field label="Delivery address" error={err("address")}>
                      <textarea className="field min-h-24" autoComplete="street-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} aria-invalid={!!err("address")} />
                    </Field>
                  )}
                  {mode === "dinein" && (
                    <Field label="Table number" error={err("table")}>
                      <input className="field" inputMode="numeric" value={form.table} onChange={(e) => setForm({ ...form, table: e.target.value })} aria-invalid={!!err("table")} />
                    </Field>
                  )}
                  <Field label="Note for the kitchen (optional)">
                    <input className="field" placeholder="Less spicy, no onion…" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                  </Field>
                  <fieldset>
                    <legend className="mb-3 text-sm text-lime/70">Payment</legend>
                    <div className="flex flex-wrap gap-2" role="radiogroup">
                      {PAYMENTS.map((p) => (
                        <button type="button" key={p.id} role="radio" aria-checked={pay === p.id} onClick={() => setPay(p.id)} className="chip">{p.label}</button>
                      ))}
                    </div>
                    <p className="mt-2 text-sm text-lime/50">Demo checkout: no payment is taken.</p>
                  </fieldset>
                </div>
                <div className="border-t border-lime/10 px-6 py-5">
                  <Totals t={t} />
                  <button type="submit" disabled={busy || !lines.length} className="btn btn-gold mt-5 w-full">
                    {busy ? "Placing order…" : `Place order, ${inr(t.total)}`}
                  </button>
                </div>
              </form>
            )}

            {step === "done" && result && (
              <div className="flex flex-1 flex-col overflow-y-auto px-6 py-8">
                <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 18 }}
                  className="grid h-16 w-16 place-items-center rounded-full bg-kesar text-2xl text-teak" aria-hidden>✓</motion.div>
                <p className="display mt-6 text-4xl">Thank you, {form.name.split(" ")[0]}.</p>
                <p className="mt-3 text-lime/75">
                  Order <strong className="text-lime">{result.id}</strong> is with the kitchen.{" "}
                  {mode === "delivery" ? `It should reach you in about ${result.etaMinutes} minutes.` : mode === "dinein" ? `It's coming to table ${form.table}.` : `Collect it at the counter in about ${result.etaMinutes} minutes.`}
                </p>
                <ul className="mt-8 space-y-2 border-y border-lime/10 py-5 text-sm">
                  {snapshot.map((l) => (
                    <li key={l.dish.id} className="flex justify-between"><span>{l.qty} × {l.dish.name}</span><span className="tabular-nums">{inr(l.qty * l.dish.price)}</span></li>
                  ))}
                  <li className="flex justify-between pt-3 font-semibold"><span>Total ({PAYMENTS.find((p) => p.id === pay)!.label})</span><span className="tabular-nums">{inr(result.total)}</span></li>
                </ul>
                <button onClick={() => { setOpen(false); setStep("bag"); }} className="btn btn-ghost mt-8 self-start">Back to the site</button>
              </div>
            )}
          </motion.aside>
        </>
      )}
      {!open && count > 0 && (
        <motion.button
          key="fab"
          initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }}
          onClick={() => setOpen(true)}
          className="btn btn-gold fixed bottom-5 right-5 z-40 shadow-[0_12px_40px_rgba(0,0,0,.45)] lg:hidden"
        >
          <BagIcon className="h-5 w-5" /> View order ({count})
        </motion.button>
      )}
    </AnimatePresence>
  );
}

function Totals({ t }: { t: ReturnType<typeof totals> }) {
  return (
    <dl className="mt-5 space-y-1.5 text-sm text-lime/70">
      <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{inr(t.subtotal)}</dd></div>
      <div className="flex justify-between"><dt>GST (5%)</dt><dd className="tabular-nums">{inr(t.gst)}</dd></div>
      {t.delivery > 0 && <div className="flex justify-between"><dt>Delivery</dt><dd className="tabular-nums">{inr(t.delivery)}</dd></div>}
      <div className="flex justify-between pt-2 text-base font-semibold text-lime"><dt>Total</dt><dd className="tabular-nums">{inr(t.total)}</dd></div>
    </dl>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm text-lime/70">{label}</span>
      {children}
      {error && <span className="mt-1.5 block text-sm text-[#f0927e]" role="alert">{error}</span>}
    </label>
  );
}
