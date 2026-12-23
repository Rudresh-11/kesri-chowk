import Link from "next/link";
import Stars from "@/components/reviews/Stars";
import { adminOrNull } from "@/lib/admin/server";
import { setReviewStatus } from "../../actions";
import { ActionForm, Submit } from "../../ui";
import { danger, primary, secondary } from "../../styles";

const TABS = [
  { id: "pending", label: "Waiting" },
  { id: "published", label: "On the website" },
  { id: "hidden", label: "Hidden" },
] as const;
type Tab = (typeof TABS)[number]["id"];

type Review = {
  id: string;
  rating: number;
  comment: string | null;
  guest_name: string | null;
  order_number: number | null;
  table_label: string | null;
  status: Tab;
  created_at: string;
};

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { show } = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === show) ? (show as Tab) : "pending";

  const { data, error } = await ctx.supabase
    .from("reviews")
    .select("id, rating, comment, guest_name, order_number, table_label, status, created_at")
    .eq("restaurant_id", ctx.staff.restaurantId)
    .order("created_at", { ascending: false })
    .limit(500)
    .returns<Review[]>();

  const all = data ?? [];
  const shown = all.filter((r) => r.status === tab);
  const published = all.filter((r) => r.status === "published");
  const average = published.length ? published.reduce((s, r) => s + r.rating, 0) / published.length : 0;
  const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: ctx.staff.timezone });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display text-4xl">Reviews</h1>
        <p className="mt-1 max-w-[70ch] text-lime-dim">
          Guests can rate their meal on their phone once their order is served. A review shows on the website only after you publish it.
          Publish honest ones, good and bad; hide only spam or abuse.
        </p>
        {published.length > 0 && (
          <p className="mt-3 flex items-center gap-2">
            <Stars value={average} />
            <span className="font-semibold tabular-nums">{(Math.round(average * 10) / 10).toFixed(1)}</span>
            <span className="text-lime-dim">
              from {published.length} on the website
            </span>
          </p>
        )}
      </div>

      {error ? (
        <p role="alert" className="rounded-2xl border border-laterite/70 bg-laterite/15 p-5">
          Reviews aren&apos;t set up in the database yet. Apply the site reviews and bookings migration, then reload.
        </p>
      ) : (
        <>
          <nav aria-label="Review status" className="flex flex-wrap gap-2">
            {TABS.map((t) => {
              const n = all.filter((r) => r.status === t.id).length;
              return (
                <Link
                  key={t.id}
                  href={t.id === "pending" ? "/admin/reviews" : `/admin/reviews?show=${t.id}`}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 font-semibold ${
                    tab === t.id ? "border-kesar bg-kesar text-teak" : "border-lime/20 text-lime-dim hover:text-lime"
                  }`}
                >
                  {t.label}
                  <span className="tabular-nums opacity-80">{n}</span>
                </Link>
              );
            })}
          </nav>

          {shown.length === 0 ? (
            <p className="text-lime-dim">
              {tab === "pending"
                ? "Nothing waiting. New ratings appear here as guests send them."
                : tab === "published"
                  ? "No reviews on the website yet. Publish one from Waiting."
                  : "No hidden reviews."}
            </p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {shown.map((r) => (
                <li key={r.id} className="flex flex-col rounded-2xl bg-teak-2 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <Stars value={r.rating} size="size-5" />
                    <span className="text-sm text-lime-dim">{when.format(new Date(r.created_at))}</span>
                  </div>
                  <p className={`mt-3 leading-relaxed ${r.comment ? "" : "italic text-lime-dim"}`}>{r.comment ?? "No comment, stars only."}</p>
                  <p className="mt-3 text-sm text-lime-dim">
                    {r.guest_name ?? "No name given"}
                    {r.order_number && <> &middot; order {r.order_number}</>}
                    {r.table_label && <>, table {r.table_label}</>}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {r.status !== "published" && (
                      <ActionForm action={setReviewStatus} className="flex flex-wrap gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value="published" />
                        <Submit className={primary} pendingText="Publishing…">Publish</Submit>
                      </ActionForm>
                    )}
                    {r.status !== "hidden" && (
                      <ActionForm action={setReviewStatus} className="flex flex-wrap gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value="hidden" />
                        <Submit className={danger} pendingText="Hiding…">Hide</Submit>
                      </ActionForm>
                    )}
                    {r.status !== "pending" && (
                      <ActionForm action={setReviewStatus} className="flex flex-wrap gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value="pending" />
                        <Submit className={secondary} pendingText="Moving…">Move back to waiting</Submit>
                      </ActionForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
