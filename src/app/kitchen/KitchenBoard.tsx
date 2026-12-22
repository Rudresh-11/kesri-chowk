"use client";
import Link from "next/link";
import ManualOrder from "./ManualOrder";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  countServed,
  elapsedLabel,
  fetchOpenOrders,
  minutesSince,
  NEXT_STATUS,
  type KitchenOrder,
  type OpenStatus,
} from "@/lib/kitchen/orders";
import { businessDate } from "@/lib/qr/shared";

type Conn = "connecting" | "live" | "offline";
type Target = "preparing" | "ready" | "served" | "cancelled";

const COLUMNS: { status: OpenStatus; title: string; empty: string; band: string }[] = [
  { status: "new", title: "New", empty: "Nothing waiting. New orders appear here with a sound.", band: "bg-kesar" },
  { status: "preparing", title: "Preparing", empty: "Nothing on the stove.", band: "bg-laterite" },
  { status: "ready", title: "Ready", empty: "Nothing waiting to be served.", band: "bg-cane" },
];

const ACTION: Record<OpenStatus, string> = {
  new: "Start preparing",
  preparing: "Mark ready",
  ready: "Mark served",
};

/** Minutes after which a ticket's timer turns amber, then red. */
const SLOW_AT = 15;
const LATE_AT = 25;
const SAFETY_REFETCH_MS = 60_000;
const FRESH_FOR_MS = 20_000;

