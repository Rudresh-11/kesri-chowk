import { z } from "zod";
import { MAX_LINES_PER_ORDER, MAX_QTY_PER_ITEM, NOTE_MAX_CHARS } from "./shared";

/** QR and order-status tokens: URL-safe base64 from private.new_token(). */
export const TokenSchema = z.string().min(22).max(64).regex(/^[A-Za-z0-9_-]+$/);

/**
 * Body of POST /api/orders. Unknown keys (prices included) are stripped:
 * prices always come from the database.
 */
export const PlaceOrderSchema = z.object({
  tableToken: TokenSchema,
  items: z
    .array(
      z.object({
        menuItemId: z.uuid(),
        quantity: z.int().min(1).max(MAX_QTY_PER_ITEM),
      }),
    )
    .min(1, "Add at least one dish.")
    .max(MAX_LINES_PER_ORDER, `An order can have at most ${MAX_LINES_PER_ORDER} different dishes.`)
    .refine((items) => new Set(items.map((i) => i.menuItemId)).size === items.length, "Each dish can appear only once."),
  note: z.string().trim().max(NOTE_MAX_CHARS).nullish(),
  idempotencyKey: z.uuid(),
});

export type PlaceOrderInput = z.infer<typeof PlaceOrderSchema>;
