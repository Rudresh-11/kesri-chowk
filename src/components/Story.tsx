"use client"

import { useEffect, useRef } from "react"
import { useInView } from "@/lib/hooks"

export default function Story() {
  const vidWrap = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const inView = useInView(vidWrap, "100px")
  useEffect(() => {
    const v = video.current
    if (!v) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (inView && !reduce) v.play().catch(() => {})
    else v.pause()
  }, [inView])

  return (
    <section id="story" className="relative py-24 md:py-36" aria-labelledby="story-title">
      <div className="mx-auto grid max-w-[1440px] gap-12 px-5 md:grid-cols-12 md:gap-10 md:px-10">
        <div ref={vidWrap} className="grain overflow-hidden rounded-[28px] md:col-span-7 md:rounded-[40px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="media/thali.jpg"
            alt="The Kesari thali on a brass plate"
            className="aspect-[16/10] h-full w-full object-cover md:aspect-auto"
            loading="lazy"
          />
        </div>
        <div className="flex flex-col justify-center md:col-span-5 md:pl-6">
          <h2 id="story-title" className="display text-[clamp(2.4rem,4.6vw,4.2rem)]">
            A saffron courtyard, open to the sky
          </h2>
          <div className="mt-8 max-w-[52ch] space-y-5 text-[1.05rem] leading-[1.75] text-lime/80">
            <p>
              Kesari is saffron; a chowk is the open courtyard at the heart of an old Maharashtrian home. Kesari Chowk
              is built around one: warm, unhurried, and pure vegetarian from the first chai to the last thali.
            </p>
            <p>
              The hall wraps around a sunken courtyard laid in red terracotta, where two cast-iron urns stand among the
              palms. Teak posts hold the roof, its white scalloped eave framing a square of sky, and every window looks
              out over sugarcane.
            </p>
            <p>
              Travellers stop for misal and cutting chai. Families stay for the thali, with dal, rice and bhakri
              refilled until you wave the server away.
            </p>
          </div>
          <div className="scallop mt-10 w-40" aria-hidden />
        </div>
      </div>
      <div className="mx-auto mt-20 max-w-[1440px] px-5 md:px-10">
        <div className="mx-auto grid max-w-[1100px] grid-cols-2 justify-items-center gap-3 md:grid-cols-3 md:gap-4">
          {[
            { src: "media/real-hall-entry.jpg", cap: "Into the hall" },
            { src: "media/real-courtyard-urn.jpg", cap: "The urns, from the deck" },
            { src: "media/real-window-seats.jpg", cap: "Window tables" },
          ].map((p) => (
            <figure key={p.src} className="group w-full">
              <div className="overflow-hidden rounded-2xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.src}
                  alt={p.cap}
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover saturate-[.9] transition-transform duration-700 group-hover:scale-[1.04]"
                />
              </div>
              <figcaption className="mt-2.5 text-sm text-lime/60">{p.cap}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
