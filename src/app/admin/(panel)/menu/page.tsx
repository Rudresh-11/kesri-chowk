/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { adminOrNull } from "@/lib/admin/server";
import { menuImageUrl } from "@/lib/qr/images";
import { formatRupees } from "@/lib/qr/shared";
import { addCategory, deleteCategory, moveCategory, renameCategory } from "../../actions";
import { ActionForm, Submit } from "../../ui";
import { danger, field, primary, secondary } from "../../styles";

type Item = {
  id: string;
  name: string;
  category_id: string;
  price_paise: number;
  daily_portions: number | null;
  is_available: boolean;
  image_path: string | null;
};

export default async function MenuPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string }> }) {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { saved, deleted } = await searchParams;
  const { supabase, staff } = ctx;

  const [categories, items] = await Promise.all([
    supabase.from("categories").select("id, name").eq("restaurant_id", staff.restaurantId).order("sort_order").order("name"),
    supabase
      .from("menu_items")
      .select("id, name, category_id, price_paise, daily_portions, is_available, image_path")
      .eq("restaurant_id", staff.restaurantId)
      .order("name")
      .returns<Item[]>(),
  ]);
  const cats = categories.data ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-4xl">Menu</h1>
          <p className="mt-1 text-lime-dim">What guests see when they scan a table&apos;s QR code, in this order.</p>
        </div>
        {cats.length > 0 && (
          <Link href="/admin/menu/new" className={primary}>
            Add a dish
          </Link>
        )}
      </div>

      {(saved || deleted) && (
        <p role="status" className="rounded-xl border border-cane/50 bg-cane/10 px-4 py-3">
          {saved ? `Saved ${saved}.` : `Deleted ${deleted}.`}
        </p>
      )}

      {cats.map((c, index) => {
        const list = (items.data ?? []).filter((i) => i.category_id === c.id);
        return (
          <section key={c.id} aria-labelledby={`cat-${c.id}`} className="rounded-2xl bg-teak-2 p-4 md:p-6">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id={`cat-${c.id}`} className="display mr-auto text-2xl">
                {c.name} <span className="font-sans text-base text-lime-dim">({list.length})</span>
              </h2>
              <div className="flex gap-2">
                {index > 0 && (
                  <ActionForm action={moveCategory} quiet>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="dir" value="up" />
                    <Submit className={secondary} pendingText="Moving…">
                      Move up
                    </Submit>
                  </ActionForm>
                )}
                {index < cats.length - 1 && (
                  <ActionForm action={moveCategory} quiet>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="dir" value="down" />
                    <Submit className={secondary} pendingText="Moving…">
                      Move down
                    </Submit>
                  </ActionForm>
                )}
              </div>
            </div>

            <ul className="mt-4 divide-y divide-lime/10">
              {list.map((i) => (
                <li key={i.id}>
                  <Link
                    href={`/admin/menu/${i.id}`}
                    className="flex items-center gap-4 rounded-lg py-3 hover:bg-teak-3/50 focus-visible:outline-2 focus-visible:outline-kesar"
                  >
                    <span className="size-14 shrink-0 overflow-hidden rounded-lg bg-teak-3">
                      {i.image_path && <img src={menuImageUrl(i.image_path)!} alt="" className="size-full object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block font-semibold ${i.is_available ? "" : "text-lime-dim line-through"}`}>{i.name}</span>
                      <span className="block text-sm text-lime-dim">
                        {i.is_available ? "" : "Hidden. "}
                        {i.daily_portions === null ? "No daily limit" : `${i.daily_portions} a day`}
                      </span>
                    </span>
                    <span className="tabular-nums">{formatRupees(i.price_paise)}</span>
                    <span className="text-sm font-semibold text-kesar">Edit</span>
                  </Link>
                </li>
              ))}
              {list.length === 0 && <li className="py-3 text-lime-dim">No dishes yet.</li>}
            </ul>

            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold text-lime-dim hover:text-lime">Rename or delete {c.name}</summary>
              <div className="mt-3 flex flex-wrap items-start gap-3">
                <ActionForm action={renameCategory} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={c.id} />
                  <label className="sr-only" htmlFor={`rename-${c.id}`}>
                    New name for {c.name}
                  </label>
                  <input id={`rename-${c.id}`} name="name" defaultValue={c.name} maxLength={60} required className={`${field} w-56`} />
                  <Submit className={secondary}>Rename</Submit>
                </ActionForm>
                <ActionForm action={deleteCategory} confirm={`Delete the category ${c.name}?`}>
                  <input type="hidden" name="id" value={c.id} />
                  <Submit className={danger} pendingText="Deleting…">
                    Delete category
                  </Submit>
                </ActionForm>
              </div>
            </details>
          </section>
        );
      })}

      <section aria-labelledby="new-cat" className="rounded-2xl border border-dashed border-lime/20 p-4 md:p-6">
        <h2 id="new-cat" className="text-lg font-bold">
          Add a category
        </h2>
        <ActionForm action={addCategory} resetOnSuccess className="mt-3 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="new-cat-name">
            Category name
          </label>
          <input id="new-cat-name" name="name" placeholder="For example, Sweets" maxLength={60} required className={`${field} w-64`} />
          <Submit>Add category</Submit>
        </ActionForm>
      </section>
    </div>
  );
}
