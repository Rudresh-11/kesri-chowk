"use client";

import { useEffect, useState } from "react";
import StarInput from "@/components/reviews/StarInput";
import { REVIEW_MESSAGES } from "@/lib/site/booking";

const KEY = "kc-reviewed-v1";
const reviewed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};

/** "How was your meal?" for a served order. One rating per order; staff approve it before it shows. */
export default function RateMeal({ orderToken }: { orderToken: string }) {
  const [state, setState] = useState<"form" | "sending" | "thanks" | "already">("form");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (reviewed().includes(orderToken)) setState("already");
  }, [orderToken]);

  const remember = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...reviewed(), orderToken].slice(-30)));
    } catch {}
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return setError(REVIEW_MESSAGES.bad_request);
    setError("");
    setState("sending");
    try {
      const r = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderToken, rating, comment, name }),
      });
      const body = await r.json().catch(() => null);
      if (r.ok) {
        remember();
        return setState("thanks");
      }
      if (body?.error?.code === "already_reviewed") {
        remember();
        return setState("already");
      }
      setError(body?.error?.message ?? REVIEW_MESSAGES.server_error);
    } catch {
      setError("Your rating didn't send. Check your connection and try again.");
    }
    setState("form");
  }

  if (state === "thanks" || state === "already") {
    return (
      <section aria-live="polite" className="mt-10 rounded-3xl border border-teak-3 bg-teak-2 p-5">
        <p className="display text-2xl">{state === "thanks" ? "Thank you!" : "You've rated this meal"}</p>
        <p className="mt-1 text-lime-dim">
          {state === "thanks" ? "Your review will appear on our website once the restaurant approves it." : "Thanks for telling us how it was."}
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={send} className="mt-10 rounded-3xl border border-kesar/40 bg-teak-2 p-5" aria-labelledby="rate-title" noValidate>
      <h2 id="rate-title" className="display text-2xl">How was your meal?</h2>
      <p className="mt-1 text-lime-dim">Your rating helps other guests choose. It shows on our website after we check it.</p>
      <div className="mt-4">
        <StarInput value={rating} onChange={(n) => { setRating(n); setError(""); }} />
      </div>
      <label className="mt-4 block">
        <span className="font-semibold">What did you like? <span className="font-normal text-lime-dim">(optional)</span></span>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={500}
          rows={3}
          className="mt-2 w-full rounded-2xl border border-teak-3 bg-teak px-4 py-3 text-base placeholder:text-lime-dim/60 focus:border-kesar focus:outline-none"
          placeholder="The misal was properly spicy…"
        />
      </label>
      <label className="mt-4 block">
        <span className="font-semibold">Your first name <span className="font-normal text-lime-dim">(optional, shown with the review)</span></span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          autoComplete="given-name"
          className="mt-2 min-h-12 w-full rounded-2xl border border-teak-3 bg-teak px-4 text-base focus:border-kesar focus:outline-none"
        />
      </label>
      {error && <p role="alert" className="mt-4 text-[#f0a08b]">{error}</p>}
      <button
        type="submit"
        disabled={state === "sending"}
        className="mt-5 min-h-12 w-full rounded-full bg-kesar font-semibold text-teak disabled:opacity-60"
      >
        {state === "sending" ? "Sending…" : "Send rating"}
      </button>
    </form>
  );
}
