// LoL-style rank presentation (mirrors backend RANKS)
export const RANK_META = {
  iron:          { label: "Iron",          color: "#6B7280" },
  bronze:        { label: "Bronze",        color: "#A07853" },
  silver:        { label: "Silver",        color: "#9CA3AF" },
  gold:          { label: "Gold",          color: "#D4A24C" },
  platinum:      { label: "Platinum",      color: "#5EC8C8" },
  diamond:       { label: "Diamond",       color: "#7CA8F7" },
  master:        { label: "Master",        color: "#B57DFB" },
  enlightenment: { label: "Enlightenment", color: "#EF4444" },
};

export const RANK_ORDER = [
  "iron", "bronze", "silver", "gold", "platinum", "diamond", "master", "enlightenment",
];

export function RankBadge({ rankKey, color, division, size = "sm", className = "" }) {
  const meta = RANK_META[rankKey] || RANK_META.iron;
  const c = color || meta.color;
  const dims = size === "lg"
    ? "w-14 h-14 text-lg"
    : size === "md"
      ? "w-11 h-11 text-base"
      : "w-9 h-9 text-xs";
  return (
    <span
      className={`rank-aura inline-flex flex-col items-center justify-center rounded-md border font-mono-strong leading-none ${dims} ${className}`}
      style={{ borderColor: c, color: c, background: `${c}14`, boxShadow: `0 0 12px ${c}33, 0 0 4px ${c}22` }}
      aria-label={`${meta.label} ${division || ""}`}
    >
      <span className="font-mono-strong">{division || "·"}</span>
      <span className="text-[8px] uppercase tracking-widest mt-0.5 opacity-80">
        {meta.label.slice(0, size === "lg" ? 12 : size === "md" ? 6 : 3)}
      </span>
    </span>
  );
}
