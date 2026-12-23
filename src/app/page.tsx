import { getSiteData } from "@/lib/site/server";
import HomeView from "./HomeView";

// Rebuilt at most every 2 minutes, so menu, reviews and most-ordered stay fresh
// without a database call on every visit.
export const revalidate = 120;

export default async function Home() {
  return <HomeView site={await getSiteData()} />;
}
