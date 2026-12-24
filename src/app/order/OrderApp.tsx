"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { OrderErrorBody } from "@/lib/qr/errors";
import { messageFor } from "@/lib/qr/errors";
import {
  LOW_STOCK_AT, MAX_QTY_PER_ITEM, NOTE_MAX_CHARS, STATUS_POLL_MS,
  formatRate, formatRupees, isFinalStatus, orderTotals,
  type GuestItem, type GuestMenu, type OrderStatus, type OrderView,
} from "@/lib/qr/shared";
import type { MostServedDish, ReviewSummary } from "@/lib/site/shared";
import RateMeal from "./RateMeal";
import AboutUs from "./AboutUs";

/* ----------------------------------------------------------------------------
   Persistence: one record per table, so a refresh keeps the cart, the pending
   idempotency key (a retried order can't be placed twice) and placed orders.
---------------------------------------------------------------------------- */
type PlacedOrder = { publicToken: string; number: number };
type Stored = { v: 1; cart: Record<string, number>; note: string; pendingKey: string | null; orders: PlacedOrder[] };
const EMPTY: Stored = { v: 1, cart: {}, note: "", pendingKey: null, orders: [] };
const storageKey = (tableToken: string) => `kc-table-order:v1:${tableToken}`;

function load(tableToken: string): Stored {
  try {
    const raw = localStorage.getItem(storageKey(tableToken));
    const s = raw ? (JSON.parse(raw) as Stored) : null;
    if (s?.v !== 1 || typeof s.cart !== "object") return EMPTY;
    return { ...EMPTY, ...s, orders: Array.isArray(s.orders) ? s.orders.slice(-10) : [] };
  } catch {
    return EMPTY;
  }
}

