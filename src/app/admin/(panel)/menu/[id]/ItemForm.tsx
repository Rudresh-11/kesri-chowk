"use client";
/* eslint-disable @next/next/no-img-element */
import { useActionState, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { menuImageUrl } from "@/lib/qr/images";
import { deleteItem, saveItem } from "../../../actions";
import { ActionForm, Submit } from "../../../ui";
import { danger, field, primary, secondary } from "../../../styles";

type Item = {
  id: string;
  name: string;
  description: string;
  price_paise: number;
  category_id: string;
  daily_portions: number | null;
  is_available: boolean;
  image_path: string | null;
};

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_BYTES = 2 * 1024 * 1024;

const rupees = (p: number) => `${Math.floor(p / 100)}${p % 100 ? `.${String(p % 100).padStart(2, "0")}` : ""}`;

export default function ItemForm({
  restaurantId,
  categories,
  item,
}: {
  restaurantId: string;
  categories: { id: string; name: string }[];
  item: Item | null;
}) {
  const [state, action, saving] = useActionState(saveItem, null);
  const [imagePath, setImagePath] = useState(item?.image_path ?? "");
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPhotoError(null);
    const ext = TYPES[file.type];
    if (!ext) return setPhotoError("Use a JPEG, PNG or WebP photo.");
    if (file.size > MAX_BYTES) return setPhotoError("That photo is over 2 MB. Use a smaller one.");
    setUploading(true);
    const path = `${restaurantId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabaseBrowser().storage.from("menu-images").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    setUploading(false);
    if (error) return setPhotoError("The photo didn't upload. Check the connection and try again.");
    setImagePath(path);
  }

  const label = "block text-sm font-semibold";
  return (
    <>
      <form action={action} className="mt-8 space-y-6">
        <input type="hidden" name="id" value={item?.id ?? ""} />
        <input type="hidden" name="imagePath" value={imagePath} />

        <label className={label}>
          Name
          <input name="name" required maxLength={80} defaultValue={item?.name} className={`${field} mt-2 w-full`} />
        </label>

        <label className={label}>
          Description <span className="font-normal text-lime-dim">(optional, up to 400 characters)</span>
          <textarea
            name="description"
            maxLength={400}
            rows={3}
            defaultValue={item?.description}
            className={`${field} mt-2 h-auto w-full py-2 leading-relaxed`}
          />
        </label>

        <div className="grid gap-6 sm:grid-cols-2">
          <label className={label}>
            Price in rupees, before GST
            <input
              name="price"
              required
              inputMode="decimal"
              placeholder="180"
              defaultValue={item ? rupees(item.price_paise) : ""}
              className={`${field} mt-2 w-full`}
            />
          </label>
          <label className={label}>
            Category
            <select name="categoryId" required defaultValue={item?.category_id ?? categories[0]?.id} className={`${field} mt-2 w-full`}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className={label}>
          Portions a day <span className="font-normal text-lime-dim">(blank for no limit)</span>
          <input
            name="dailyPortions"
            inputMode="numeric"
            pattern="\d*"
            defaultValue={item?.daily_portions ?? ""}
            className={`${field} mt-2 w-40`}
          />
          <span className="mt-1 block font-normal text-lime-dim">
            A new amount starts tomorrow. To change what&apos;s left today, use the Today page.
          </span>
        </label>

        <label className="flex items-center gap-3 font-semibold">
          <input type="checkbox" name="isAvailable" defaultChecked={item?.is_available ?? true} className="size-5 accent-kesar" />
          Show on the guest menu
        </label>

        <fieldset>
          <legend className={label}>Photo</legend>
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <div className="grid size-28 place-items-center overflow-hidden rounded-xl bg-teak-2 text-sm text-lime-dim">
              {imagePath ? <img src={menuImageUrl(imagePath)!} alt="Dish photo" className="size-full object-cover" /> : "No photo"}
            </div>
            <label className={`${secondary} cursor-pointer`}>
              {uploading ? "Uploading…" : imagePath ? "Change photo" : "Upload photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} disabled={uploading} className="sr-only" />
            </label>
            {imagePath && (
              <button type="button" onClick={() => setImagePath("")} className={secondary}>
                Remove photo
              </button>
            )}
          </div>
          <p className="mt-2 text-sm text-lime-dim">JPEG, PNG or WebP, up to 2 MB.</p>
          {photoError && (
            <p role="alert" className="mt-2 text-sm font-semibold text-[#f0a089]">
              {photoError}
            </p>
          )}
        </fieldset>

        {state && !state.ok && (
          <p role="alert" className="rounded-xl border border-laterite/70 bg-laterite/15 px-4 py-3 font-semibold">
            {state.error}
          </p>
        )}

        <button type="submit" disabled={saving || uploading} className={primary}>
          {saving ? "Saving…" : item ? "Save changes" : "Add dish"}
        </button>
      </form>

      {item && (
        <div className="mt-12 border-t border-lime/10 pt-6">
          <h2 className="font-bold">Delete this dish</h2>
          <p className="mt-1 text-lime-dim">Past orders keep its name and price. To take it off the menu for now, untick &ldquo;Show on the guest menu&rdquo; instead.</p>
          <ActionForm action={deleteItem} confirm={`Delete ${item.name}? This can't be undone.`} className="mt-3">
            <input type="hidden" name="id" value={item.id} />
            <Submit className={danger} pendingText="Deleting…">
              Delete {item.name}
            </Submit>
          </ActionForm>
        </div>
      )}
    </>
  );
}
