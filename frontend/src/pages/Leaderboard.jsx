import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { RankBadge, RANK_META } from "@/components/Rank";
import { Trophy } from "lucide-react";

const PERIODS = [
  { key: "all", label: "All time" },
  { key: "month", label: "This month" },
  { key: "week", label: "This week" },
];

const RANK_KEYS = Object.keys(RANK_META);

export default function Leaderboard() {
  const { user } = useAuth();
  const [period, setPeriod] = useState("all");
  const [rankFilter, setRankFilter] = useState(null);
  const [rows, setRows] = useState([]);
  const [myRank, setMyRank] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "100", period });
        if (rankFilter) params.set("rank", rankFilter);
        const [{ data: lb }, mr] = await Promise.all([
          api.get(`/leaderboard?${params}`),
          user ? api.get("/me/rank").catch(() => null) : Promise.resolve(null),
        ]);
        setRows(lb);
        if (mr?.data) setMyRank(mr.data);
      } finally {
        setLoading(false);
      }
    })();
  }, [user, period, rankFilter]);

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Trophy size={18} />
          <span className="label-cap">global rankings</span>
        </div>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter">Leaderboard</h1>
        <p className="text-sm text-muted-foreground mt-2 max-w-xl">
          Stay clean and you climb. Slip and you drop. Eight ranks · Iron to Challenger.
        </p>
      </div>

      {/* My rank card */}
      {user && myRank && (
        <section className="blocky bg-card p-5 sm:p-6">
          <div className="label-cap mb-3">your rank</div>
          <div className="flex items-center gap-4 mb-4">
            <RankBadge rankKey={myRank.key} color={myRank.color} division={myRank.division} size="lg" />
            <div className="flex-1">
              <div className="font-display font-extrabold text-2xl sm:text-3xl tracking-tighter" style={{ color: myRank.color }}>
                {myRank.label_full || `${myRank.label} ${myRank.division || ""}`}
              </div>
              <div className="label-cap mt-1">
                {myRank.points} pts · rank #{myRank.position} worldwide
              </div>
            </div>
          </div>
          {myRank.next ? (
            <>
              <div className="flex items-center justify-between text-xs font-mono mb-1.5">
                <span className="text-muted-foreground">→ {myRank.next.label} at {myRank.next.at_points} pts</span>
                <span className="text-muted-foreground">{myRank.to_next} to go</span>
              </div>
              <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{ width: `${myRank.progress_pct}%`, background: myRank.color }}
                />
              </div>
            </>
          ) : (
            <div className="label-cap text-accent">max rank — challenger</div>
          )}
        </section>
      )}

      {/* Filters */}
      <div className="space-y-3">
        <div className="flex gap-1.5 flex-wrap">
          {PERIODS.map((p) => (
            <button
              key={p.key}
              data-testid={`period-${p.key}`}
              onClick={() => setPeriod(p.key)}
              className={`px-4 py-2 rounded-md border text-xs font-mono uppercase tracking-widest transition-colors ${
                period === p.key
                  ? "bg-foreground text-background border-foreground"
                  : "border-border hover:border-foreground"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 flex-wrap items-center">
          <span className="label-cap mr-1">tier:</span>
          <button
            data-testid="rank-filter-all"
            onClick={() => setRankFilter(null)}
            className={`px-3 py-1.5 rounded-md border text-xs font-mono uppercase tracking-wider transition-colors ${
              !rankFilter ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
            }`}
          >
            all
          </button>
          {RANK_KEYS.map((k) => {
            const meta = RANK_META[k];
            const active = rankFilter === k;
            return (
              <button
                key={k}
                data-testid={`rank-filter-${k}`}
                onClick={() => setRankFilter(active ? null : k)}
                className="px-3 py-1.5 rounded-md border text-xs font-mono uppercase tracking-wider transition-colors"
                style={{
                  borderColor: active ? meta.color : "hsl(var(--border))",
                  color: active ? "hsl(var(--background))" : meta.color,
                  background: active ? meta.color : "transparent",
                }}
              >
                {meta.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top players */}
      <section className="blocky bg-card p-3 sm:p-4">
        {loading && <p className="text-center text-muted-foreground py-6">Loading...</p>}
        {!loading && rows.length === 0 && (
          <p className="text-center text-muted-foreground py-6">
            {period === "all" ? "No ranked players yet." : "No points earned in this window yet."}
          </p>
        )}
        <ol className="divide-y divide-border">
          {rows.map((r) => {
            const isMe = user && r.user_id === user.id;
            return (
              <li
                key={r.user_id}
                data-testid={`lb-row-${r.position}`}
                className={`flex items-center gap-3 p-3 ${isMe ? "bg-muted rounded-md" : ""}`}
              >
                <div className="num-display text-lg w-10 text-right tabular-nums text-muted-foreground">
                  {r.position}
                </div>
                <RankBadge rankKey={r.rank_key} color={r.rank_color} division={r.rank_division} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-sm truncate">
                    {r.display_name} {isMe && <span className="label-cap ml-1 text-accent">you</span>}
                  </div>
                  <div className="label-cap">
                    <span style={{ color: r.rank_color }}>{r.rank_label_full || `${r.rank_label} ${r.rank_division || ""}`}</span>
                    {period !== "all" && r.lifetime_points !== r.points && (
                      <span className="text-muted-foreground"> · lifetime {r.lifetime_points.toLocaleString()}</span>
                    )}
                  </div>
                </div>
                <div className="num-display text-base text-foreground tabular-nums">
                  {(r.points >= 0 ? "" : "") + r.points.toLocaleString()}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* How points work */}
      <section className="blocky bg-card p-5 sm:p-6">
        <h3 className="font-display font-extrabold text-xl tracking-tighter mb-3">How points work</h3>
        <ul className="space-y-2 text-sm">
          <ItemRow delta="+100" label="Streak milestone (7 / 30 / 90 / 365 days clean)" />
          <ItemRow delta="+50" label="Sign up bonus" />
          <ItemRow delta="+25" label="Hit your daily step goal" />
          <ItemRow delta="+10" label="Daily check-in (stayed clean)" />
          <ItemRow delta="+5" label="Logged & resisted a craving" />
          <ItemRow delta="-15" label="Check-in (slipped today)" />
          <ItemRow delta="-10" label="Caved on a craving" />
        </ul>
        <p className="label-cap text-muted-foreground mt-4">
          Tracked privately when logged in · guests are not ranked
        </p>
      </section>

      <p className="label-cap text-center text-muted-foreground">
        Eight ranks · {Object.values(RANK_META).map((m) => m.label).join(" · ")}
      </p>

      {!user && (
        <div className="blocky bg-card p-5 text-center">
          <p className="text-sm mb-3">Sign up to start climbing the ranks.</p>
          <Link to="/register" className="inline-block rounded-md bg-foreground text-background hover:bg-foreground/90 px-4 py-2 font-mono text-xs uppercase tracking-widest">
            Create account
          </Link>
        </div>
      )}
    </div>
  );
}

function ItemRow({ delta, label }) {
  const pos = delta.startsWith("+");
  return (
    <li className="flex items-center justify-between gap-3 py-1.5 border-b border-border last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className={`font-mono-strong tabular-nums ${pos ? "text-accent" : "text-destructive"}`}>
        {delta}
      </span>
    </li>
  );
}
