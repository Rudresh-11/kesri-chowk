/** Public URL of a menu photo in the `menu-images` bucket (server or browser). */
export function menuImageUrl(path: string | null) {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/menu-images/${path.split("/").map(encodeURIComponent).join("/")}`;
}