export default function KitchenBoard({
  restaurantId,
  restaurantName,
  timezone,
  initialOrders,
  initialServed,
  email,
  isAdmin,
}: {
  restaurantId: string;
  restaurantName: string;
  timezone: string;
  initialOrders: KitchenOrder[];
  initialServed: number;
  email: string | null;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const supabase = useMemo(() => supabaseBrowser(), []);
  const [orders, setOrders] = useState(initialOrders);
  const [served, setServed] = useState(initialServed);
  const [conn, setConn] = useState<Conn>("connecting");
  const [loadFailed, setLoadFailed] = useState(false);
  const [shiftOn, setShiftOn] = useState(false);
  const [soundOk, setSoundOk] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");

  const known = useRef(new Set(initialOrders.map((o) => o.id)));
  const audio = useRef<AudioContext | null>(null);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const loadSeq = useRef(0);

  const ring = useCallback(() => {
    if (audio.current) playChime(audio.current);
  }, []);

  const refetch = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const [list, servedCount] = await Promise.all([
        fetchOpenOrders(supabase, restaurantId),
        countServed(supabase, restaurantId, businessDate(timezone)),
      ]);
      if (seq !== loadSeq.current) return; // a newer load already finished
      const arrived = list.filter((o) => o.status === "new" && !known.current.has(o.id));
      for (const o of list) known.current.add(o.id);
      setOrders(list);
      setServed(servedCount);
      setLoadFailed(false);
      if (arrived.length) {
        ring();
        setAnnounce(arrived.map((o) => `New order ${o.number} for table ${o.tableLabel}.`).join(" "));
        setFresh((s) => new Set([...s, ...arrived.map((o) => o.id)]));
        setTimeout(() => {
          setFresh((s) => {
            const next = new Set(s);
            for (const o of arrived) next.delete(o.id);
            return next;
          });
        }, FRESH_FOR_MS);
      }
    } catch (e) {
      console.error("kitchen refetch failed", e);
      if (seq === loadSeq.current) setLoadFailed(true);
    }
  }, [supabase, restaurantId, timezone, ring]);

  // Realtime, plus refetch on (re)subscribe, on coming back online or to the tab, and every minute.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refetch, 150);
    };

    // The channel joins first; database changes only stream once the server sends a
    // `system` ok. Refetch at both moments so an order placed in between isn't missed.
    const channel = supabase
      .channel(`kitchen:${restaurantId}`, { config: { broadcast: { replication_ready: true } } })
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` }, soon)
      .on("system", {}, (payload: { status?: string }) => {
        if (payload.status === "ok") soon();
        else if (payload.status === "error") setConn("offline");
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConn("live");
          soon();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConn("offline");
        }
      });

    const onOffline = () => setConn("offline");
    const onOnline = () => {
      if (channel.state === "joined") setConn("live");
      soon();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") soon();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const safety = setInterval(refetch, SAFETY_REFETCH_MS);

    const { data: auth } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login?next=/kitchen");
    });

    return () => {
      clearTimeout(timer);
      clearInterval(safety);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      auth.subscription.unsubscribe();
      supabase.removeChannel(channel);
    };
  }, [supabase, restaurantId, refetch, router]);

  // Timers on tickets.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  // Tab title shows how many orders are waiting.
  const newCount = orders.filter((o) => o.status === "new").length;
  useEffect(() => {
    document.title = newCount ? `(${newCount}) Kitchen — Kesari Chowk` : "Kitchen — Kesari Chowk";
  }, [newCount]);

  // Keep the screen awake during the shift; the lock drops when the tab is hidden.
  useEffect(() => {
    if (!shiftOn) return;
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator && document.visibilityState === "visible") {
          wakeLock.current = await navigator.wakeLock.request("screen");
        }
      } catch {
        // Not allowed (battery saver, old browser): the board still works.
      }
    };
    acquire();
    const onVisible = () => document.visibilityState === "visible" && acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      wakeLock.current?.release().catch(() => {});
    };
  }, [shiftOn]);

  async function startShift() {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audio.current = new Ctx();
      await audio.current.resume();
      playChime(audio.current);
      setSoundOk(true);
    } catch {
      audio.current = null;
    }
    setShiftOn(true);
  }

  async function move(order: KitchenOrder, to: Target) {
    setBusy((s) => new Set(s).add(order.id));
    setNotice(null);
    loadSeq.current++; // ignore loads that started before this change
    setOrders((list) =>
      to === "served" || to === "cancelled"
        ? list.filter((o) => o.id !== order.id)
        : list.map((o) => (o.id === order.id ? { ...o, status: to } : o)),
    );

    const { data, error } = await supabase.from("orders").update({ status: to }).eq("id", order.id).select("id");

    setBusy((s) => {
      const next = new Set(s);
      next.delete(order.id);
      return next;
    });
    if (error || !data?.length) {
      setNotice(
        error?.message === "invalid_transition"
          ? `Order ${order.number} was already changed on another screen. The board is up to date.`
          : `Couldn't update order ${order.number}. Check the connection and try again.`,
      );
      // Put the ticket back as it was, then load the truth.
      setOrders((list) => [...list.filter((o) => o.id !== order.id), order].sort(byCreated));
    } else if (to === "served") {
      setServed((n) => n + 1);
    }
    refetch();
  }

  const offline = conn === "offline" || loadFailed;

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-lime/10 px-5 py-3">
        <div className="mr-auto flex items-baseline gap-3">
          <h1 className="display text-3xl">Kitchen</h1>
          <span className="text-lime-dim">{restaurantName}</span>
        </div>
        <ConnectionPill conn={offline ? "offline" : conn} />
        <p className="text-lime-dim">
          <span className="font-semibold text-lime">{served}</span> served today
        </p>
        {shiftOn && (
          <button
            type="button"
            onClick={ring}
            className="h-11 rounded-full border border-lime/25 px-4 text-sm font-semibold hover:border-kesar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar"
          >
            {soundOk ? "Test sound" : "Sound unavailable"}
          </button>
        )}
        <ManualOrder
          onAdded={(n, table) => {
            setNotice(`Order ${n} added for table ${table}.`);
            refetch();
          }}
        />
        {isAdmin && (
          <Link
            href="/admin"
            className="grid h-11 place-items-center rounded-full border border-lime/25 px-4 text-sm font-semibold hover:border-kesar focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar"
          >
            Admin
          </Link>
        )}
        <form action="/auth/signout" method="post">
          <button
            className="h-11 rounded-full px-4 text-sm font-semibold text-lime-dim hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-kesar"
            title={email ?? undefined}
          >
            Sign out
          </button>
        </form>
      </header>

      {offline && (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-laterite px-5 py-3 text-lg font-semibold text-lime">
          <span>Not connected. New orders won&apos;t show up until the connection is back.</span>
          <span className="font-normal opacity-90">Reconnecting…</span>
          <button
            type="button"
            onClick={() => location.reload()}
            className="ml-auto h-11 rounded-full bg-lime px-5 text-base font-bold text-teak focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          >
            Reload
          </button>
        </div>
      )}

      {notice && (
        <div role="status" className="flex items-center gap-4 bg-teak-3 px-5 py-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="ml-auto h-11 px-3 font-semibold text-kesar">
            Dismiss
          </button>
        </div>
      )}

      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      <main className="grid min-h-0 flex-1 snap-x snap-mandatory auto-cols-[minmax(18rem,88vw)] grid-flow-col gap-4 overflow-x-auto p-4 md:snap-none md:auto-cols-auto md:grid-flow-row md:grid-cols-3">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.status);
          return (
            <section key={col.status} aria-labelledby={`col-${col.status}`} className="flex min-h-0 snap-start flex-col rounded-2xl bg-teak-2">
              <h2 id={`col-${col.status}`} className="flex items-center gap-3 px-4 pt-4 pb-3 text-xl font-bold">
                <span aria-hidden className={`h-3 w-3 rounded-full ${col.band}`} />
                {col.title}
                <span className="ml-auto grid h-8 min-w-8 place-items-center rounded-full bg-teak px-2 text-base tabular-nums">{list.length}</span>
              </h2>
              <ol className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4">
                {list.length === 0 && <li className="px-2 pt-6 text-lime-dim">{col.empty}</li>}
                {list.map((o) => (
                  <Ticket
                    key={o.id}
                    order={o}
                    band={col.band}
                    now={now}
                    fresh={fresh.has(o.id)}
                    busy={busy.has(o.id)}
                    onAdvance={() => move(o, NEXT_STATUS[o.status] as Target)}
                    onCancel={o.status === "ready" ? undefined : () => move(o, "cancelled")}
                  />
                ))}
              </ol>
            </section>
          );
        })}
      </main>

      {!shiftOn && <StartShift onStart={startShift} waiting={newCount} isAdmin={isAdmin} />}
    </div>
  );
}

