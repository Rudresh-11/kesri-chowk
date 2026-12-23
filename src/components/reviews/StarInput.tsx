"use client";
/* 1-5 star picker built on native radio buttons (arrow keys, screen readers). */
import { StarShape } from "./Stars";

const WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export default function StarInput({ value, onChange, name = "rating" }: { value: number; onChange: (n: number) => void; name?: string }) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-semibold">Your rating</legend>
      <div className="mt-2 flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className="grid size-11 cursor-pointer place-items-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-kesar"
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="sr-only"
              aria-label={`${n} ${n === 1 ? "star" : "stars"}, ${WORDS[n].toLowerCase()}`}
            />
            <StarShape className={`size-8 transition-colors ${n <= value ? "text-kesar" : "text-lime/20"}`} />
          </label>
        ))}
        <span className="ml-2 text-lime-dim" aria-hidden>
          {WORDS[value] ?? ""}
        </span>
      </div>
    </fieldset>
  );
}
