import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Award, Lock, Sparkles, Zap, Flame, Crown, Shield, Sword, Footprints, Clipboard, ClipboardCheck, Star, Users, UserPlus, MessageSquare, TrendingUp, Trophy, Book, ChevronDown, Heart } from "lucide-react";
import HealthMilestones from "@/components/HealthMilestones";

const ICON_MAP = {
  footprints: Footprints, flame: Flame, zap: Zap, award: Award, crown: Crown,
  shield: Shield, sword: Sword, clipboard: Clipboard, "clipboard-check": ClipboardCheck,
  star: Star, users: Users, "user-plus": UserPlus, "message-square": MessageSquare,
  "trending-up": TrendingUp, trophy: Trophy, book: Book,
};

/* Color tier per achievement key for visual variety */
const ACHIEVE_COLORS = {
  first_checkin: "achieve-lime", first_resist: "achieve-lime",
  three_day: "achieve-bronze", week_one: "achieve-bronze",
  month_one: "achieve-silver", month_three: "achieve-silver",
  month_six: "achieve-gold", year_one: "achieve-gold",
  social_b: "achieve-blue", friend_add: "achieve-blue",
  comment: "achieve-blue", steps_5k: "achieve-lime",
  steps_10k: "achieve-lime", journal_entry: "achieve-lime",
  mood_log: "achieve-lime",
};
const getColor = (key) => ACHIEVE_COLORS[key] || "achieve-lime";

export default function Badges() {
  const { user } = useAuth();
  const [achievements, setAchievements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addiction, setAddiction] = useState(null);
  const [showHealth, setShowHealth] = useState(false);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    api.get("/me/achievements").then(({ data }) => setAchievements(data)).catch(() => {}).finally(() => setLoading(false));
    api.get("/addictions").then(({ data }) => { if (data.length > 0) setAddiction(data[0]); }).catch(() => {});
  }, [user]);

  const earned = achievements.filter((a) => a.unlocked_at);
  const locked = achievements.filter((a) => !a.unlocked_at);

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter">Badges</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {user ? `${earned.length} / ${achievements.length} unlocked` : "Sign in to track achievements"}
        </p>
      </div>

      {loading && <p className="label-cap">Loading...</p>}

      {!user && (
        <p className="text-muted-foreground text-center py-10">Sign in to earn badges.</p>
      )}

      {user && !loading && earned.length > 0 && (
        <section>
          <h3 className="font-display font-extrabold text-xl tracking-tighter mb-3 flex items-center gap-2">
            <Sparkles size={18} className="text-accent" /> Earned
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {earned.map((a) => {
              const Icon = ICON_MAP[a.icon] || Award;
              const colorClass = getColor(a.key);
              return (
                <div key={a.key} className="blocky bg-card p-4 text-center relative group">
                  <div className={`inline-flex items-center justify-center w-12 h-12 rounded-full mb-2 ring-2 ring-offset-2 ring-offset-card ${colorClass}`}>
                    <Icon size={22} />
                  </div>
                  <div className="font-mono text-sm font-bold">{a.title}</div>
                  <div className="label-cap text-[10px] mt-0.5">{a.description}</div>
                  <div className="label-cap text-[10px] mt-1" style={{ color: "hsl(var(--accent))" }}>
                    {new Date(a.unlocked_at).toLocaleDateString()}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {user && !loading && locked.length > 0 && (
        <section>
          <h3 className="font-display font-extrabold text-xl tracking-tighter mb-3 flex items-center gap-2">
            <Lock size={18} className="text-muted-foreground" /> Locked
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {locked.map((a) => {
              const Icon = ICON_MAP[a.icon] || Award;
              const pct = Math.round(a.progress * 100);
              const colorClass = getColor(a.key);
              return (
                <div key={a.key} className="blocky bg-card p-4 text-center opacity-60 hover:opacity-100 transition-opacity">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-muted text-muted-foreground mb-2 relative">
                    <Icon size={22} />
                    {pct > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-accent animate-pulse" />
                    )}
                  </div>
                  <div className="font-mono text-sm font-bold">{a.title}</div>
                  <div className="label-cap text-[10px] mt-0.5">{a.description}</div>
                  {pct > 0 && (
                    <div className="mt-2">
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${colorClass}`} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="label-cap text-[10px] mt-0.5">{a.progress_label}</div>
                    </div>
                  )}
                  {pct === 0 && <div className="label-cap text-[10px] mt-1">{a.progress_label}</div>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Health timeline section */}
      {user && addiction && (
        <div>
          <div
            onClick={() => setShowHealth(!showHealth)}
            className="flex items-center gap-1.5 cursor-pointer py-1 section-accent-teal"
          >
            <Heart size={14} className="text-muted-foreground" />
            <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">Health Timeline</h3>
            <ChevronDown size={13} className={`text-muted-foreground transition-transform duration-200 ${showHealth ? "rotate-180" : ""}`} />
          </div>
          {showHealth && <HealthMilestones addiction={addiction} />}
        </div>
      )}
    </div>
  );
}