/** crypto.randomUUID needs a secure context; phones on a LAN IP may not have one. */
function uuid4() {
  if (typeof crypto.randomUUID === "function" && window.isSecureContext) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const maxFor = (item: GuestItem) => Math.min(MAX_QTY_PER_ITEM, item.portionsLeft ?? MAX_QTY_PER_ITEM);

type View = { kind: "menu" } | { kind: "cart" } | { kind: "track"; publicToken: string };

export default function OrderApp({
  tableToken,
  menu,
  reviews,
  mostServed,
}: {
  tableToken: string;
  menu: GuestMenu;
  reviews: ReviewSummary;
  mostServed: MostServedDish[];
}) {
  const router = useRouter();
  const [stored, setStored] = useState<Stored>(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<View>({ kind: "menu" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderViews, setOrderViews] = useState<Record<string, OrderView>>({});

  useEffect(() => {
    setStored(load(tableToken));
    setHydrated(true);
  }, [tableToken]);
  useEffect(() => {
    if (!hydrated) return;
    try { localStorage.setItem(storageKey(tableToken), JSON.stringify(stored)); } catch {}
  }, [stored, hydrated, tableToken]);

  const itemsById = useMemo(() => {
    const m = new Map<string, GuestItem>();
    for (const c of menu.categories) for (const i of c.items) m.set(i.id, i);
    return m;
  }, [menu]);

  // Keep the cart consistent with the current menu (after a refresh or a sold-out).
  useEffect(() => {
    if (!hydrated) return;
    setStored((s) => {
      let changed = false;
      const cart: Record<string, number> = {};
      for (const [id, qty] of Object.entries(s.cart)) {
        const item = itemsById.get(id);
        const max = item ? maxFor(item) : 0;
        const next = Math.min(qty, max);
        if (next !== qty) changed = true;
        if (next > 0) cart[id] = next;
      }
      return changed ? { ...s, cart } : s;
    });
  }, [itemsById, hydrated]);

  const lines = useMemo(
    () =>
      Object.entries(stored.cart)
        .map(([id, quantity]) => ({ item: itemsById.get(id), quantity }))
        .filter((l): l is { item: GuestItem; quantity: number } => !!l.item && l.quantity > 0),
    [stored.cart, itemsById],
  );
  const count = lines.reduce((s, l) => s + l.quantity, 0);
  const totals = orderTotals(lines.map((l) => ({ pricePaise: l.item.pricePaise, quantity: l.quantity })), menu.gstRateBps);

  const setQty = useCallback((id: string, qty: number) => {
    setError(null);
    setStored((s) => {
      const cart = { ...s.cart };
      if (qty <= 0) delete cart[id];
      else cart[id] = qty;
      return { ...s, cart };
    });
  }, []);

  /* ---- Order status polling (every 5 s while any order is still open) ---- */
  const fetchOrder = useCallback(async (publicToken: string) => {
    const res = await fetch(`/api/orders/${encodeURIComponent(publicToken)}`, { cache: "no-store" });
    if (res.status === 404) {
      setStored((s) => ({ ...s, orders: s.orders.filter((o) => o.publicToken !== publicToken) }));
      return;
    }
    if (!res.ok) return;
    const { order } = (await res.json()) as { order: OrderView };
    setOrderViews((v) => ({ ...v, [publicToken]: order }));
  }, []);

  const orderTokens = stored.orders.map((o) => o.publicToken).join(",");
  const openTokensRef = useRef<string[]>([]);
  openTokensRef.current = stored.orders
    .map((o) => o.publicToken)
    .filter((t) => !orderViews[t] || !isFinalStatus(orderViews[t].status));

  useEffect(() => {
    if (!hydrated || !orderTokens) return;
    let stopped = false;
    const tick = () => {
      if (stopped || document.hidden) return;
      for (const t of openTokensRef.current) fetchOrder(t).catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, STATUS_POLL_MS);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; window.clearInterval(id); document.removeEventListener("visibilitychange", onVisible); };
  }, [hydrated, orderTokens, fetchOrder]);

  /* ---- Place order ---- */
  async function placeOrder() {
    if (submitting || lines.length === 0) return;
    const idempotencyKey = stored.pendingKey ?? uuid4();
    setStored((s) => ({ ...s, pendingKey: idempotencyKey }));
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableToken,
          items: lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
          note: stored.note.trim() || null,
          idempotencyKey,
        }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.order) {
        const placed: PlacedOrder = { publicToken: body.order.publicToken, number: body.order.number };
        setStored((s) => ({
          ...s, cart: {}, note: "", pendingKey: null,
          orders: [...s.orders.filter((o) => o.publicToken !== placed.publicToken), placed].slice(-10),
        }));
        setView({ kind: "track", publicToken: placed.publicToken });
        fetchOrder(placed.publicToken).catch(() => {});
        router.refresh(); // fresh portion counts
        return;
      }
      const err = (body as OrderErrorBody | null)?.error;
      setError(describeError(err, itemsById));
      if (err?.code === "sold_out" || err?.code === "unavailable" || err?.code === "not_accepting") router.refresh();
    } catch {
      setError("The order didn't reach the restaurant. Check your connection and tap Place order again. You won't be charged twice.");
    } finally {
      setSubmitting(false);
    }
  }

  const tracked = view.kind === "track" ? view.publicToken : null;

  return (
    <div className="min-h-dvh pb-32">
      <Header menu={menu} />

      {stored.orders.length > 0 && view.kind !== "track" && (
        <OrdersStrip orders={stored.orders} views={orderViews} onOpen={(t) => setView({ kind: "track", publicToken: t })} />
      )}

      {tracked ? (
        <TrackOrder
          view={orderViews[tracked]}
          number={stored.orders.find((o) => o.publicToken === tracked)?.number}
          onBack={() => setView({ kind: "menu" })}
          publicToken={tracked}
          reviews={reviews}
          mostServed={mostServed}
        />
      ) : (
        <MenuList menu={menu} cart={stored.cart} setQty={setQty} />
      )}

      {view.kind !== "track" && count > 0 && (
        <CartBar count={count} totalPaise={totals.total} onOpen={() => setView({ kind: "cart" })} />
      )}

      {view.kind === "cart" && (
        <CartSheet
          tableLabel={menu.tableLabel}
          lines={lines}
          totals={totals}
          gstRateBps={menu.gstRateBps}
          note={stored.note}
          onNote={(note) => setStored((s) => ({ ...s, note }))}
          setQty={setQty}
          error={error}
          submitting={submitting}
          accepting={menu.isAcceptingOrders}
          onPlace={placeOrder}
          onClose={() => setView({ kind: "menu" })}
        />
      )}
    </div>
  );
}

