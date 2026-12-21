/*
  Mock service layer. Every function here has the shape a real backend call will have,
  so wiring a database / payment gateway later means replacing these bodies only.
*/
import type { Dish } from "@/data/menu";

export type CartLine = { dish: Dish; qty: number };
export type OrderMode = "pickup" | "delivery" | "dinein";
export type PaymentMethod = "upi" | "card" | "cash";

export type OrderRequest = {
  lines: { id: string; qty: number; price: number }[];
  mode: OrderMode;
  customer: { name: string; phone: string; address?: string; table?: string; note?: string };
  payment: PaymentMethod;
};
export type OrderResult = { id: string; etaMinutes: number; total: number; placedAt: string };

export type Slot = { time: string; seatsLeft: number };
export type SeatingPref = "courtyard" | "window" | "hall" | "family";
export type ReservationRequest = {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  guests: number;
  seating: SeatingPref;
  customer: { name: string; phone: string; email?: string; note?: string };
};
export type ReservationResult = { ref: string; status: "confirmed" };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const code = (prefix: string) => prefix + "-" + Math.random().toString(36).slice(2, 6).toUpperCase() + Math.floor(10 + Math.random() * 89);

export const DELIVERY_FEE = 40;
export const GST_RATE = 0.05;

export function totals(lines: CartLine[], mode: OrderMode) {
  const subtotal = lines.reduce((s, l) => s + l.dish.price * l.qty, 0);
  const gst = Math.round(subtotal * GST_RATE);
  const delivery = mode === "delivery" && subtotal > 0 ? DELIVERY_FEE : 0;
  return { subtotal, gst, delivery, total: subtotal + gst + delivery };
}

export async function placeOrder(req: OrderRequest): Promise<OrderResult> {
  await wait(1100);
  const subtotal = req.lines.reduce((s, l) => s + l.price * l.qty, 0);
  const total = subtotal + Math.round(subtotal * GST_RATE) + (req.mode === "delivery" ? DELIVERY_FEE : 0);
  return { id: code("KC"), etaMinutes: req.mode === "delivery" ? 40 : 20, total, placedAt: new Date().toISOString() };
}

const LUNCH = ["12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00"];
const DINNER = ["19:00", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00"];

function seeded(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}

/** Demo availability: stable per date/slot, busier on weekends and at 20:00–21:00. */
export async function getAvailability(date: string, guests: number): Promise<{ lunch: Slot[]; dinner: Slot[] }> {
  await wait(250);
  const day = new Date(date + "T12:00:00").getDay();
  const weekend = day === 0 || day === 6;
  const mk = (t: string): Slot => {
    const peak = t.startsWith("20") || t.startsWith("13");
    const base = Math.floor(seeded(date + t) * 22) - (weekend ? 7 : 0) - (peak ? 6 : 0);
    return { time: t, seatsLeft: Math.max(0, base) };
  };
  const filter = (s: Slot) => ({ ...s, seatsLeft: s.seatsLeft >= guests ? s.seatsLeft : 0 });
  return { lunch: LUNCH.map(mk).map(filter), dinner: DINNER.map(mk).map(filter) };
}

export async function createReservation(req: ReservationRequest): Promise<ReservationResult> {
  void req;
  await wait(1000);
  return { ref: code("TB"), status: "confirmed" };
}
