import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RankBadge } from "@/components/Rank";

const REASON_LABELS = {
  checkin_clean: "Daily check-in · clean",
  checkin_slip: "Check-in · slipped",
  craving_resisted: "Craving resisted",
  craving_caved: "Craving · caved",
  step_goal_hit: "Step goal hit",
  streak_milestone_7d: "7-day streak milestone",
  streak_milestone_30d: "30-day streak milestone",
  streak_milestone_90d: "90-day streak milestone",
  streak_milestone_365d: "1-year streak milestone",
};

export default function RankCard() {
  const { user } = useAuth();
  const [rank, setRank] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      try {
        const [r, h] = await Promise.all([
          api.get("/me/rank"),
          api.get("/me/points-history?limit=5"),
        ]);
        setRank(r.data);
        setHistory(h.data);
      } catch {/* ignore */}
    };
    load();
    // re-fetch on visibility change to catch fresh points after actions
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user]);

  // Guest teaser
  if (!user) {
    return (
      <section className="blocky bg-card p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-md border border-border flex items-center justify-center font-mono-strong text-lg text-muted-foreground">?</div>
          <div className="flex-1 min-w-0">
            <div className="font-display font-extrabold text-xl tracking-tighter">Unranked</div>
            <div className="label-cap mt-0.5">Sign up to start climbing · Iron → Challenger</div>
          </div>
          <Link
            to="/register"
            data-testid="rankcard-signup"
            className="rounded-md bg-foreground text-background hover:bg-foreground/90 px-3 py-2 font-mono text-xs uppercase tracking-widest"
          >
            Join ranks
          </Link>
        </div>
      </section>
    );
  }

  if (!rank) return null;

  return (
    <section className="blocky bg-card p-3 sm:p-6">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className="label-cap">your rank</span>
        <Link to="/leaderboard" data-testid="rank-leaderboard-link" className="ml-auto label-cap text-accent underline underline-offset-4">
          leaderboard →
        </Link>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <RankBadge rankKey={rank.key} color={rank.color} division={rank.division} size="lg" />
        <div className="flex-1 min-w-0">
          <div className="font-display font-extrabold text-lg sm:text-3xl tracking-tighter truncate" style={{ color: rank.color }}>
            {rank.label_full || `${rank.label} ${rank.division || ""}`}
          </div>
          <div className="label-cap mt-0">{rank.points.toLocaleString()} pts · #{rank.position}</div>
        </div>
      </div>

      {rank.next && (
        <>
          <div className="flex justify-between text-[10px] sm:text-xs font-mono mb-0.5">
            <span className="text-muted-foreground">→ {rank.next.label}</span>
            <span className="text-muted-foreground">{rank.to_next} to go</span>
          </div>
          <div className="h-1 sm:h-2 w-full bg-muted rounded-full overflow-hidden">
            <div
              className="h-full transition-all"
              style={{ width: `${rank.progress_pct}%`, background: rank.color }}
            />
          </div>
        </>
      )}

      {history.length > 0 && (
        <div className="mt-3 pt-2 border-t border-border">
          <div className="label-cap mb-1">recent</div>
          <ul className="space-y-1">
            {history.map((e) => (
              <li key={e.id} className="flex items-center justify-between text-[11px] sm:text-xs">
                <span className="text-muted-foreground truncate pr-2">
                  {REASON_LABELS[e.reason] || e.reason}
                </span>
                <span className={`font-mono-strong tabular-nums ${e.delta > 0 ? "text-accent" : "text-destructive"}`}>
                  {e.delta > 0 ? `+${e.delta}` : e.delta}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
