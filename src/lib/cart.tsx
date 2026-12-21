"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { MENU, type Dish } from "@/data/menu";
import type { CartLine } from "./api";

type CartCtx = {
  lines: CartLine[];
  count: number;
  qtyOf: (id: string) => number;
  add: (d: Dish) => void;
  setQty: (id: string, qty: number) => void;
  clear: () => void;
  open: boolean;
  setOpen: (v: boolean) => void;
};

const Ctx = createContext<CartCtx | null>(null);
const KEY = "kesari-chowk-cart-v1";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [qty, setQtyMap] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setQtyMap(JSON.parse(raw));
    } catch {}
  }, []);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(qty)); } catch {}
  }, [qty]);

  const setQty = useCallback((id: string, n: number) => {
    setQtyMap((m) => {
      const next = { ...m };
      if (n <= 0) delete next[id];
      else next[id] = Math.min(n, 20);
      return next;
    });
  }, []);
  const add = useCallback((d: Dish) => setQtyMap((m) => ({ ...m, [d.id]: Math.min((m[d.id] ?? 0) + 1, 20) })), []);
  const clear = useCallback(() => setQtyMap({}), []);

  const lines = useMemo(
    () => MENU.filter((d) => qty[d.id]).map((dish) => ({ dish, qty: qty[dish.id] })),
    [qty],
  );
  const value = useMemo<CartCtx>(() => ({
    lines, count: lines.reduce((s, l) => s + l.qty, 0), qtyOf: (id) => qty[id] ?? 0,
    add, setQty, clear, open, setOpen,
  }), [lines, qty, add, setQty, clear, open]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}
