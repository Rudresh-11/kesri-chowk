"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { createReservation, getAvailability, type ReservationResult, type SeatingPref, type Slot } from "@/lib/api";

const SEATING: { id: SeatingPref; name: string; note: string }[] = [
  { id: "courtyard", name: "Courtyard edge", note: "Along the railing, facing the urns and the open sky" },
  { id: "window", name: "Window table", note: "Against the glass, looking over the cane fields" },
  { id: "hall", name: "Inside the hall", note: "Under the roof, closest to the kitchen pass" },
  { id: "family", name: "Family table", note: "Joined tables for larger groups" },
];
const STEPS = ["When", "Time", "Seating", "Details"] as const;

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const fmt = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

export default function Reserve() {
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; }), []);
  const [step, setStep] = useState(0);
  const [date, setDate] = useState(iso(days[0]));
  const [guests, setGuests] = useState(2);
  const [slots, setSlots] = useState<{ lunch: Slot[]; dinner: Slot[] } | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [seating, setSeating] = useState<SeatingPref>("courtyard");
  const [form, setForm] = useState({ name: "", phone: "", email: "", note: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ReservationResult | null>(null);

  useEffect(() => {
    let live = true;
    setSlots(null);
    getAvailability(date, guests).then((s) => {
      if (!live) return;
      setSlots(s);
      setTime((t) => (t && [...s.lunch, ...s.dinner].some((x) => x.time === t && x.seatsLeft) ? t : null));
    });
    return () => { live = false; };
  }, [date, guests]);

  const errors = {
    name: form.name.trim().length < 2 ? "Enter the name for the booking" : "",
    phone: !/^[6-9]\d{9}$/.test(form.phone.replace(/\D/g, "").slice(-10)) ? "Enter a 10-digit mobile number" : "",
    email: form.email && !/^\S+@\S+\.\S+$/.test(form.email) ? "Check the email address" : "",
  };
  const err = (k: keyof typeof errors) => (touched ? errors[k] : "");
  const canNext = [true, !!time, true, true][step];
  const dateObj = new Date(date + "T12:00:00");
  const dateLabel = dateObj.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (Object.values(errors).some(Boolean) || !time) return;
    setBusy(true);
    const r = await createReservation({ date, time, guests, seating, customer: { ...form } });
    setBusy(false);
    setDone(r);
  }

  function reset() {
    setDone(null); setStep(0); setTime(null); setTouched(false); setForm({ name: "", phone: "", email: "", note: "" });
  }

  return (
    <section id="reserve" className="relative overflow-hidden py-24 md:py-36" aria-labelledby="reserve-title">
      <div className="mx-auto grid max-w-[1440px] gap-12 px-5 md:px-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 id="reserve-title" className="display text-[clamp(2.6rem,5vw,4.6rem)]">Keep a table by the courtyard</h2>
          <p className="mt-5 max-w-[42ch] text-lime/70">
            Lunch from noon, dinner from seven. Book up to two weeks ahead; for groups larger than twelve, call us and we will set up the family tables.
          </p>
          <div className="grain mt-10 hidden overflow-hidden rounded-[32px] lg:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="media/courtyard-dusk-sm.jpg" alt="Tables on the deck around the courtyard at dusk" className="aspect-[5/4] w-full object-cover object-[88%_70%] scale-[1.35] origin-[88%_70%]" loading="lazy" />
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-[32px] border border-lime/10 bg-teak-2 p-6 md:p-10">
            {done ? (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-live="polite">
                <div className="grid h-16 w-16 place-items-center rounded-full bg-kesar text-2xl text-teak" aria-hidden>✓</div>
                <p className="display mt-6 text-4xl md:text-5xl">Your table is booked.</p>
                <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-lime/10 py-6">
                  <div><dt className="text-sm text-lime/55">Reference</dt><dd className="display mt-1 text-2xl text-kesar">{done.ref}</dd></div>
                  <div><dt className="text-sm text-lime/55">Guests</dt><dd className="display mt-1 text-2xl">{guests}</dd></div>
                  <div><dt className="text-sm text-lime/55">When</dt><dd className="mt-1">{dateLabel}, {fmt(time!)}</dd></div>
                  <div><dt className="text-sm text-lime/55">Seating</dt><dd className="mt-1">{SEATING.find((s) => s.id === seating)!.name}</dd></div>
                </dl>
                <p className="mt-6 text-lime/70">A confirmation will go to {form.phone}. If plans change, reply to it to move or cancel.</p>
                <button onClick={reset} className="btn btn-ghost mt-8">Book another table</button>
              </motion.div>
            ) : (
              <form onSubmit={confirm} noValidate>
                <ol className="flex gap-2" aria-label="Booking steps">
                  {STEPS.map((s, i) => (
                    <li key={s} className="flex-1">
                      <button
                        type="button" disabled={i > step && !(i === step + 1 && canNext)}
                        onClick={() => setStep(i)}
                        aria-current={i === step ? "step" : undefined}
                        className="w-full text-left disabled:opacity-40"
                      >
                        <span className={`block h-[3px] rounded-full transition-colors ${i <= step ? "bg-kesar" : "bg-lime/15"}`} />
                        <span className={`mt-2 block text-sm ${i === step ? "text-lime" : "text-lime/50"}`}>{i + 1}. {s}</span>
                      </button>
                    </li>
                  ))}
                </ol>

                <div className="mt-8 min-h-[340px]">
                  <AnimatePresence mode="wait">
                    <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.28 }}>
                      {step === 0 && (
                        <div className="space-y-8">
                          <fieldset>
                            <legend className="display mb-4 text-2xl">Which day?</legend>
                            <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(90deg,#000_85%,transparent)]" role="radiogroup">
                              {days.map((d) => {
                                const id = iso(d);
                                return (
                                  <button type="button" key={id} role="radio" aria-checked={date === id} onClick={() => setDate(id)}
                                    className="chip flex min-w-[68px] shrink-0 flex-col items-center !rounded-2xl !py-3">
                                    <span className="text-xs opacity-70">{d.toLocaleDateString("en-IN", { weekday: "short" })}</span>
                                    <span className="display text-2xl leading-tight">{d.getDate()}</span>
                                    <span className="text-xs opacity-70">{d.toLocaleDateString("en-IN", { month: "short" })}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </fieldset>
                          <fieldset>
                            <legend className="display mb-4 text-2xl">How many guests?</legend>
                            <div className="flex items-center gap-5">
                              <button type="button" onClick={() => setGuests(Math.max(1, guests - 1))} className="grid h-12 w-12 place-items-center rounded-full border border-lime/25 text-xl hover:border-lime" aria-label="Fewer guests">−</button>
                              <output className="display w-16 text-center text-5xl tabular-nums" aria-live="polite">{guests}</output>
                              <button type="button" onClick={() => setGuests(Math.min(12, guests + 1))} className="grid h-12 w-12 place-items-center rounded-full border border-lime/25 text-xl hover:border-lime" aria-label="More guests">+</button>
                              <span className="text-sm text-lime/55">{guests >= 7 ? "We'll join tables for you." : "Up to 12 online."}</span>
                            </div>
                          </fieldset>
                        </div>
                      )}

                      {step === 1 && (
                        <div className="space-y-7">
                          <p className="text-lime/60">{dateLabel}, {guests} {guests === 1 ? "guest" : "guests"}</p>
                          {!slots ? (
                            <p className="text-lime/60" aria-live="polite">Checking tables…</p>
                          ) : (
                            (["lunch", "dinner"] as const).map((k) => (
                              <fieldset key={k}>
                                <legend className="display mb-3 text-2xl">{k === "lunch" ? "Lunch" : "Dinner"}</legend>
                                <div className="flex flex-wrap gap-2" role="radiogroup">
                                  {slots[k].map((s) => (
                                    <button type="button" key={s.time} role="radio" aria-checked={time === s.time} disabled={!s.seatsLeft}
                                      onClick={() => setTime(s.time)} className="chip tabular-nums"
                                      aria-label={`${fmt(s.time)}${s.seatsLeft ? "" : ", fully booked"}`}>
                                      {fmt(s.time)}
                                    </button>
                                  ))}
                                </div>
                                {slots[k].every((s) => !s.seatsLeft) && <p className="mt-2 text-sm text-lime/55">Fully booked. Try another day or fewer guests.</p>}
                              </fieldset>
                            ))
                          )}
                        </div>
                      )}

                      {step === 2 && (
                        <fieldset>
                          <legend className="display mb-4 text-2xl">Where would you like to sit?</legend>
                          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup">
                            {SEATING.map((s) => (
                              <button type="button" key={s.id} role="radio" aria-checked={seating === s.id} onClick={() => setSeating(s.id)}
                                className={`rounded-2xl border p-5 text-left transition-colors ${seating === s.id ? "border-kesar bg-kesar/10" : "border-lime/15 hover:border-lime/40"}`}>
                                <span className="display block text-xl">{s.name}</span>
                                <span className="mt-1 block text-sm text-lime/60">{s.note}</span>
                              </button>
                            ))}
                          </div>
                          <p className="mt-4 text-sm text-lime/50">We’ll do our best to seat you there; it isn’t guaranteed at busy times.</p>
                        </fieldset>
                      )}

                      {step === 3 && (
                        <div className="grid gap-5 sm:grid-cols-2">
                          <F label="Name" error={err("name")}><input className="field" autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={!!err("name")} /></F>
                          <F label="Mobile number" error={err("phone")}><input className="field" inputMode="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} aria-invalid={!!err("phone")} /></F>
                          <F label="Email (optional)" error={err("email")} wide><input className="field" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={!!err("email")} /></F>
                          <F label="Occasion or request (optional)" wide><textarea className="field min-h-24" placeholder="Birthday, high chair, wheelchair access…" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></F>
                          <p className="text-sm text-lime/60 sm:col-span-2">{dateLabel}, {time && fmt(time)}, {guests} {guests === 1 ? "guest" : "guests"}, {SEATING.find((s) => s.id === seating)!.name.toLowerCase()}.</p>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>

                <div className="mt-8 flex items-center justify-between gap-4 border-t border-lime/10 pt-6">
                  <button type="button" onClick={() => setStep(Math.max(0, step - 1))} className={`text-sm text-lime/60 hover:text-lime ${step === 0 ? "invisible" : ""}`}>Back</button>
                  {step < 3 ? (
                    <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="btn btn-gold">
                      {step === 1 && !time ? "Choose a time" : "Continue"}
                    </button>
                  ) : (
                    <button type="submit" disabled={busy} className="btn btn-gold">{busy ? "Booking…" : "Book this table"}</button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function F({ label, error, wide, children }: { label: string; error?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="mb-2 block text-sm text-lime/70">{label}</span>
      {children}
      {error && <span className="mt-1.5 block text-sm text-[#f0927e]" role="alert">{error}</span>}
    </label>
  );
}
