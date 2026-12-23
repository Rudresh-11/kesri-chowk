"use server";
/*
  Admin changes. Each action checks the signed-in user is an admin, then writes
  with that user's client, so RLS (admins of this restaurant only) applies too.
*/
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isAdmin, staffForAdmin, type AdminContext } from "@/lib/admin/server";
import { ItemSchema, LeftTodaySchema, NameSchema, TableLabelSchema } from "@/lib/admin/schemas";
import { businessDate } from "@/lib/qr/shared";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string } | null;

type DbError = { code?: string; message?: string } | null;

async function admin(): Promise<AdminContext> {
  const ctx = await staffForAdmin();
  if (!isAdmin(ctx)) throw new Error("Only admins can do this.");
  return ctx;
}

const id = (fd: FormData, key = "id") => z.uuid().parse(fd.get(key));
const str = (fd: FormData, key: string) => String(fd.get(key) ?? "");

function fail(error: DbError, what: string): ActionResult {
  console.error(`admin: ${what} failed`, error);
  if (error?.code === "23505") return { ok: false, error: `${what}: that name is already used.` };
  if (error?.code === "23503") return { ok: false, error: `${what}: it's still in use.` };
  if (error?.code === "23514") return { ok: false, error: `${what}: check the values.` };
  return { ok: false, error: `${what} didn't save. Check the connection and try again.` };
}

function invalid(e: unknown): ActionResult {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check the form." };
  if (e instanceof Error) return { ok: false, error: e.message };
  return { ok: false, error: "Something went wrong." };
}

/** Wraps an action: catches validation errors, refreshes the admin pages and the guest menu. */
function act(run: (ctx: AdminContext, fd: FormData) => Promise<ActionResult>) {
  return async (_prev: ActionResult, fd: FormData): Promise<ActionResult> => {
    let result: ActionResult;
    try {
      result = await run(await admin(), fd);
    } catch (e) {
      // redirect() and notFound() work by throwing: let them through.
      if (e && typeof e === "object" && "digest" in e) throw e;
      return invalid(e);
    }
    if (result?.ok) revalidatePath("/admin", "layout");
    return result;
  };
}

// --- Ordering on/off ------------------------------------------------------------

export const setAccepting = act(async ({ supabase, staff }, fd) => {
  const on = str(fd, "accepting") === "true";
  const { error } = await supabase.from("restaurants").update({ is_accepting_orders: on }).eq("id", staff.restaurantId);
  if (error) return fail(error, "Ordering switch");
  return { ok: true, message: on ? "Guests can order again." : "Ordering is paused. Guests can still see the menu." };
});

// --- Today's portions and availability ------------------------------------------

export const setAvailable = act(async ({ supabase }, fd) => {
  const available = str(fd, "available") === "true";
  const { error } = await supabase.from("menu_items").update({ is_available: available }).eq("id", id(fd));
  if (error) return fail(error, "Availability");
  return { ok: true };
});

export const setLeftToday = act(async ({ supabase, staff }, fd) => {
  const left = LeftTodaySchema.parse(fd.get("left"));
  const { error } = await supabase.from("daily_stock").upsert(
    { restaurant_id: staff.restaurantId, menu_item_id: id(fd), business_date: businessDate(staff.timezone), portions_left: left },
    { onConflict: "menu_item_id,business_date" },
  );
  if (error) return fail(error, "Portions");
  return { ok: true, message: left === 0 ? "Marked sold out for today." : `${left} left today.` };
});

export const resetToday = act(async ({ supabase, staff }, fd) => {
  const { error } = await supabase
    .from("daily_stock")
    .delete()
    .eq("menu_item_id", id(fd))
    .eq("business_date", businessDate(staff.timezone));
  if (error) return fail(error, "Portions");
  return { ok: true };
});

// --- Menu items -----------------------------------------------------------------

