// Adds a staff account for Kesari Chowk (public sign-up is off).
//
//   node --env-file=.env.local scripts/add-staff.mjs <email> <admin|kitchen>
//
// New accounts get a random password, printed once: hand it over in person.
// For an existing account this only sets the role. Add --reset-password to
// also give it a new password.
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const [email, role, flag] = process.argv.slice(2);
if (!email?.includes("@") || !["admin", "kitchen"].includes(role)) {
  console.error("Usage: node --env-file=.env.local scripts/add-staff.mjs <email> <admin|kitchen> [--reset-password]");
  process.exit(1);
}
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (use --env-file=.env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const fail = (what, error) => {
  console.error(`${what}: ${error.message}`);
  process.exit(1);
};

// One restaurant only: Kesari Chowk.
const { data: restaurants, error: rErr } = await db.from("restaurants").select("id, name");
if (rErr) fail("Couldn't read the restaurant", rErr);
if (restaurants.length !== 1) fail("Expected exactly one restaurant", { message: `found ${restaurants.length}` });
const restaurant = restaurants[0];

const password = randomBytes(12).toString("base64url");
let userId;
let newPassword = null;

const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
if (!created.error) {
  userId = created.data.user.id;
  newPassword = password;
} else if (created.error.code === "email_exists" || /already been registered/i.test(created.error.message)) {
  // Find the existing user (page through; a restaurant has few accounts).
  for (let page = 1; !userId; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("Couldn't look up the account", error);
    userId = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) fail("Account exists but couldn't be found", { message: email });
  if (flag === "--reset-password") {
    const { error } = await db.auth.admin.updateUserById(userId, { password });
    if (error) fail("Couldn't reset the password", error);
    newPassword = password;
  }
} else {
  fail("Couldn't create the account", created.error);
}

const { error: sErr } = await db
  .from("staff")
  .upsert({ restaurant_id: restaurant.id, user_id: userId, role }, { onConflict: "restaurant_id,user_id" });
if (sErr) fail("Couldn't add the staff role", sErr);

console.log(`${email} is now ${role === "admin" ? "an admin" : "kitchen staff"} at ${restaurant.name}.`);
if (newPassword) console.log(`Password: ${newPassword}\nShare it in person; they can't change it themselves yet.`);
