import React from "react";
import { Award, Lock } from "lucide-react";

const MILESTONES = [
  { days: 1, label: "First Block", color: "achieve-lime" },
  { days: 3, label: "72 Hour Wall", color: "achieve-blue" },
  { days: 7, label: "One Week", color: "achieve-bronze" },
  { days: 14, label: "Fortnight", color: "achieve-silver" },
  { days: 30, label: "Thirty Strong", color: "achieve-gold" },
  { days: 60, label: "Two Moons", color: "achieve-blue" },
  { days: 90, label: "Ninety Day Reset", color: "achieve-silver" },
  { days: 180, label: "Half Year", color: "achieve-gold" },
  { days: 365, label: "One Full Year", color: "achieve-gold" },
];

export default function Achievements({ addiction }) {
  if (!addiction) return null;
  const days = Math.floor((Date.now() - new Date(addiction.quit_date).getTime()) / 86400000);

  const unlockedCount = MILESTONES.filter((m) => days >= m.days).length;

  return (
    <section className="blocky bg-card p-3 sm:p-6">
      <div className="flex items-center gap-1.5 mb-2">
        <Award size={14} className="text-accent" />
        <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter">Achievements</h3>
        <span className="ml-auto label-cap">
          {unlockedCount}/{MILESTONES.length}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1 sm:gap-2">
        {MILESTONES.map((m) => {
          const unlocked = days >= m.days;
          return (
            <div
              key={m.days}
              data-testid={`achievement-${m.days}`}
              className={`rounded-md border p-1.5 sm:p-3 text-center transition-all ${
                unlocked
                  ? `${m.color} border-transparent shadow-sm scale-100`
                  : "border-border text-muted-foreground bg-transparent"
              }`}
            >
              <div className="num-display text-base sm:text-2xl">
                {unlocked ? (
                  <span className={m.days >= 30 ? "text-xs sm:text-lg" : ""}>{m.days}</span>
                ) : (
                  <Lock size={11} className="inline text-muted-foreground/50" />
                )}
              </div>
              <div className="label-cap mt-0.5 leading-tight text-[8px] sm:text-[10px]" style={unlocked ? { color: "inherit", opacity: 0.8 } : undefined}>{m.label}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
