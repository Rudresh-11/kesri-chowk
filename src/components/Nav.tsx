"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useCart } from "@/lib/cart";

const LINKS = [
  { href: "#chowk", label: "The chowk" },
  { href: "#story", label: "Story" },
  { href: "#menu", label: "Menu" },
  { href: "#reserve", label: "Book a table" },
  { href: "#visit", label: "Visit" },
];

export function BagIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
      <path d="M5 8h14l-1.2 12H6.2L5 8Z" strokeLinejoin="round" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </svg>
  );
}

export default function Nav() {
  const { count, setOpen } = useCart();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-colors duration-500 ${scrolled ? "bg-teak/80 backdrop-blur-md" : "bg-transparent"}`}
    >
      <nav className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 md:h-20 md:px-10" aria-label="Main">
        <a href="#top" className="flex items-baseline gap-2.5" aria-label="Kesari Chowk, back to top">
          <span className="mr text-2xl leading-none text-lime md:text-[1.7rem]">केसरी चौक</span>
          <span className="hidden text-sm text-lime-dim sm:inline">Pure veg</span>
        </a>
        <ul className="hidden items-center gap-8 lg:flex">
          {LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="text-[0.95rem] text-lime/80 transition-colors hover:text-kesar">{l.label}</a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setOpen(true)}
            className="relative flex h-11 items-center gap-2 rounded-full border border-lime/25 px-4 text-sm transition-colors hover:border-lime/70"
            aria-label={`Open your order, ${count} item${count === 1 ? "" : "s"}`}
          >
            <BagIcon className="h-5 w-5" />
            <span className="hidden sm:inline">Your order</span>
            <AnimatePresence>
              {count > 0 && (
                <motion.span
                  key={count}
                  initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }}
                  className="grid h-6 min-w-6 place-items-center rounded-full bg-kesar px-1.5 text-xs font-bold text-teak"
                >
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          <button
            className="grid h-11 w-11 place-items-center rounded-full border border-lime/25 lg:hidden"
            onClick={() => setMenu((v) => !v)} aria-expanded={menu} aria-controls="mobile-nav" aria-label="Menu"
          >
            <span className="relative block h-3 w-5">
              <span className={`absolute left-0 h-px w-5 bg-lime transition-transform ${menu ? "top-1.5 rotate-45" : "top-0"}`} />
              <span className={`absolute left-0 h-px w-5 bg-lime transition-transform ${menu ? "top-1.5 -rotate-45" : "top-3"}`} />
            </span>
          </button>
        </div>
      </nav>
      <AnimatePresence>
        {menu && (
          <motion.ul
            id="mobile-nav"
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="mx-4 mb-4 rounded-2xl border border-lime/10 bg-teak-2/95 p-3 backdrop-blur lg:hidden"
          >
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => setMenu(false)} className="display block rounded-xl px-4 py-3 text-2xl hover:bg-lime/5">{l.label}</a>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </header>
  );
}
