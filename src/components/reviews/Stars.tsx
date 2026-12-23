/* Star rating display. No client code, so server and client pages can both use it. */
import { starsLabel } from "@/lib/site/shared";

const STAR = "M12 2.5l2.94 6.1 6.56.84-4.82 4.6 1.2 6.56L12 17.4l-5.88 3.2 1.2-6.56L2.5 9.44l6.56-.84L12 2.5Z";

export function StarShape({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d={STAR} fill="currentColor" />
    </svg>
  );
}

/** value 0-5, fractions shown as a partly filled star. */
export default function Stars({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <span role="img" aria-label={starsLabel(value)} className="inline-flex items-center gap-0.5">
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className={`relative inline-block ${size}`}>
            <StarShape className={`absolute inset-0 ${size} text-lime/20`} />
            {fill > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <StarShape className={`${size} text-kesar`} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