function Ticket({
  order,
  band,
  now,
  fresh,
  busy,
  onAdvance,
  onCancel,
}: {
  order: KitchenOrder;
  band: string;
  now: number;
  fresh: boolean;
  busy: boolean;
  onAdvance: () => void;
  onCancel?: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const mins = minutesSince(order.createdAt, now);
  const timer =
    mins >= LATE_AT ? "bg-laterite text-lime" : mins >= SLOW_AT ? "bg-kesar text-teak" : "bg-teak/10 text-teak";

  return (
    <li className={fresh ? "kot-fresh" : undefined}>
      <article aria-label={`Order ${order.number}, table ${order.tableLabel}`} className="kot relative overflow-hidden rounded-b-xl bg-lime pt-4 text-teak">
        <span aria-hidden className={`absolute inset-y-0 left-0 w-2 ${band}`} />
        <div className="flex items-start gap-3 pr-4 pl-6">
          <div>
            <p className="text-sm font-semibold text-teak/70">Table</p>
            <p className="display -mt-1 text-5xl leading-none">{order.tableLabel}</p>
          </div>
          <div className="ml-auto text-right">
            <p className="text-lg font-bold tabular-nums">No. {order.number}</p>
            <p className={`mt-1 inline-block rounded-full px-3 py-1 text-base font-bold tabular-nums ${timer}`}>
              <time dateTime={order.createdAt}>{elapsedLabel(order.createdAt, now)}</time>
            </p>
          </div>
        </div>

        <ul className="mt-4 space-y-1.5 border-t border-dashed border-teak/30 pt-3 pr-4 pl-6 text-xl">
          {order.items.map((i, n) => (
            <li key={n} className="flex gap-3">
              <span className="w-8 shrink-0 text-right font-bold tabular-nums">{i.quantity}</span>
              <span className="font-medium">{i.name}</span>
            </li>
          ))}
        </ul>

        {order.note && (
          <p className="mx-4 mt-3 ml-6 rounded-lg bg-kesar/35 px-3 py-2 text-lg">
            <span className="font-bold">Note: </span>
            {order.note}
          </p>
        )}

        <div className="mt-4 pr-4 pb-4 pl-6">
          {confirming ? (
            <div className="space-y-2">
              <p className="font-semibold">Cancel order {order.number}? The portions go back on the menu.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCancel}
                  className="h-14 flex-1 rounded-xl bg-laterite text-lg font-bold text-lime focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teak disabled:opacity-60"
                >
                  Yes, cancel it
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="h-14 flex-1 rounded-xl border-2 border-teak/40 text-lg font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teak"
                >
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={onAdvance}
                className="h-16 w-full rounded-xl bg-teak text-xl font-bold text-lime transition-colors hover:bg-teak-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teak disabled:opacity-60"
              >
                {busy ? "Saving…" : ACTION[order.status]}
              </button>
              {onCancel && (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="mt-2 h-11 w-full rounded-xl text-base font-semibold text-teak/70 hover:text-laterite focus-visible:outline-2 focus-visible:outline-teak"
                >
                  Cancel order
                </button>
              )}
            </>
          )}
        </div>
      </article>
    </li>
  );
}

