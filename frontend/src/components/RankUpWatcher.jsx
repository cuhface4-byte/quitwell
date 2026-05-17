import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/auth";
import { useAudio } from "@/lib/audio";
import { api } from "@/lib/api";
import { RANK_META, RANK_ORDER } from "@/components/Rank";
import { Crown, X } from "lucide-react";

const LAST_KEY = "quitwell_last_rank_key";

export default function RankUpWatcher() {
  const { user } = useAuth();
  const { playSfx } = useAudio();
  const [upgrade, setUpgrade] = React.useState(null);
  const inflight = useRef(false);

  const check = React.useCallback(async () => {
    if (!user || inflight.current) return;
    inflight.current = true;
    try {
      const { data } = await api.get("/me/rank");
      const last = localStorage.getItem(LAST_KEY);
      const lastIdx = RANK_ORDER.indexOf(last);
      const nowIdx = RANK_ORDER.indexOf(data.key);
      localStorage.setItem(LAST_KEY, data.key);
      if (last && nowIdx > lastIdx) {
        setUpgrade({
          from: last,
          to: data.key,
          color: data.color,
          label: data.label_full || data.label,
          division: data.division,
          points: data.points,
        });
        playSfx("fanfare");
      }
    } catch { /* ignore */ }
    inflight.current = false;
  }, [user, playSfx]);

  useEffect(() => {
    if (!user) return;
    check();
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, check]);

  if (!upgrade) return null;

  return createPortal(
    <div data-testid="rankup-overlay" className="fixed inset-0 z-[60] flex items-center justify-center bg-foreground/70 backdrop-blur-sm animate-[rankup-fade_220ms_ease-out]">
      <style>{`
        @keyframes rankup-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes rankup-pop { 0% { transform: scale(0.6) rotate(-12deg); opacity: 0; } 60% { transform: scale(1.08) rotate(2deg); opacity: 1; } 100% { transform: scale(1) rotate(0deg); opacity: 1; } }
        @keyframes rankup-shine { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
        @keyframes confetti-fall { to { transform: translateY(700px) rotate(720deg); opacity: 0; } }
      `}</style>

      {/* Confetti */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {Array.from({ length: 24 }).map((_, i) => (
          <span
            key={i}
            className="absolute top-0 w-2 h-3"
            style={{
              left: `${(i * 53) % 100}%`,
              background: i % 3 === 0 ? upgrade.color : i % 3 === 1 ? "#FCFCFC" : "#84CC16",
              animation: `confetti-fall ${2 + (i % 5) * 0.3}s linear ${(i % 8) * 0.1}s forwards`,
              transform: `rotate(${(i * 47) % 360}deg)`,
            }}
          />
        ))}
      </div>

      <div className="relative blocky bg-card p-8 sm:p-12 mx-4 max-w-md w-full text-center">
        <button
          onClick={() => setUpgrade(null)}
          data-testid="rankup-close"
          aria-label="Close"
          className="absolute right-3 top-3 inline-flex items-center justify-center w-8 h-8 rounded-md border border-border bg-background hover:bg-muted"
        >
          <X size={16} />
        </button>

        <div className="inline-flex items-center gap-2 mb-3">
          <Crown size={16} style={{ color: upgrade.color }} />
          <span className="label-cap" style={{ color: upgrade.color }}>RANK UP</span>
        </div>

        <div
          className="mx-auto w-28 h-28 rounded-xl border-2 flex flex-col items-center justify-center mb-5"
          style={{
            borderColor: upgrade.color,
            color: upgrade.color,
            background: `${upgrade.color}14`,
            animation: "rankup-pop 600ms cubic-bezier(.34,1.56,.64,1) both",
          }}
        >
          <span className="font-mono-strong text-5xl leading-none">{upgrade.division || "·"}</span>
          <span className="text-[10px] uppercase tracking-widest mt-1 opacity-80">{RANK_META[upgrade.to]?.label}</span>
        </div>

        <h2
          className="font-display font-extrabold text-4xl sm:text-5xl tracking-tighter mb-1"
          style={{
            background: `linear-gradient(110deg, ${upgrade.color}, #fff, ${upgrade.color})`,
            backgroundSize: "200% 100%",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            animation: "rankup-shine 2s linear infinite",
          }}
        >
          {upgrade.label}
        </h2>
        <p className="text-muted-foreground text-sm">
          {upgrade.points.toLocaleString()} points · keep climbing
        </p>

        <button
          onClick={() => setUpgrade(null)}
          data-testid="rankup-ok"
          className="mt-6 inline-block rounded-md bg-foreground text-background hover:bg-foreground/90 px-5 py-2 font-mono text-xs uppercase tracking-widest"
        >
          Onwards
        </button>
      </div>
    </div>,
    document.body,
  );
}
