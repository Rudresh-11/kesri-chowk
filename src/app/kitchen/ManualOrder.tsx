"use client";
import { useMemo, useRef, useState } from "react";
import { addManualOrder, loadManualOrder, type ManualOrderResult, type ManualOrderSetup } from "./actions";
import { formatRupees, MAX_QTY_PER_ITEM, NOTE_MAX_CHARS, orderTotals, type GuestItem } from "@/lib/qr/shared";

type Ready = Extract<ManualOrderSetup, { ok: true }>;

/** "Add order" button + full-height form for counter and phone orders. */
export default function ManualOrder({ onAdded }: { onAdded: (number: number, tableLabel: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [setup, setSetup] = useState<Ready | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tableId, setTableId] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  const [find, setFind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const key = useRef<string>("");

  async function open() {
    setSetup(null);
    setLoadError(null);
    setError(null);
    setCart({});
    setNote("");
    setFind("");
    key.current = crypto.randomUUID();
    dialog.current?.showModal();
    const res = await loadManualOrder();
    if (res.ok) {
      setSetup(res);
      setTableId((t) => (res.tables.some((x) => x.id === t) ? t : ""));
    } else setLoadError(res.error);
  }

  const items = useMemo(() => new Map((setup?.menu.categories ?? []).flatMap((c) => c.items.map((i) => [i.id, i] as const))), [setup]);
  const lines = Object.entries(cart)
    .filter(([id, q]) => q > 0 && items.has(id))
    .map(([id, quantity]) => ({ item: items.get(id)!, quantity }));
  const totals = orderTotals(
    lines.map((l) => ({ pricePaise: l.item.pricePaise, quantity: l.quantity })),
    setup?.menu.gstRateBps ?? 0,
  );
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const max = (i: GuestItem) => Math.min(MAX_QTY_PER_ITEM, i.portionsLeft ?? MAX_QTY_PER_ITEM);
  const setQty = (id: string, q: number) => {
    setCart((c) => ({ ...c, [id]: Math.max(0, q) }));
    setError(null);
  };
  const q = find.trim().toLowerCase();

  async function submit() {
    if (!tableId) return setError("Pick a table.");
    if (!lines.length) return setError("Add at least one dish.");
    setSaving(true);
    setError(null);
    const res: ManualOrderResult = await addManualOrder({
      tableId,
      items: lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
      note: note.trim() || null,
      idempotencyKey: key.current,
    }).catch((): ManualOrderResult => ({ ok: false, code: "network", error: "Not connected. Check the connection and try again." }));
    setSaving(false);
    if (res.ok) {
      dialog.current?.close();
      onAdded(res.number, res.tableLabel);
      return;
    }
    // A rejected order wasn't created, so the next attempt gets a fresh key.
    if (res.code !== "network") key.current = crypto.randomUUID();
    const dish = res.menuItemId ? items.get(res.menuItemId) : undefined;
    if (res.code === "sold_out" && dish) {
      const left = res.portionsLeft ?? 0;
      setCart((c) => ({ ...c, [dish.id]: Math.min(c[dish.id] ?? 0, left) }));
      setError(left > 0 ? `Only ${left} ${dish.name} left. The order now has ${left}; check it and add it again.` : `${dish.name} has just sold out and was taken out of the order.`);
    } else if (res.code === "unavailable" && dish) {
      setCart((c) => ({ ...c, [dish.id]: 0 }));
      setError(`${dish.name} has been taken off the menu and was taken out of the order.`);
    } else setError(res.error);
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="h-11 rounded-full bg-kesar px-5 text-sm font-bold text-teak focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar"
      >
        Add order
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="manual-title"
        className="m-0 ml-auto h-dvh max-h-none w-full max-w-2xl bg-teak-2 p-0 text-lime backdrop:bg-black/70"
      >
        <form
          className="flex h-full flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="flex items-start gap-4 border-b border-lime/10 px-5 py-4">
            <div className="mr-auto">
              <h2 id="manual-title" className="display text-3xl">
                Add an order
              </h2>
              <p className="mt-1 text-lime-dim">For counter or phone orders. It goes on the board like a guest&apos;s order.</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              className="grid size-11 shrink-0 place-items-center rounded-full bg-teak-3 text-xl focus-visible:outline-2 focus-visible:outline-kesar"
            >
              ✕
            </button>
          </div>

          {!setup ? (
            <div className="grid flex-1 place-items-center p-6 text-center">
              {loadError ? (
                <div role="alert" className="space-y-4">
                  <p>{loadError}</p>
                  <button type="button" onClick={open} className="h-11 rounded-full border border-lime/25 px-5 font-semibold">
                    Try again
                  </button>
                </div>
              ) : (
                <p className="text-lime-dim">Loading the menu…</p>
              )}
            </div>
          ) : (
            <>
              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
                {!setup.menu.isAcceptingOrders && (
                  <p role="alert" className="rounded-xl border border-laterite/70 bg-laterite/15 p-4">
                    Ordering is paused, so this order can&apos;t be added. An admin can switch it back on under Admin, Today.
                  </p>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="font-semibold">Table</span>
                    <select
                      value={tableId}
                      onChange={(e) => {
                        setTableId(e.target.value);
                        setError(null);
                      }}
                      className="mt-1 block h-12 w-full rounded-lg border border-lime/20 bg-teak px-3 text-base focus:border-kesar focus-visible:ring-2 focus-visible:ring-kesar/40"
                    >
                      <option value="">Pick a table</option>
                      {setup.tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="font-semibold">Find a dish</span>
                    <input
                      type="search"
                      value={find}
                      onChange={(e) => setFind(e.target.value)}
                      placeholder="Type a name"
                      className="mt-1 block h-12 w-full rounded-lg border border-lime/20 bg-teak px-3 text-base placeholder:text-lime/40 focus:border-kesar focus-visible:ring-2 focus-visible:ring-kesar/40"
                    />
                  </label>
                </div>

                {setup.menu.categories.map((c) => {
                  const shown = c.items.filter((i) => !q || i.name.toLowerCase().includes(q));
                  if (!shown.length) return null;
                  return (
                    <section key={c.id} aria-label={c.name}>
                      <h3 className="mb-1 text-sm font-semibold text-lime-dim">{c.name}</h3>
                      <ul className="divide-y divide-lime/10">
                        {shown.map((i) => {
                          const qty = cart[i.id] ?? 0;
                          const soldOut = i.portionsLeft === 0;
                          return (
                            <li key={i.id} className={`flex min-h-14 items-center gap-3 py-2 ${soldOut ? "opacity-55" : ""}`}>
                              <div className="mr-auto min-w-0">
                                <p className="font-semibold">{i.name}</p>
                                <p className="text-sm text-lime-dim">
                                  {formatRupees(i.pricePaise)}
                                  {soldOut ? ", sold out" : i.portionsLeft !== null ? `, ${i.portionsLeft} left` : ""}
                                </p>
                              </div>
                              {!soldOut && (
                                <div className="flex items-center rounded-full border border-lime/20">
                                  <button
                                    type="button"
                                    onClick={() => setQty(i.id, qty - 1)}
                                    disabled={qty === 0}
                                    aria-label={`One less ${i.name}`}
                                    className="grid size-11 place-items-center text-xl font-bold disabled:opacity-30"
                                  >
                                    −
                                  </button>
                                  <span className="min-w-7 text-center font-bold tabular-nums" aria-label={`${qty} ${i.name}`}>
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setQty(i.id, Math.min(max(i), qty + 1))}
                                    disabled={qty >= max(i)}
                                    aria-label={`One more ${i.name}`}
                                    className="grid size-11 place-items-center text-xl font-bold text-kesar disabled:opacity-30"
                                  >
                                    +
                                  </button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
                {q && !setup.menu.categories.some((c) => c.items.some((i) => i.name.toLowerCase().includes(q))) && (
                  <p className="text-lime-dim">No dish matches &ldquo;{find}&rdquo;.</p>
                )}

                <label className="block">
                  <span className="font-semibold">Note for the kitchen</span> <span className="text-lime-dim">(optional)</span>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={NOTE_MAX_CHARS}
                    rows={2}
                    className="mt-1 block w-full rounded-lg border border-lime/20 bg-teak px-3 py-2 text-base focus:border-kesar focus-visible:ring-2 focus-visible:ring-kesar/40"
                  />
                </label>
              </div>

              <div className="border-t border-lime/10 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {error && (
                  <p role="alert" className="mb-3 rounded-lg bg-laterite/20 px-3 py-2">
                    {error}
                  </p>
                )}
                <div className="flex items-center gap-4">
                  <p className="mr-auto leading-tight">
                    <span className="block font-semibold">
                      {count} {count === 1 ? "dish" : "dishes"}
                      {tableId && `, table ${setup.tables.find((t) => t.id === tableId)?.label}`}
                    </span>
                    <span className="text-sm text-lime-dim">{formatRupees(totals.total)} with GST</span>
                  </p>
                  <button
                    type="submit"
                    disabled={saving || !setup.menu.isAcceptingOrders}
                    className="min-h-12 rounded-full bg-kesar px-7 font-bold text-teak disabled:opacity-50"
                  >
                    {saving ? "Adding…" : "Add to board"}
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      </dialog>
    </>
  );
}