function describeError(err: OrderErrorBody["error"] | undefined, items: Map<string, GuestItem>) {
  if (!err) return messageFor("server_error");
  const name = err.menuItemId ? items.get(err.menuItemId)?.name : undefined;
  if (err.code === "sold_out" && name) {
    return err.portionsLeft && err.portionsLeft > 0
      ? `Only ${err.portionsLeft} ${name} left, so your order now has ${err.portionsLeft}. Check it and place the order again.`
      : `${name} just sold out and has been taken out of your order. Check it and place the order again.`;
  }
  if (err.code === "unavailable" && name) return `${name} is no longer on the menu and has been taken out of your order. Check it and place the order again.`;
  return err.message || messageFor(err.code);
}

/* ============================================================================
   Pieces
============================================================================ */

function Header({ menu }: { menu: GuestMenu }) {
  return (
    <header className="mx-auto max-w-xl px-5 pt-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="display text-2xl text-kesar">Kesari Chowk</p>
          <p className="mt-2 max-w-[30ch] text-[0.95rem] leading-snug text-lime-dim">
            Order from your table. Pay at the counter when you leave.
          </p>
        </div>
        {/* The brass table token: the one element that carries the moment. */}
        <div
          className="grid size-[4.5rem] shrink-0 place-items-center rounded-full border-2 border-kesar/80 bg-[radial-gradient(circle_at_35%_30%,#f3d18c_0%,#e8b04a_45%,#9a6a1c_100%)] text-teak shadow-[inset_0_-3px_0_rgba(0,0,0,0.25),inset_0_2px_0_rgba(255,255,255,0.35)]"
          aria-label={`Table ${menu.tableLabel}`}
          role="img"
        >
          <span className="text-center leading-none">
            <span className="block text-[0.6rem] font-semibold tracking-wide">Table</span>
            <span className="display block text-2xl">{menu.tableLabel}</span>
          </span>
        </div>
      </div>
      {!menu.isAcceptingOrders && (
        <p role="status" className="mt-5 rounded-lg border border-laterite/60 bg-laterite/15 px-4 py-3 text-[0.95rem]">
          The kitchen isn&apos;t taking orders right now. You can still look at the menu, or ask a member of staff.
        </p>
      )}
    </header>
  );
}

