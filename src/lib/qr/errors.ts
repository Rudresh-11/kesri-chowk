/*
  Maps place_order's stable error codes to HTTP responses for guests.
  Shared so the browser can show the same wording for the same code.
*/

export type OrderErrorCode =
  | "invalid_table"
  | "not_accepting"
  | "rate_limited"
  | "sold_out"
  | "unavailable"
  | "bad_request"
  | "idempotency_conflict"
  | "server_error";

export type OrderErrorBody = {
  error: {
    code: OrderErrorCode;
    message: string;
    /** sold_out / unavailable: the dish concerned */
    menuItemId?: string;
    /** sold_out: portions still left (0 = none) */
    portionsLeft?: number;
  };
};

const MESSAGES: Record<OrderErrorCode, string> = {
  invalid_table: "This QR code is no longer active. Ask a member of staff for the current one.",
  not_accepting: "The kitchen isn't taking orders right now. Ask a member of staff.",
  rate_limited: "This table has placed several orders in the last few minutes. Wait a little, or ask a member of staff.",
  sold_out: "One of your dishes just sold out.",
  unavailable: "One of your dishes is no longer on the menu.",
  bad_request: "Something in this order isn't valid. Check it and try again.",
  idempotency_conflict: "Reload the page and place the order again.",
  server_error: "The order didn't go through. Try again in a moment.",
};

const STATUS: Record<OrderErrorCode, number> = {
  invalid_table: 404,
  not_accepting: 409,
  rate_limited: 429,
  sold_out: 409,
  unavailable: 409,
  bad_request: 400,
  idempotency_conflict: 409,
  server_error: 500,
};

export function orderError(code: OrderErrorCode, extra: Omit<OrderErrorBody["error"], "code" | "message"> = {}, message?: string) {
  return { status: STATUS[code], body: { error: { code, message: message ?? MESSAGES[code], ...extra } } satisfies OrderErrorBody };
}

/** Postgres error from rpc("place_order") -> guest-facing error. */
export function fromPlaceOrderError(err: { message?: string; details?: string | null; hint?: string | null; code?: string }) {
  switch (err.message) {
    case "invalid_table":
    case "not_accepting":
    case "rate_limited":
    case "idempotency_conflict":
      return orderError(err.message);
    case "sold_out": {
      const left = Number.parseInt(err.hint ?? "", 10);
      return orderError("sold_out", { menuItemId: err.details ?? undefined, portionsLeft: Number.isFinite(left) ? left : 0 });
    }
    case "unavailable":
      return orderError("unavailable", { menuItemId: err.details ?? undefined });
    case "bad_items":
    case "bad_request":
      return orderError("bad_request");
    default:
      return orderError("server_error");
  }
}

export const messageFor = (code: OrderErrorCode) => MESSAGES[code];
