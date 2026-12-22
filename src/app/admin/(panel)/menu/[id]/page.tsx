import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { adminOrNull } from "@/lib/admin/server";
import ItemForm from "./ItemForm";

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await adminOrNull();
  if (!ctx) return null;
  const { id } = await params;
  const isNew = id === "new";
  if (!isNew && !z.uuid().safeParse(id).success) notFound();
  const { supabase, staff } = ctx;

  const [categories, item] = await Promise.all([
    supabase.from("categories").select("id, name").eq("restaurant_id", staff.restaurantId).order("sort_order").order("name"),
    isNew
      ? Promise.resolve({ data: null })
      : supabase
          .from("menu_items")
          .select("id, name, description, price_paise, category_id, daily_portions, is_available, image_path")
          .eq("id", id)
          .maybeSingle(),
  ]);
  if (!isNew && !item.data) notFound();

  return (
    <div className="max-w-2xl">
      <Link href="/admin/menu" className="font-semibold text-lime-dim hover:text-lime">
        Back to the menu
      </Link>
      <h1 className="display mt-4 text-4xl">{isNew ? "Add a dish" : `Edit ${item.data!.name}`}</h1>
      <ItemForm restaurantId={staff.restaurantId} categories={categories.data ?? []} item={item.data} />
    </div>
  );
}
