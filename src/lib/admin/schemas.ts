import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

/** "180", "180.5", "180.50" rupees -> integer paise, without floating point. */
export function rupeesToPaise(input: string): number | null {
  const m = /^(\d{1,5})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

export const PriceSchema = z
  .string()
  .transform((s, ctx) => {
    const paise = rupeesToPaise(s);
    if (paise === null || paise < 1 || paise > 1_000_000) {
      ctx.addIssue({ code: "custom", message: "Enter a price between ₹0.01 and ₹10,000, like 180 or 180.50." });
      return z.NEVER;
    }
    return paise;
  });

/** Blank = no limit. */
export const PortionsSchema = z
  .string()
  .trim()
  .transform((s, ctx) => {
    if (s === "") return null;
    if (!/^\d{1,5}$/.test(s) || Number(s) > 10_000) {
      ctx.addIssue({ code: "custom", message: "Portions must be a whole number from 0 to 10,000, or blank for no limit." });
      return z.NEVER;
    }
    return Number(s);
  });

export const ItemSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  name: text(80).min(1, "Give the dish a name."),
  description: text(400),
  price: PriceSchema,
  categoryId: z.uuid("Pick a category."),
  dailyPortions: PortionsSchema,
  isAvailable: z.boolean(),
  imagePath: z
    .string()
    .max(300)
    .regex(/^$|^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/, "That photo path isn't valid."),
});

export const NameSchema = text(60).min(1, "Enter a name.");
export const TableLabelSchema = text(40).min(1, "Enter a table name, like T6.");
export const LeftTodaySchema = z
  .string()
  .trim()
  .regex(/^\d{1,5}$/, "Enter a whole number.")
  .transform(Number)
  .refine((n) => n <= 10_000, "That's more than 10,000.");