function ConnectionPill({ conn }: { conn: Conn }) {
  const look = {
    live: { dot: "bg-cane", text: "Live" },
    connecting: { dot: "bg-kesar animate-pulse", text: "Connecting…" },
    offline: { dot: "bg-laterite", text: "Offline" },
  }[conn];
  return (
    <p className="flex items-center gap-2 rounded-full bg-teak-2 px-4 py-2 font-semibold" aria-label={`Connection: ${look.text}`}>
      <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${look.dot}`} />
      {look.text}
    </p>
  );
}

function StartShift({ onStart, waiting, isAdmin }: { onStart: () => void; waiting: number; isAdmin: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="shift-title" className="fixed inset-0 z-20 grid place-items-center bg-teak/85 p-6 backdrop-blur-sm">
      <div className="max-w-md text-center">
        <h2 id="shift-title" className="display text-5xl">
          Start the shift
        </h2>
        <p className="mt-4 text-lg leading-relaxed text-lime-dim">
          Tap once so this screen can ring for new orders and stay awake.
          {waiting > 0 && ` ${waiting} ${waiting === 1 ? "order is" : "orders are"} already waiting.`}
        </p>
        <button
          ref={button}
          type="button"
          onClick={onStart}
          className="mt-8 h-20 w-full rounded-full bg-kesar text-2xl font-bold text-teak hover:bg-kesar-soft focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-kesar"
        >
          Start shift
        </button>
        {isAdmin && (
          <Link href="/admin" className="mt-6 inline-block py-2 font-semibold text-lime-dim underline underline-offset-4 hover:text-lime">
            Go to the admin pages instead
          </Link>
        )}
      </div>
    </div>
  );
}

const byCreated = (a: KitchenOrder, b: KitchenOrder) => Date.parse(a.createdAt) - Date.parse(b.createdAt);

/** Two bright bell strikes, repeated once. Generated, so there is no audio file to load. */
function playChime(ctx: AudioContext) {
  const t = ctx.currentTime + 0.02;
  const strikes: [number, number][] = [
    [880, 0],
    [1318.5, 0.16],
    [880, 0.75],
    [1318.5, 0.91],
  ];
  for (const [freq, at] of strikes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t + at);
    gain.gain.exponentialRampToValueAtTime(0.45, t + at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t + at);
    osc.stop(t + at + 1.2);
  }
}
