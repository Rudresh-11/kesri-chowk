import Link from "next/link";
import { adminOrNull } from "@/lib/admin/server";
import { orderUrl, qrSvg, siteOrigin } from "@/lib/admin/qr";
import { addTable, newQrCode, renameTable, setTableActive } from "../../actions";
import { ActionForm, Submit } from "../../ui";
import { danger, field, primary, secondary } from "../../styles";

export default async function TablesPage() {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { data } = await ctx.supabase
    .from("tables")
    .select("id, label, qr_token, is_active")
    .eq("restaurant_id", ctx.staff.restaurantId)
    .order("label");
  const origin = await siteOrigin();
  const tables = await Promise.all(
    (data ?? []).map(async (t) => ({ ...t, url: orderUrl(origin, t.qr_token), svg: await qrSvg(orderUrl(origin, t.qr_token)) })),
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">Tables and QR codes</h1>
          <p className="mt-1 max-w-[65ch] text-lime-dim">
            Each table has its own QR code. Guests scan it to see the menu and order; the kitchen sees the table name.
          </p>
        </div>
        <Link href="/admin/qr-sheet" className={primary}>
          Print QR codes
        </Link>
      </div>

      <ul className="grid gap-4 md:grid-cols-2">
        {tables.map((t) => (
          <li key={t.id} className={`flex gap-5 rounded-2xl p-5 ${t.is_active ? "bg-teak-2" : "border border-dashed border-lime/20"}`}>
            <div
              className={`size-32 shrink-0 overflow-hidden rounded-lg bg-white p-1 ${t.is_active ? "" : "opacity-30"}`}
              role="img"
              aria-label={`QR code for table ${t.label}`}
              dangerouslySetInnerHTML={{ __html: t.svg }}
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <h2 className="display text-3xl">{t.label}</h2>
                <p className={`text-sm font-semibold ${t.is_active ? "text-cane" : "text-[#f0a089]"}`}>
                  {t.is_active ? "Taking orders" : "Switched off: its QR code shows \u201cnot active\u201d"}
                </p>
                <a href={t.url} target="_blank" rel="noreferrer" className="mt-1 block truncate text-sm text-lime-dim underline underline-offset-4 hover:text-lime">
                  Open this table&apos;s menu
                </a>
              </div>
              <ActionForm action={renameTable} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={t.id} />
                <label className="sr-only" htmlFor={`label-${t.id}`}>
                  Name for table {t.label}
                </label>
                <input id={`label-${t.id}`} name="label" defaultValue={t.label} maxLength={40} required className={`${field} w-28`} />
                <Submit className={secondary}>Rename</Submit>
              </ActionForm>
              <div className="flex flex-wrap gap-2">
                <ActionForm action={setTableActive}>
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="active" value={t.is_active ? "false" : "true"} />
                  <Submit className={t.is_active ? danger : secondary}>{t.is_active ? "Switch off" : "Switch on"}</Submit>
                </ActionForm>
                <ActionForm
                  action={newQrCode}
                  confirm={`Make a new QR code for ${t.label}? The printed one on the table stops working straight away.`}
                >
                  <input type="hidden" name="id" value={t.id} />
                  <Submit className={secondary} pendingText="Making…">
                    New QR code
                  </Submit>
                </ActionForm>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <section aria-labelledby="add-table" className="rounded-2xl border border-dashed border-lime/20 p-5">
        <h2 id="add-table" className="text-lg font-bold">
          Add a table
        </h2>
        <ActionForm action={addTable} resetOnSuccess className="mt-3 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="new-table">
            Table name
          </label>
          <input id="new-table" name="label" placeholder="For example, T6 or Courtyard 2" maxLength={40} required className={`${field} w-64`} />
          <Submit>Add table</Submit>
        </ActionForm>
        <p className="mt-3 text-sm text-lime-dim">
          Lost or copied QR code? Use &ldquo;New QR code&rdquo;: the old code stops working and you print the new one.
        </p>
      </section>
    </div>
  );
}
