"use client";

import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import Story from "@/components/Story";
import Menu from "@/components/Menu";
import MostOrdered from "@/components/MostOrdered";
import Reviews from "@/components/reviews/Reviews";
import Reserve from "@/components/Reserve";
import Gallery from "@/components/Gallery";
import Visit, { Footer } from "@/components/Visit";
import type { SiteData } from "@/lib/site/shared";

export default function HomeView({ site }: { site: SiteData }) {
  return (
    <>
      <a href="#story" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-kesar focus:px-4 focus:py-2 focus:text-teak">
        Skip to content
      </a>
      <Nav />
      <main>
        <Hero />
        <Story />
        <MostOrdered dishes={site.mostServed} />
        <Menu menu={site.menu} />
        <Reviews reviews={site.reviews} />
        <Reserve />
        <Gallery />
        <Visit />
      </main>
      <Footer />
    </>
  );
}
