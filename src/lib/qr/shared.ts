/*
  QR table ordering: values and types shared by server and browser code.
  Money is always integer paise. Limits mirror public.place_order in the DB.
*/

export const MAX_QTY_PER_ITEM = 20;
export const MAX_LINES_PER_ORDER = 30;
export const NOTE_MAX_CHARS = 300;
export const STATUS_POLL_MS = 5000;
/** Show a "N left" badge at or below this many portions. */
export const LOW_STOCK_AT = 5;

export type GuestItem = {
  id: string;
  name: string;
  description: string;
  pricePaise: number;
  imageUrl: string | null;
  /** null = unlimited today */
  portionsLeft: number | null;
};

export type GuestMenu = {
  tableLabel: string;
  restaurantName: string;
  gstRateBps: number;
  isAcceptingOrders: boolean;
  categories: { id: string; name: string; items: GuestItem[] }[];
};

export type OrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

export type OrderView = {
  publicToken: string;
  number: number;
  status: OrderStatus;
  tableLabel: string;
  items: { name: string; pricePaise: number; quantity: number }[];
  subtotalPaise: number;
  gstRateBps: number;
  gstPaise: number;
  totalPaise: number;
  createdAt: string;
  updatedAt: string;
};

export const isFinalStatus = (s: OrderStatus) => s === "served" || s === "cancelled";

/** Same rounding as the database: half up, integer paise. */
export function gstPaise(subtotalPaise: number, gstRateBps: number) {
  return Math.floor((subtotalPaise * gstRateBps + 5000) / 10000);
}

export function orderTotals(lines: { pricePaise: number; quantity: number }[], gstRateBps: number) {
  const subtotal = lines.reduce((s, l) => s + l.pricePaise * l.quantity, 0);
  const gst = gstPaise(subtotal, gstRateBps);
  return { subtotal, gst, total: subtotal + gst };
}

const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** 71400 -> "₹714", 18050 -> "₹180.50", 12345600 -> "₹1,23,456" */
export function formatRupees(paise: number) {
  const whole = paise % 100 === 0;
  return "₹" + (whole ? rupees.format(paise / 100) : (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}

/** 500 -> "5%", 250 -> "2.5%" */
export function formatRate(bps: number) {
  return `${bps / 100}%`;
}

/** Calendar date (YYYY-MM-DD) in the restaurant's timezone. Mirrors private.business_date. */
export function businessDate(timeZone: string, at: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
