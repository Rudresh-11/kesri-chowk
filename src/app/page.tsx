"use client";

import { CartProvider } from "@/lib/cart";
import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import Story from "@/components/Story";
import Menu from "@/components/Menu";
import CartDrawer from "@/components/CartDrawer";
import Reserve from "@/components/Reserve";
import Gallery from "@/components/Gallery";
import Visit, { Footer } from "@/components/Visit";

export default function Home() {
  return (
    <CartProvider>
      <a href="#story" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-kesar focus:px-4 focus:py-2 focus:text-teak">
        Skip to content
      </a>
      <Nav />
      <main>
        <Hero />
        <Story />
        <Menu />
        <Reserve />
        <Gallery />
        <Visit />
      </main>
      <Footer />
      <CartDrawer />
    </CartProvider>
  );
}
