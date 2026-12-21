import { SITE } from "@/data/site";

/** Stylised location sketch. Swap for an embedded map once the exact address is final. */
function MapSketch() {
  return (
    <svg viewBox="0 0 600 420" className="h-full w-full" role="img" aria-label="Map placeholder: Kesari Chowk on the highway, surrounded by cane fields">
      <defs>
        <pattern id="cane" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(70)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="#8a9b4d" strokeOpacity=".35" strokeWidth="2" />
        </pattern>
      </defs>
      <rect width="600" height="420" fill="#2a1c14" />
      <rect x="0" y="0" width="600" height="230" fill="url(#cane)" />
      <rect x="0" y="300" width="600" height="120" fill="url(#cane)" />
      <path d="M-10 262 C150 250 300 275 610 255" stroke="#3a281d" strokeWidth="46" fill="none" />
      <path d="M-10 262 C150 250 300 275 610 255" stroke="#e8b04a" strokeWidth="2" strokeDasharray="14 12" fill="none" opacity=".7" />
      <rect x="250" y="150" width="96" height="70" rx="4" fill="#a3432c" />
      <rect x="276" y="168" width="44" height="34" fill="#2a1c14" />
      <circle cx="298" cy="135" r="9" fill="#e8b04a" />
      <path d="M298 144 v10" stroke="#e8b04a" strokeWidth="2" />
      <text x="298" y="120" textAnchor="middle" fill="#efe3c8" fontFamily="Tiro Devanagari Marathi, serif" fontSize="22">केसरी चौक</text>
      <text x="20" y="400" fill="#efe3c8" opacity=".5" fontFamily="Manrope Variable, sans-serif" fontSize="13">Map placeholder</text>
    </svg>
  );
}

export default function Visit() {
  return (
    <section id="visit" className="py-24 md:py-36" aria-labelledby="visit-title">
      <div className="mx-auto grid max-w-[1440px] gap-12 px-5 md:px-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <h2 id="visit-title" className="display text-[clamp(2.6rem,5vw,4.6rem)]">Find us on the highway</h2>
          <p className="mt-5 max-w-[40ch] text-lime/70">Look for the palms and the sign. There’s room in the forecourt for cars, buses and trucks.</p>

          <div className="mt-12 grid gap-10 sm:grid-cols-2">
            <div>
              <h3 className="text-sm text-lime/55">Address</h3>
              <address className="display mt-2 text-xl not-italic !leading-[1.3]">{SITE.addressLines.map((l) => (<span key={l} className="block">{l}</span>))}</address>
            </div>
            <div>
              <h3 className="text-sm text-lime/55">Contact</h3>
              <p className="mt-2 space-y-1 text-lg">
                <a className="block hover:text-kesar" href={`tel:${SITE.phone.replace(/\s/g, "")}`}>{SITE.phone}</a>
                <a className="block hover:text-kesar" href={`mailto:${SITE.email}`}>{SITE.email}</a>
              </p>
            </div>
            <div className="sm:col-span-2">
              <h3 className="text-sm text-lime/55">Hours</h3>
              <dl className="mt-3 divide-y divide-lime/10 border-y border-lime/10">
                {SITE.hours.map((h) => (
                  <div key={h.days} className="flex justify-between gap-4 py-3"><dt>{h.days}</dt><dd className="tabular-nums text-lime/80">{h.time}</dd></div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-lime/50">Kitchen closes 30 minutes before we do.</p>
            </div>
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <a className="btn btn-gold" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(SITE.mapsQuery)}`} target="_blank" rel="noreferrer">Get directions</a>
            <a className="btn btn-ghost" href={`tel:${SITE.phone.replace(/\s/g, "")}`}>Call the restaurant</a>
          </div>
        </div>
        <div className="lg:col-span-7">
          <div className="overflow-hidden rounded-[32px] border border-lime/10">
            <MapSketch />
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-lime/10 pt-16">
      <div className="mx-auto max-w-[1440px] px-5 md:px-10">
        <div className="flex flex-col justify-between gap-10 md:flex-row md:items-end">
          <div>
            <p className="display max-w-[24ch] text-2xl text-lime/85">{SITE.tagline}</p>
            <ul className="mt-6 flex flex-wrap gap-6 text-lime/70">
              {SITE.socials.map((s) => (<li key={s.label}><a href={s.href} className="hover:text-kesar">{s.label}</a></li>))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href="#menu" className="btn btn-ghost">Order online</a>
            <a href="#reserve" className="btn btn-gold">Book a table</a>
          </div>
        </div>
        <div className="scallop mt-16 w-full" aria-hidden />
        <p className="mr pointer-events-none select-none pt-6 text-center text-[clamp(5rem,24vw,22rem)] leading-[0.85] text-lime/[0.07]" aria-hidden>केसरी चौक</p>
        <p className="pb-8 text-center text-sm text-lime/45">© {new Date().getFullYear()} Kesari Chowk Pure Veg. Demo site: bookings and orders are not live yet.</p>
      </div>
    </footer>
  );
}
