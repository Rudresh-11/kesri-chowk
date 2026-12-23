// Adds 20 SAMPLE reviews (published, names start with "[SAMPLE]") so the
// Reviews sections can be previewed before real guests have rated anything.
// The website labels them as samples. Remove them all before launch:
//
//   node --env-file=.env.local scripts/sample-reviews.mjs            # add (skips if already there)
//   node --env-file=.env.local scripts/sample-reviews.mjs --remove   # delete every sample review
import { createClient } from "@supabase/supabase-js";

const SAMPLES = [
  [5, "Priya", "The Kolhapuri misal had real heat and the pav was soft. Ordering from the table QR was quick, and the food came in about fifteen minutes."],
  [5, "Rohan", "Came for the thali and stayed an hour in the courtyard. Bharli vangi was the best I've had outside home."],
  [4, "Sneha", "Puran poli with plenty of ghee, just like my aaji makes. Took a little longer on a Sunday afternoon, but worth it."],
  [5, null, "Clean, calm, and pure veg. The masala chaas after a long drive on the highway was perfect."],
  [4, "Amit", "Good paneer butter masala, not too sweet. Would love a slightly bigger portion of rice."],
  [5, "Kavita", "We booked the family table for eight. Staff joined the tables before we arrived and the kids loved the open courtyard."],
  [3, "Nikhil", "Food was tasty but the misal was spicier than I expected. Ask for less tikhat if you're not used to it."],
  [5, "Meera", "The Kesari thali is a proper meal: varan, usal, koshimbir, solkadhi. Refills were offered without asking."],
  [4, null, "Lovely place at sunset. The window tables look straight over the cane fields."],
  [5, "Sachin", "Veg dum biryani was fragrant and not oily. The raita was fresh. Will stop here every time we drive to Kolhapur."],
  [4, "Anjali", "Ordering on my phone was easy and the bill matched exactly at the counter. Mini thali is great value."],
  [5, "Vikram", "Proper Maharashtrian food, done simply and well. The building itself is beautiful."],
  [4, "Pooja", "Solkadhi and puran poli were the highlights. The hall can get a little loud at lunch on weekends."],
  [5, null, "Third visit this month. Consistent every time, and the staff remember our usual order."],
  [3, "Harsh", "Nice ambience. Our second order took a while to arrive, but they apologised and it came hot."],
  [5, "Deepa", "Jain options were available on request and they were careful about it. Very grateful."],
  [4, "Omkar", "Misal pav and chaas for breakfast before the drive: a great start to the day."],
  [5, "Shruti", "Celebrated my mother's birthday here. They brought a small sweet to the table without us asking."],
  [4, "Rahul", "Good food, honest prices, clean washrooms. Parking right at the front is a bonus on the highway."],
  [5, "Leena", "The courtyard at dusk is magical, and the thali was every bit as good as the view."],
];

const remove = process.argv.includes("--remove");
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (use --env-file=.env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: rest, error: rErr } = await db.from("restaurants").select("id, name").order("created_at").limit(1);
if (rErr || !rest?.length) {
  console.error("Couldn't read the restaurant:", rErr?.message ?? "none found");
  process.exit(1);
}
const restaurantId = rest[0].id;

if (remove) {
  const { data, error } = await db.from("reviews").delete().eq("restaurant_id", restaurantId).like("guest_name", "[SAMPLE]%").select("id");
  if (error) {
    console.error("Couldn't remove sample reviews:", error.message);
    process.exit(1);
  }
  console.log(`Removed ${data.length} sample reviews.`);
  process.exit(0);
}

const { count, error: cErr } = await db
  .from("reviews")
  .select("id", { count: "exact", head: true })
  .eq("restaurant_id", restaurantId)
  .like("guest_name", "[SAMPLE]%");
if (cErr) {
  console.error("Couldn't read reviews (is the site_reviews_bookings migration applied?):", cErr.message);
  process.exit(1);
}
if (count) {
  console.log(`${count} sample reviews are already there. Run with --remove first to add them again.`);
  process.exit(0);
}

const day = 24 * 60 * 60 * 1000;
const rows = SAMPLES.map(([rating, name, comment], i) => ({
  restaurant_id: restaurantId,
  rating,
  comment,
  guest_name: `[SAMPLE] ${name ?? "Guest"}`,
  status: "published",
  // Spread over the last ~2 months, newest first.
  created_at: new Date(Date.now() - (i * 3 + 1) * day).toISOString(),
}));
const { error } = await db.from("reviews").insert(rows);
if (error) {
  console.error("Couldn't add sample reviews:", error.message);
  process.exit(1);
}
const avg = rows.reduce((s, r) => s + r.rating, 0) / rows.length;
console.log(`Added ${rows.length} sample reviews (average ${avg.toFixed(1)}). Remove before launch with --remove.`);