function OrdersStrip({ orders, views, onOpen }: { orders: PlacedOrder[]; views: Record<string, OrderView>; onOpen: (t: string) => void }) {
  return (
    <nav aria-label="Your orders" className="mx-auto mt-5 max-w-xl px-5">
      <ul className="flex flex-wrap gap-2">
        {[...orders].reverse().map((o) => {
          const status = views[o.publicToken]?.status;
          return (
            <li key={o.publicToken}>
              <button
                onClick={() => onOpen(o.publicToken)}
                className="flex min-h-11 items-center gap-2 rounded-full border border-teak-3 bg-teak-2 px-4 text-sm"
              >
                <StatusDot status={status} />
                Order {o.number}
                <span className="text-lime-dim">{status ? STATUS_COPY[status].short : "Checking"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function MenuList({ menu, cart, setQty }: { menu: GuestMenu; cart: Record<string, number>; setQty: (id: string, q: number) => void }) {
  const [active, setActive] = useState(menu.categories[0]?.id);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id.replace("cat-", ""));
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    for (const c of menu.categories) {
      const el = document.getElementById(`cat-${c.id}`);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [menu.categories]);

  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  if (menu.categories.length === 0) {
    return <p className="mx-auto mt-10 max-w-xl px-5 text-lg text-lime-dim">The menu is being updated. Ask a member of staff what&apos;s available.</p>;
  }

  return (
    <>
      <div className="sticky top-0 z-20 mt-5 border-b border-teak-3 bg-teak/95 backdrop-blur">
        <div ref={tabsRef} className="mx-auto flex max-w-xl gap-1 overflow-x-auto px-3 [scrollbar-width:none]" role="tablist" aria-label="Menu sections">
          {menu.categories.map((c) => (
            <button
              key={c.id}
              data-cat={c.id}
              role="tab"
              aria-selected={active === c.id}
              onClick={() => {
                setActive(c.id);
                document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={`min-h-12 shrink-0 border-b-2 px-3 text-[0.95rem] font-semibold transition-colors ${
                active === c.id ? "border-kesar text-lime" : "border-transparent text-lime-dim"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <main className="mx-auto max-w-xl px-5">
        {menu.categories.map((c) => (
          <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-16 pt-8" aria-labelledby={`cat-h-${c.id}`}>
            <h2 id={`cat-h-${c.id}`} className="display text-3xl">{c.name}</h2>
            <ul className="mt-2 divide-y divide-teak-3">
              {c.items.map((item) => (
                <MenuRow key={item.id} item={item} qty={cart[item.id] ?? 0} setQty={setQty} />
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}

function VegMark() {
  return (
    <span role="img" aria-label="Vegetarian" title="Vegetarian" className="mt-1.5 grid size-3.5 shrink-0 place-items-center border-[1.5px] border-[#4caf50]">
      <span className="size-1.5 rounded-full bg-[#4caf50]" />
    </span>
  );
}

function MenuRow({ item, qty, setQty }: { item: GuestItem; qty: number; setQty: (id: string, q: number) => void }) {
  const soldOut = item.portionsLeft === 0;
  const low = !soldOut && item.portionsLeft !== null && item.portionsLeft <= LOW_STOCK_AT;
  const max = maxFor(item);

  return (
    <li className={`flex gap-4 py-5 ${soldOut ? "opacity-55" : ""}`}>
      <VegMark />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[1.05rem] font-semibold leading-snug">{item.name}</h3>
          <p className="shrink-0 tabular-nums">{formatRupees(item.pricePaise)}</p>
        </div>
        {item.description && <p className="mt-1 line-clamp-2 text-[0.92rem] leading-relaxed text-lime-dim">{item.description}</p>}
        <div className="mt-3 flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm">
            {soldOut ? (
              <span className="font-semibold text-[#ec8a6f]">Sold out today</span>
            ) : low ? (
              <span className="font-semibold text-kesar">{item.portionsLeft} left</span>
            ) : null}
          </span>
          {!soldOut &&
            (qty === 0 ? (
              <button
                onClick={() => setQty(item.id, 1)}
                className="min-h-11 rounded-full border border-kesar px-6 font-semibold text-kesar active:bg-kesar active:text-teak"
                aria-label={`Add ${item.name}`}
              >
                Add
              </button>
            ) : (
              <Stepper name={item.name} qty={qty} max={max} onChange={(q) => setQty(item.id, q)} />
            ))}
        </div>
      </div>
      {item.imageUrl && <DishPhoto item={item} src={item.imageUrl} />}
    </li>
  );
}

/** Thumbnail that opens the whole photo (not cropped) in a full-screen viewer. */
function DishPhoto({ item, src }: { item: GuestItem; src: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={`View photo of ${item.name}`}
        className="relative size-20 shrink-0 overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, no optimizer in this app */}
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
        <span aria-hidden className="absolute bottom-1 right-1 grid size-6 place-items-center rounded-full bg-teak/80 text-xs text-lime">
          ⤢
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-label={`Photo of ${item.name}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="photo-viewer m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0 text-lime backdrop:bg-teak"
      >
        <div className="flex h-full flex-col" onClick={(e) => e.target === e.currentTarget && close()}>
          <div className="flex items-start justify-between gap-4 px-5 pt-[max(1rem,env(safe-area-inset-top))]">
            <p className="pt-2 text-lg font-semibold leading-snug">{item.name}</p>
            <button
              type="button"
              onClick={close}
              autoFocus
              aria-label="Close photo"
              className="grid size-11 shrink-0 place-items-center rounded-full bg-teak-2 text-xl focus-visible:outline-2 focus-visible:outline-kesar"
            >
              ✕
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && close()}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase Storage URL, no optimizer in this app */}
            <img src={src} alt={item.name} className="max-h-full max-w-full rounded-xl object-contain" />
          </div>
          {item.description && (
            <p className="mx-auto max-w-xl px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center leading-relaxed text-lime-dim">
              {item.description}
            </p>
          )}
        </div>
      </dialog>
    </>
  );
}

function Stepper({ name, qty, max, onChange }: { name: string; qty: number; max: number; onChange: (q: number) => void }) {
  return (
    <div className="flex items-center rounded-full bg-kesar text-teak">
      <button onClick={() => onChange(qty - 1)} className="grid size-11 place-items-center text-xl font-bold" aria-label={`Remove one ${name}`}>
        −
      </button>
      <span className="min-w-6 text-center font-bold tabular-nums" aria-live="polite" aria-label={`${qty} ${name} in your order`}>
        {qty}
      </span>
      <button
        onClick={() => onChange(qty + 1)}
        disabled={qty >= max}
        className="grid size-11 place-items-center text-xl font-bold disabled:opacity-35"
        aria-label={`Add one more ${name}`}
      >
        +
      </button>
    </div>
  );
}

function CartBar({ count, totalPaise, onOpen }: { count: number; totalPaise: number; onOpen: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-teak-3 bg-teak-2/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-4 px-5 py-3">
        <p className="leading-tight">
          <span className="block font-semibold">{count} {count === 1 ? "dish" : "dishes"}</span>
          <span className="text-sm text-lime-dim">{formatRupees(totalPaise)} with GST</span>
        </p>
        <button onClick={onOpen} className="min-h-12 rounded-full bg-kesar px-7 font-bold text-teak">
          Review order
        </button>
      </div>
    </div>
  );
}

function CartSheet(props: {
  tableLabel: string;
  lines: { item: GuestItem; quantity: number }[];
  totals: { subtotal: number; gst: number; total: number };
  gstRateBps: number;
  note: string;
  onNote: (n: string) => void;
  setQty: (id: string, q: number) => void;
  error: string | null;
  submitting: boolean;
  accepting: boolean;
  onPlace: () => void;
  onClose: () => void;
}) {
  const { lines, totals, onClose } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-3xl bg-teak-2 motion-safe:animate-[sheet-in_220ms_var(--ease-out-soft)]"
      >
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 id="cart-title" ref={headingRef} tabIndex={-1} className="display text-3xl outline-none">
            Your order
          </h2>
          <button onClick={onClose} className="min-h-11 rounded-full px-4 text-lime-dim underline-offset-4 hover:underline">
            Keep browsing
          </button>
        </div>
        <p className="px-5 text-sm text-lime-dim">Table {props.tableLabel}</p>

        <div className="mt-3 flex-1 overflow-y-auto px-5">
          {lines.length === 0 ? (
            <p className="py-8 text-lime-dim">Your order is empty. Add dishes from the menu.</p>
          ) : (
            <ul className="divide-y divide-teak-3">
              {lines.map(({ item, quantity }) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="font-semibold leading-snug">{item.name}</p>
                    <p className="text-sm tabular-nums text-lime-dim">{formatRupees(item.pricePaise * quantity)}</p>
                  </div>
                  <Stepper name={item.name} qty={quantity} max={maxFor(item)} onChange={(q) => props.setQty(item.id, q)} />
                </li>
              ))}
            </ul>
          )}

          <label className="mt-4 block">
            <span className="text-sm font-semibold">Note for the kitchen</span>
            <textarea
              value={props.note}
              onChange={(e) => props.onNote(e.target.value.slice(0, NOTE_MAX_CHARS))}
              maxLength={NOTE_MAX_CHARS}
              rows={2}
              placeholder="Less spicy, no onion, bring the sweet later"
              className="mt-2 w-full resize-none rounded-xl border border-teak-3 bg-teak px-4 py-3 text-base placeholder:text-lime-dim/60 focus:border-kesar"
            />
            <span className="block text-right text-xs text-lime-dim">{props.note.length}/{NOTE_MAX_CHARS}</span>
          </label>

        </div>

        <div className="border-t border-teak-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <dl className="mb-3 space-y-1 text-[0.95rem] tabular-nums">
            <div className="flex justify-between"><dt className="text-lime-dim">Subtotal</dt><dd>{formatRupees(totals.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-lime-dim">GST ({formatRate(props.gstRateBps)})</dt><dd>{formatRupees(totals.gst)}</dd></div>
            <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd>{formatRupees(totals.total)}</dd></div>
          </dl>
          {props.error && (
            <p role="alert" className="mb-3 rounded-lg border border-laterite/60 bg-laterite/15 px-4 py-3 text-[0.95rem]">
              {props.error}
            </p>
          )}
          <button
            onClick={props.onPlace}
            disabled={props.submitting || lines.length === 0 || !props.accepting}
            className="min-h-14 w-full rounded-full bg-kesar text-lg font-bold text-teak disabled:opacity-45"
          >
            {props.submitting ? "Placing order…" : props.accepting ? "Place order" : "Ordering is paused"}
          </button>
          <p className="mt-2 text-center text-sm text-lime-dim">You pay at the counter. Nothing is charged now.</p>
        </div>
      </div>
    </div>
  );
}

const STATUS_COPY: Record<OrderStatus, { short: string; title: string; detail: string }> = {
  new: { short: "Received", title: "Order received", detail: "The kitchen is making it. We'll bring it to your table." },
  // Only orders from before one-step serving can be in these two.
  preparing: { short: "Received", title: "Order received", detail: "The kitchen is making it. We'll bring it to your table." },
  ready: { short: "Received", title: "Order received", detail: "The kitchen is making it. We'll bring it to your table." },
  served: { short: "Served", title: "Served", detail: "Enjoy your meal. Pay at the counter when you leave." },
  cancelled: { short: "Cancelled", title: "Cancelled", detail: "This order was cancelled. Ask a member of staff if you didn't expect this." },
};
const STEPS: OrderStatus[] = ["new", "served"];

function StatusDot({ status }: { status?: OrderStatus }) {
  const color =
    status === "cancelled" ? "bg-laterite" : status === "served" ? "bg-lime-dim" : "bg-kesar";
  return <span aria-hidden className={`size-2 rounded-full ${color}`} />;
}

function TrackOrder({
  view,
  number,
  onBack,
  publicToken,
  reviews,
  mostServed,
}: {
  view?: OrderView;
  number?: number;
  onBack: () => void;
  publicToken: string;
  reviews: ReviewSummary;
  mostServed: MostServedDish[];
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); window.scrollTo({ top: 0 }); }, []);

  const status = view?.status;
  const stepIndex = status === "served" ? 1 : 0;

  return (
    <main className="mx-auto max-w-xl px-5 pt-8">
      <h1 ref={headingRef} tabIndex={-1} className="outline-none">
        <span className="block text-lime-dim">Order</span>
        <span className="display block text-[5.5rem] leading-none text-kesar tabular-nums">{view?.number ?? number ?? ""}</span>
      </h1>

      <div aria-live="polite" className="mt-6">
        {!view ? (
          <p className="text-lg text-lime-dim">Checking with the kitchen…</p>
        ) : status === "cancelled" ? (
          <p className="text-lg">
            <span className="display block text-3xl text-[#ec8a6f]">{STATUS_COPY.cancelled.title}</span>
            <span className="mt-2 block text-lime-dim">{STATUS_COPY.cancelled.detail}</span>
          </p>
        ) : (
          <>
            <p className="display text-3xl">{STATUS_COPY[status!].title}</p>
            <p className="mt-1 text-lg text-lime-dim">{STATUS_COPY[status!].detail}</p>
            <ol className="mt-6 grid grid-cols-2 gap-2" aria-label="Order progress">
              {STEPS.map((s, i) => (
                <li key={s} className="text-center text-xs">
                  <span
                    className={`block h-1.5 rounded-full ${i <= stepIndex ? "bg-kesar" : "bg-teak-3"} ${
                      i === stepIndex && s !== "served" ? "motion-safe:animate-pulse" : ""
                    }`}
                  />
                  <span className={`mt-2 block ${i === stepIndex ? "font-semibold text-lime" : "text-lime-dim"}`}>
                    {STATUS_COPY[s].short}
                    <span className="sr-only">{i < stepIndex ? " (done)" : i === stepIndex ? " (now)" : ""}</span>
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      {view && (
        <section className="mt-10" aria-label="Order details">
          <ul className="divide-y divide-teak-3 border-y border-teak-3">
            {view.items.map((i) => (
              <li key={i.name} className="flex justify-between gap-3 py-3">
                <span>
                  <span className="tabular-nums text-lime-dim">{i.quantity} × </span>
                  {i.name}
                </span>
                <span className="tabular-nums">{formatRupees(i.pricePaise * i.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1.5 tabular-nums">
            <div className="flex justify-between"><dt className="text-lime-dim">Subtotal</dt><dd>{formatRupees(view.subtotalPaise)}</dd></div>
            <div className="flex justify-between"><dt className="text-lime-dim">GST ({formatRate(view.gstRateBps)})</dt><dd>{formatRupees(view.gstPaise)}</dd></div>
            <div className="flex justify-between text-lg font-bold"><dt>To pay at the counter</dt><dd>{formatRupees(view.totalPaise)}</dd></div>
          </dl>
        </section>
      )}

      {status === "served" && <RateMeal key={publicToken} orderToken={publicToken} />}

      <button onClick={onBack} className="mt-10 min-h-12 w-full rounded-full border border-kesar font-semibold text-kesar">
        Order more dishes
      </button>

      <AboutUs reviews={reviews} mostServed={mostServed} />
    </main>
  );
}