export const saveItem = act(async ({ supabase, staff }, fd) => {
  const item = ItemSchema.parse({
    id: str(fd, "id"),
    name: str(fd, "name"),
    description: str(fd, "description"),
    price: str(fd, "price"),
    categoryId: str(fd, "categoryId"),
    dailyPortions: str(fd, "dailyPortions"),
    isAvailable: fd.get("isAvailable") === "on",
    imagePath: str(fd, "imagePath"),
  });
  if (item.imagePath && !item.imagePath.startsWith(`${staff.restaurantId}/`)) {
    return { ok: false, error: "That photo belongs to another restaurant." };
  }
  const row = {
    name: item.name,
    description: item.description,
    price_paise: item.price,
    category_id: item.categoryId,
    daily_portions: item.dailyPortions,
    is_available: item.isAvailable,
    image_path: item.imagePath || null,
  };

  let oldImage: string | null = null;
  if (item.id) {
    const { data: before } = await supabase.from("menu_items").select("image_path").eq("id", item.id).single();
    oldImage = before?.image_path ?? null;
    const { data, error } = await supabase.from("menu_items").update(row).eq("id", item.id).select("id");
    if (error) return fail(error, "Dish");
    if (!data?.length) return { ok: false, error: "That dish no longer exists." };
  } else {
    const { error } = await supabase.from("menu_items").insert({ ...row, restaurant_id: staff.restaurantId });
    if (error) return fail(error, "Dish");
  }
  if (oldImage && oldImage !== row.image_path) await removePhoto(supabase, oldImage);
  revalidatePath("/admin", "layout");
  redirect(`/admin/menu?saved=${encodeURIComponent(item.name)}`);
});

export const deleteItem = act(async ({ supabase }, fd) => {
  const { data, error } = await supabase.from("menu_items").delete().eq("id", id(fd)).select("name, image_path");
  if (error) return fail(error, "Dish");
  const gone = data?.[0];
  if (gone?.image_path) await removePhoto(supabase, gone.image_path);
  revalidatePath("/admin", "layout");
  redirect(`/admin/menu?deleted=${encodeURIComponent(gone?.name ?? "Dish")}`);
});

/** Best effort: the dish is already saved; a leftover file only costs storage. */
async function removePhoto(supabase: AdminContext["supabase"], path: string) {
  const { error } = await supabase.storage.from("menu-images").remove([path]);
  if (error) console.error("admin: old photo not deleted", path, error);
}

// --- Categories -----------------------------------------------------------------

export const addCategory = act(async ({ supabase, staff }, fd) => {
  const name = NameSchema.parse(fd.get("name"));
  const { data: last } = await supabase
    .from("categories")
    .select("sort_order")
    .eq("restaurant_id", staff.restaurantId)
    .order("sort_order", { ascending: false })
    .limit(1);
  const { error } = await supabase
    .from("categories")
    .insert({ restaurant_id: staff.restaurantId, name, sort_order: (last?.[0]?.sort_order ?? 0) + 1 });
  if (error) return fail(error, "Category");
  return { ok: true, message: `Added ${name}.` };
});

export const renameCategory = act(async ({ supabase }, fd) => {
  const name = NameSchema.parse(fd.get("name"));
  const { error } = await supabase.from("categories").update({ name }).eq("id", id(fd));
  if (error) return fail(error, "Category");
  return { ok: true, message: `Renamed to ${name}.` };
});

export const moveCategory = act(async ({ supabase, staff }, fd) => {
  const dir = str(fd, "dir") === "up" ? -1 : 1;
  const { data: cats, error } = await supabase
    .from("categories")
    .select("id, sort_order")
    .eq("restaurant_id", staff.restaurantId)
    .order("sort_order")
    .order("name");
  if (error || !cats) return fail(error, "Category order");
  const at = cats.findIndex((c) => c.id === id(fd));
  const to = at + dir;
  if (at < 0 || to < 0 || to >= cats.length) return { ok: true };
  [cats[at], cats[to]] = [cats[to], cats[at]];
  // Renumber everything so ties from older data can't block a move.
  for (const [i, c] of cats.entries()) {
    if (c.sort_order === i + 1) continue;
    const { error: e } = await supabase.from("categories").update({ sort_order: i + 1 }).eq("id", c.id);
    if (e) return fail(e, "Category order");
  }
  return { ok: true };
});

