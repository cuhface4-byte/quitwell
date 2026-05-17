import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Trophy, Lock } from "lucide-react";

function formatRemaining(min) {
  if (min < 60) return `${min}m`;
  if (min < 1440) return `${Math.floor(min / 60)}h`;
  return `${Math.floor(min / 1440)}d`;
}

export default function HealthMilestones({ addiction }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!addiction) return;
    api.get(`/health-milestones/${addiction.id}`).then((r) => setData(r.data)).catch(() => {});
  }, [addiction?.id]);

  if (!data) return null;
  const next = data.milestones.find((m) => !m.unlocked);

  return (
    <section className="blocky bg-card p-3 sm:p-6">
      <div className="flex items-center gap-1.5 mb-2">
        <Trophy size={14} />
        <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter">Health timeline</h3>
        <span className="ml-auto label-cap text-[9px] sm:text-[10px]">{data.category}</span>
      </div>
      {next && (
        <div className="rounded-md border border-foreground bg-foreground text-background p-2.5 mb-2.5" data-testid="next-milestone">
          <div className="label-cap text-[9px]" style={{ color: "currentColor", opacity: 0.7 }}>Next in {formatRemaining(next.minutes_until)}</div>
          <div className="font-mono text-xs sm:text-sm mt-0.5">{next.label}</div>
        </div>
      )}
      <ol className="space-y-1.5">
        {data.milestones.map((m, i) => (
          <li
            key={i}
            data-testid={`health-milestone-${i}`}
            className={`rounded-md border p-2.5 sm:p-3 flex items-start gap-2 transition-colors ${
              m.unlocked ? "border-foreground bg-card" : "border-border bg-card"
            }`}
          >
            <div className={m.unlocked ? "text-accent" : "text-muted-foreground"}>
              {m.unlocked ? <Trophy size={13} /> : <Lock size={13} />}
            </div>
            <div className="flex-1">
              <div className="label-cap text-[9px]">
                {m.at_min < 60 ? `${m.at_min}m` : m.at_min < 1440 ? `${Math.floor(m.at_min / 60)}h` : `${Math.floor(m.at_min / 1440)}d`}
              </div>
              <div className={`text-xs sm:text-sm leading-snug mt-0 ${m.unlocked ? "" : "text-muted-foreground"}`}>{m.label}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
