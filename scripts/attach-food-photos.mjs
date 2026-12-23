// Puts the site's food photos on matching dishes of the live menu, so the home
// page and the guest menu show them. Only fills dishes that have no photo yet,
// so it never replaces one an admin uploaded. Safe to run again.
//
//   node --env-file=.env.local scripts/attach-food-photos.mjs [--dry-run]
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Photo -> words a dish name must contain (case-insensitive, "[SAMPLE] " ignored).
const PHOTOS = [
  { file: "thali.jpg", match: ["thali"] },
  { file: "misal.jpg", match: ["misal"] },
  { file: "puran.jpg", match: ["puran"] },
  { file: "paneer.jpg", match: ["paneer"] },
  { file: "biryani.jpg", match: ["biryani"] },
  { file: "chaas.jpg", match: ["chaas", "buttermilk"] },
];

const dry = process.argv.includes("--dry-run");
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (use --env-file=.env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: restaurants, error: rErr } = await db.from("restaurants").select("id, name").order("created_at").limit(1);
if (rErr || !restaurants?.length) {
  console.error("Couldn't read the restaurant:", rErr?.message ?? "none found");
  process.exit(1);
}
const restaurant = restaurants[0];

const { data: dishes, error: dErr } = await db
  .from("menu_items")
  .select("id, name, image_path")
  .eq("restaurant_id", restaurant.id)
  .order("name");
if (dErr) {
  console.error("Couldn't read the menu:", dErr.message);
  process.exit(1);
}

let added = 0;
for (const dish of dishes) {
  const name = dish.name.replace(/^\[SAMPLE\]\s*/i, "").toLowerCase();
  const photo = PHOTOS.find((p) => p.match.some((w) => name.includes(w)));
  if (!photo) continue;
  if (dish.image_path) {
    console.log(`skip  ${dish.name}: already has a photo`);
    continue;
  }
  if (dry) {
    console.log(`would ${dish.name} <- ${photo.file}`);
    continue;
  }
  const path = `${restaurant.id}/${randomUUID()}.jpg`;
  const body = await readFile(new URL(`../public/media/${photo.file}`, import.meta.url));
  const up = await db.storage.from("menu-images").upload(path, body, { contentType: "image/jpeg", cacheControl: "31536000" });
  if (up.error) {
    console.error(`fail  ${dish.name}: upload: ${up.error.message}`);
    continue;
  }
  // Only if it is still empty (an admin may have added one meanwhile).
  const { data: set, error } = await db.from("menu_items").update({ image_path: path }).eq("id", dish.id).is("image_path", null).select("id");
  if (error || !set?.length) {
    await db.storage.from("menu-images").remove([path]);
    console.error(`fail  ${dish.name}: ${error?.message ?? "it got a photo meanwhile"}`);
    continue;
  }
  added++;
  console.log(`added ${dish.name} <- ${photo.file}`);
}
console.log(dry ? "Dry run: nothing changed." : `${added} photo${added === 1 ? "" : "s"} added for ${restaurant.name}.`);