export const deleteCategory = act(async ({ supabase }, fd) => {
  const { error } = await supabase.from("categories").delete().eq("id", id(fd));
  if (error?.code === "23503") return { ok: false, error: "Move or delete this category's dishes first." };
  if (error) return fail(error, "Category");
  return { ok: true, message: "Category deleted." };
});

// --- Tables and QR codes --------------------------------------------------------

export const addTable = act(async ({ supabase, staff }, fd) => {
  const label = TableLabelSchema.parse(fd.get("label"));
  const { error } = await supabase.from("tables").insert({ restaurant_id: staff.restaurantId, label, is_active: true });
  if (error) return fail(error, "Table");
  return { ok: true, message: `Added table ${label}. Print its QR code from this page.` };
});

export const renameTable = act(async ({ supabase }, fd) => {
  const label = TableLabelSchema.parse(fd.get("label"));
  const { error } = await supabase.from("tables").update({ label }).eq("id", id(fd));
  if (error) return fail(error, "Table");
  return { ok: true, message: `Renamed to ${label}. The QR code stays the same.` };
});

export const setTableActive = act(async ({ supabase }, fd) => {
  const active = str(fd, "active") === "true";
  const { error } = await supabase.from("tables").update({ is_active: active }).eq("id", id(fd));
  if (error) return fail(error, "Table");
  return { ok: true, message: active ? "Table switched on." : "Table switched off. Its QR code no longer takes orders." };
});

export const newQrCode = act(async ({ supabase }, fd) => {
  const { error } = await supabase.rpc("regenerate_qr_token", { p_table_id: id(fd) });
  if (error) return fail(error, "QR code");
  return { ok: true, message: "New QR code made. The old one has stopped working: print and replace it." };
});

// --- Reviews and bookings ---------------------------------------------------------

const REVIEW_STATUS = z.enum(["pending", "published", "hidden"]);
const BOOKING_STATUS = z.enum(["requested", "confirmed", "cancelled"]);

export const setReviewStatus = act(async ({ supabase, staff }, fd) => {
  const status = REVIEW_STATUS.parse(fd.get("status"));
  const { data, error } = await supabase
    .from("reviews")
    .update({ status })
    .eq("id", id(fd))
    .eq("restaurant_id", staff.restaurantId)
    .select("id");
  if (error) return fail(error, "Review");
  if (!data?.length) return { ok: false, error: "That review is gone. Reload the page." };
  // The home page shows published reviews: refresh it now rather than in 2 minutes.
  revalidatePath("/");
  return {
    ok: true,
    message: status === "published" ? "Published. It's on the website now." : status === "hidden" ? "Hidden from the website." : "Moved back to waiting.",
  };
});

export const setBookingStatus = act(async ({ supabase, staff }, fd) => {
  const status = BOOKING_STATUS.parse(fd.get("status"));
  const { data, error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("id", id(fd))
    .eq("restaurant_id", staff.restaurantId)
    .select("id");
  if (error) return fail(error, "Booking");
  if (!data?.length) return { ok: false, error: "That booking is gone. Reload the page." };
  return { ok: true, message: status === "confirmed" ? "Confirmed." : status === "cancelled" ? "Cancelled. The seats are free again." : "Marked as not confirmed yet." };
});

export const setSeatsPerSlot = act(async ({ supabase, staff }, fd) => {
  const seats = z.coerce
    .number({ error: "Enter a number of seats." })
    .int("Enter a whole number.")
    .min(0, "Seats can't be below 0.")
    .max(500, "That's more than 500 seats.")
    .parse(fd.get("seats"));
  const { error } = await supabase.from("restaurants").update({ booking_seats_per_slot: seats }).eq("id", staff.restaurantId);
  if (error) return fail(error, "Seats per time");
  return { ok: true, message: seats === 0 ? "Online booking is closed. Guests are asked to call." : `Up to ${seats} guests can book each time.` };
});
