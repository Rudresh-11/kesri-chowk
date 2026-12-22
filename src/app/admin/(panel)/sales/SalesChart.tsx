"use client";
/*
  Collected (with GST) per day: one series, so one colour and no legend.
  Bar colour #c4902f is the brand saffron stepped into the dark-mode lightness
  band (validated against the #2a1c14 card); hover lightens to the brand #e8b04a.
  The "By day" table beside it is the table view.
*/
import { useEffect, useRef, useState } from "react";
import { formatRupees } from "@/lib/qr/shared";

export type ChartDay = { date: string; orders: number; totalPaise: number };

const BAR = "#c4902f";
const BAR_HOVER = "#e8b04a";
const GRID = "#3a281d"; // one step off the card surface
const INK_2 = "#b9ab90"; // secondary text
const INK_1 = "#efe3c8";

const HEIGHT = 240;
const M = { top: 24, right: 8, bottom: 28, left: 56 };

const dayLong = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const dayShort = (iso: string, weekdays: boolean) =>
  new Intl.DateTimeFormat("en-IN", weekdays ? { weekday: "short", timeZone: "UTC" } : { day: "numeric", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** Clean ticks: 0 and steps of 1, 2 or 5 × 10^k rupees. */
function ticks(maxRupees: number) {
  if (maxRupees <= 0) return [0, 100, 200, 300, 400];
  const raw = maxRupees / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const out = [];
  for (let v = 0; v <= maxRupees + step * 0.001; v += step) out.push(v);
  if (out[out.length - 1] < maxRupees) out.push(out[out.length - 1] + step);
  return out;
}

const tickLabel = (rupees: number, compact: boolean) =>
  compact && rupees >= 1000 ? `₹${rupees / 1000}K` : `₹${rupees.toLocaleString("en-IN")}`;

export default function SalesChart({ days, label }: { days: ChartDay[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = days.length;
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = HEIGHT - M.top - M.bottom;
  const band = n ? plotW / n : 0;
  const barW = Math.min(24, Math.max(2, band * 0.62));
  const yTicks = ticks(Math.max(...days.map((d) => d.totalPaise / 100), 0));
  const yMax = yTicks[yTicks.length - 1];
  const compact = yMax >= 10_000;
  const y = (rupees: number) => M.top + plotH - (rupees / yMax) * plotH;
  const weekdays = n <= 7;
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / (weekdays ? 40 : 26)))));
  const best = days.reduce((b, d, i) => (d.totalPaise > (days[b]?.totalPaise ?? -1) ? i : b), 0);

  const tip = active !== null ? days[active] : null;
  const tipX = active !== null ? M.left + band * active + band / 2 : 0;

  return (
    <div ref={box} className="relative" onPointerLeave={() => setActive(null)}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="group" aria-label={`Collected per day, ${label}`} className="block overflow-visible">
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={12} fill={INK_2} className="tabular-nums">
                {tickLabel(t, compact)}
              </text>
            </g>
          ))}

          {days.map((d, i) => {
            const cx = M.left + band * i + band / 2;
            const top = y(d.totalPaise / 100);
            const h = M.top + plotH - top;
            const r = Math.min(4, h, barW / 2);
            const x0 = cx - barW / 2;
            const base = M.top + plotH;
            // Rounded data end, square at the baseline.
            const path = h > 0
              ? `M${x0},${base} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${base} Z`
              : "";
            const name = `${dayLong(d.date)}: ${formatRupees(d.totalPaise)} from ${d.orders} ${d.orders === 1 ? "order" : "orders"}`;
            return (
              <g key={d.date}>
                {path && <path d={path} fill={active === i ? BAR_HOVER : BAR} />}
                {i === best && d.totalPaise > 0 && (
                  <text x={cx} y={top - 6} textAnchor="middle" fontSize={12} fontWeight={600} fill={INK_1} className="tabular-nums">
                    {formatRupees(d.totalPaise)}
                  </text>
                )}
                {i % labelEvery === 0 && (
                  <text x={cx} y={base + 18} textAnchor="middle" fontSize={12} fill={INK_2}>
                    {dayShort(d.date, weekdays)}
                  </text>
                )}
                {/* Hit target: the whole column, not just the painted bar. */}
                <rect
                  x={M.left + band * i}
                  y={M.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  role="img"
                  aria-label={name}
                  className="outline-none focus-visible:stroke-kesar"
                  strokeWidth={2}
                  onPointerMove={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                />
              </g>
            );
          })}
          <line x1={M.left} x2={width - M.right} y1={M.top + plotH} y2={M.top + plotH} stroke={INK_2} strokeOpacity={0.5} strokeWidth={1} shapeRendering="crispEdges" />
        </svg>
      )}

      {tip && (
        // Beside the hovered bar (right of it, or left near the edge), so it never covers it.
        // aria-hidden: each bar's own label already carries the same text.
        <div
          aria-hidden
          className="pointer-events-none absolute z-10 w-44 rounded-lg border border-lime/15 bg-teak px-3 py-2 shadow-lg"
          style={{
            top: M.top,
            left: tipX + barW / 2 + 8 + 176 <= width ? tipX + barW / 2 + 8 : Math.max(0, tipX - barW / 2 - 8 - 176),
          }}
        >
          <p className="font-bold tabular-nums text-lime">{formatRupees(tip.totalPaise)}</p>
          <p className="text-sm text-lime-dim">{dayLong(tip.date)}</p>
          <p className="text-sm text-lime-dim">
            {tip.orders} {tip.orders === 1 ? "order" : "orders"} served
          </p>
        </div>
      )}
    </div>
  );
}
