"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SEATING, type SeatingId } from "@/lib/site/shared";
import { BOOKING_MESSAGES, addDays, normalisePhone, slotLabel as fmt, todayIn } from "@/lib/site/booking";
import { SITE } from "@/data/site";

type Slot = { time: string; seatsLeft: number };
const STEPS = ["When", "Time", "Seating", "Details"] as const;

/** The next 14 days in the restaurant's timezone (bookings use its calendar, not the phone's). */
const nextDays = () => {
  const today = todayIn();
  return Array.from({ length: 14 }, (_, i) => addDays(today, i));
};
const dayParts = (iso: string) => {
  const d = new Date(iso + "T12:00:00Z");
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-IN", { timeZone: "UTC", ...o });
  return { weekday: f({ weekday: "short" }), day: d.getUTCDate(), month: f({ month: "short" }), long: f({ weekday: "long", day: "numeric", month: "long" }) };
};

export default function Reserve() {
  // Worked out after mount: the page is cached, so the server's "today" may be stale.
  const [days, setDays] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [date, setDate] = useState("");
  const [guests, setGuests] = useState(2);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotsError, setSlotsError] = useState("");
  const [reload, setReload] = useState(0);
  const [time, setTime] = useState<string | null>(null);
  const [seating, setSeating] = useState<SeatingId>("courtyard");
  const [form, setForm] = useState({ name: "", phone: "", email: "", note: "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState("");
  const [done, setDone] = useState<{ ref: string; phone: string } | null>(null);

  useEffect(() => {
    const d = nextDays();
    setDays(d);
    setDate((cur) => (cur && d.includes(cur) ? cur : d[0]));
  }, [reload]);

  useEffect(() => {
    if (!date) return;
    const ctrl = new AbortController();
    setSlots(null);
    setSlotsError("");
    fetch(`/api/bookings/availability?date=${date}`, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (!r.ok) throw new Error(body?.error?.message ?? BOOKING_MESSAGES.server_error);
        setSlots(body.slots as Slot[]);
      })
      .catch((e: Error) => {
        if (ctrl.signal.aborted) return;
        setSlotsError(e.message === "Failed to fetch" ? "Couldn't check tables. Check your connection." : e.message);
      });
    return () => ctrl.abort();
  }, [date, reload]);

  // Drop a chosen time that no longer fits the party.
  useEffect(() => {
    if (slots && time && !slots.some((s) => s.time === time && s.seatsLeft >= guests)) setTime(null);
  }, [slots, guests, time]);

  const lunch = (slots ?? []).filter((s) => s.time < "17:00");
  const dinner = (slots ?? []).filter((s) => s.time >= "17:00");

  const errors = {
    name: form.name.trim().length < 2 ? "Enter the name for the booking" : "",
    phone: !normalisePhone(form.phone) ? "Enter a 10-digit mobile number" : "",
    email: form.email && !/^\S+@\S+\.\S+$/.test(form.email) ? "Check the email address" : "",
  };
  const err = (k: keyof typeof errors) => (touched ? errors[k] : "");
  const canNext = [!!date, !!time, true, true][step];
  const dateLabel = date ? dayParts(date).long : "";

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setSendError("");
    if (Object.values(errors).some(Boolean) || !time) return;
    setBusy(true);
    try {
      const r = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, slot: time, guests, seating, ...form }),
      });
      const body = await r.json().catch(() => null);
      if (r.ok) {
        setDone({ ref: body.booking.ref, phone: normalisePhone(form.phone)! });
      } else {
        setSendError(body?.error?.message ?? BOOKING_MESSAGES.server_error);
        if (body?.error?.code === "slot_full") {
          setTime(null);
          setStep(1);
          setReload((n) => n + 1);
        }
      }
    } catch {
      setSendError("The booking didn't reach us. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setDone(null); setStep(0); setTime(null); setTouched(false); setSendError(""); setReload((n) => n + 1);
    setForm({ name: "", phone: "", email: "", note: "" });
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

        <div className="min-w-0 lg:col-span-7">
          <div className="rounded-[32px] border border-lime/10 bg-teak-2 p-6 md:p-10">
            {done ? (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-live="polite">
                <div className="grid h-16 w-16 place-items-center rounded-full bg-kesar text-2xl text-teak" aria-hidden>✓</div>
                <p className="display mt-6 text-4xl md:text-5xl">Booking request sent.</p>
                <p className="mt-3 text-lime/75">We&apos;ll call you on {done.phone} to confirm your table.</p>
                <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-lime/10 py-6">
                  <div><dt className="text-sm text-lime/55">Reference</dt><dd className="display mt-1 text-2xl text-kesar">{done.ref}</dd></div>
                  <div><dt className="text-sm text-lime/55">Guests</dt><dd className="display mt-1 text-2xl">{guests}</dd></div>
                  <div><dt className="text-sm text-lime/55">When</dt><dd className="mt-1">{dateLabel}, {fmt(time!)}</dd></div>
                  <div><dt className="text-sm text-lime/55">Seating</dt><dd className="mt-1">{SEATING.find((s) => s.id === seating)!.name}</dd></div>
                </dl>
                <p className="mt-6 text-lime/70">If plans change, call us on {SITE.phone} and give your reference.</p>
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
                          <fieldset className="min-w-0">
                            <legend className="display mb-4 text-2xl">Which day?</legend>
                            <div className="no-scrollbar -mx-1 flex min-h-[94px] gap-2 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(90deg,#000_85%,transparent)]" role="radiogroup" aria-label="Day">
                              {days.map((id) => {
                                const d = dayParts(id);
                                return (
                                  <button type="button" key={id} role="radio" aria-checked={date === id} onClick={() => setDate(id)}
                                    aria-label={d.long}
                                    className="chip flex min-w-[68px] shrink-0 flex-col items-center !rounded-2xl !py-3">
                                    <span className="text-xs opacity-70">{d.weekday}</span>
                                    <span className="display text-2xl leading-tight">{d.day}</span>
                                    <span className="text-xs opacity-70">{d.month}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </fieldset>
                          <fieldset className="min-w-0">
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
                          {slotsError ? (
                            <div role="alert">
                              <p className="text-lime/80">{slotsError}</p>
                              <p className="mt-2 text-lime/60">Or call us on <a className="underline" href={`tel:${SITE.phone.replace(/\s/g, "")}`}>{SITE.phone}</a>.</p>
                              <button type="button" onClick={() => setReload((n) => n + 1)} className="btn btn-ghost mt-4">Try again</button>
                            </div>
                          ) : !slots ? (
                            <p className="text-lime/60" aria-live="polite">Checking tables…</p>
                          ) : !slots.length ? (
                            <p className="text-lime/60">No more bookings today. Pick another day.</p>
                          ) : (
                            ([["Lunch", lunch], ["Dinner", dinner]] as const).filter(([, list]) => list.length).map(([title, list]) => (
                              <fieldset key={title} className="min-w-0">
                                <legend className="display mb-3 text-2xl">{title}</legend>
                                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={title}>
                                  {list.map((s) => {
                                    const fits = s.seatsLeft >= guests;
                                    return (
                                      <button type="button" key={s.time} role="radio" aria-checked={time === s.time} disabled={!fits}
                                        onClick={() => setTime(s.time)} className="chip tabular-nums"
                                        aria-label={`${fmt(s.time)}${fits ? "" : ", fully booked"}`}>
                                        {fmt(s.time)}
                                      </button>
                                    );
                                  })}
                                </div>
                                {list.every((s) => s.seatsLeft < guests) && <p className="mt-2 text-sm text-lime/55">Fully booked. Try another day or fewer guests.</p>}
                              </fieldset>
                            ))
                          )}
                        </div>
                      )}

                      {step === 2 && (
                        <fieldset className="min-w-0">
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

                {sendError && <p role="alert" className="mt-6 rounded-2xl border border-[#f0927e]/40 bg-[#f0927e]/10 p-4 text-[#f6b3a3]">{sendError}</p>}

                <div className="mt-8 flex items-center justify-between gap-4 border-t border-lime/10 pt-6">
                  <button type="button" onClick={() => setStep(Math.max(0, step - 1))} className={`text-sm text-lime/60 hover:text-lime ${step === 0 ? "invisible" : ""}`}>Back</button>
                  {step < 3 ? (
                    <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="btn btn-gold">
                      {step === 1 && !time ? "Choose a time" : "Continue"}
                    </button>
                  ) : (
                    <button type="submit" disabled={busy} className="btn btn-gold">{busy ? "Sending…" : "Send booking request"}</button>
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
