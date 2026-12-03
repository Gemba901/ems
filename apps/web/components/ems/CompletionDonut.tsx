import { completionTone } from "./lifecycle-record";

const RING = { success: "stroke-success", info: "stroke-info", warning: "stroke-warning", danger: "stroke-danger" } as const;
const SIZES = { sm: { box: 44, stroke: 5, text: "text-caption" }, md: { box: 64, stroke: 6, text: "text-body" } } as const;

/** A completion ring with the percentage in the middle, coloured like the completion badges. */
export function CompletionDonut({ percent, label, size = "sm" }: { percent: number; label: string; size?: keyof typeof SIZES }) {
  const { box, stroke, text } = SIZES[size];
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (box - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: box, height: box }}
      role="img" aria-label={`${label}: ${value}% complete`}>
      <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`} className="-rotate-90" aria-hidden="true">
        <circle cx={box / 2} cy={box / 2} r={radius} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle cx={box / 2} cy={box / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap={value > 0 ? "round" : "butt"}
          className={RING[completionTone(value)]}
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - value / 100)} />
      </svg>
      <span className={`absolute font-semibold tabular-nums ${text}`} aria-hidden="true">{value}%</span>
    </span>
  );
}
