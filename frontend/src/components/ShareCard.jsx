import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Download, Share2, Palette, Lock } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export const THEMES = {
  mono: {
    label: "Mono",
    bg: "#FCFCFC", ink: "#121212", muted: "#666666",
    accent: "#84CC16", saved: "#121212", savedInk: "#FCFCFC",
  },
  paper: {
    label: "Paper",
    bg: "#F4F1EA", ink: "#1A1A1A", muted: "#6F6655",
    accent: "#C66B3D", saved: "#1A1A1A", savedInk: "#F4F1EA",
  },
  midnight: {
    label: "Midnight",
    bg: "#0E0E12", ink: "#FAFAFA", muted: "#9C9CA8",
    accent: "#A3E635", saved: "#FAFAFA", savedInk: "#0E0E12",
  },
  lime: {
    label: "Lime",
    bg: "#FCFCFC", ink: "#121212", muted: "#5A6B36",
    accent: "#84CC16", saved: "#84CC16", savedInk: "#0B1A05",
  },
  coral: {
    label: "Coral",
    bg: "#FFF7F4", ink: "#1B0F0B", muted: "#94604E",
    accent: "#EF4444", saved: "#EF4444", savedInk: "#FCFCFC",
  },
};

function diff(quitISO) {
  const ms = Math.max(0, Date.now() - new Date(quitISO).getTime());
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  return { days, hours };
}

export function ThemeSwatches({ currentKey, onSelect, isPro }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {Object.entries(THEMES).map(([k, t]) => {
        const locked = !isPro && k !== "mono";
        return (
          <button
            key={k}
            data-testid={`theme-${k}`}
            onClick={() => { if (!locked) onSelect(k); }}
            disabled={locked}
            className={`relative flex flex-col items-center gap-1 px-1 py-1.5 rounded-md border text-[10px] font-mono uppercase tracking-wider transition-colors ${
              currentKey === k ? "border-foreground bg-muted" : "border-border hover:border-foreground"
            } ${locked ? "opacity-60 cursor-not-allowed" : ""}`}
            title={locked ? "Pro only" : t.label}
          >
            <span
              className="w-6 h-6 rounded-sm border border-foreground/30 flex-shrink-0 overflow-hidden"
              style={{ background: t.bg }}
            >
              <span
                className="block w-full h-full"
                style={{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.accent} 50%)` }}
              />
            </span>
            <span>{t.label}</span>
            {locked && <Lock size={8} className="absolute top-0.5 right-0.5" />}
          </button>
        );
      })}
    </div>
  );
}

export default function ShareCard({ addiction, userName, themeKey: externalKey, onThemeChange }) {
  const canvasRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [internalThemeKey, setInternalThemeKey] = useState("mono");
  const { user } = useAuth();
  const isPro = !!user?.is_pro;

  const themeKey = externalKey || internalThemeKey;
  const theme = THEMES[themeKey];

  const handleThemeSelect = (k) => {
    if (onThemeChange) {
      onThemeChange(k);
    } else {
      setInternalThemeKey(k);
    }
  };

  const render = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    const W = 1080, H = 1080;
    c.width = W; c.height = H;

    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 4;
    ctx.strokeRect(40, 40, W - 80, H - 80);

    ctx.fillStyle = theme.ink;
    ctx.fillRect(80, 90, 56, 56);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(96, 106, 24, 24);

    ctx.fillStyle = theme.ink;
    ctx.font = "800 44px 'Bricolage Grotesque', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("quitwell", 160, 130);

    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.fillStyle = theme.muted;
    ctx.fillText("ONE BLOCK AT A TIME", 160, 158);

    const t = diff(addiction.quit_date);
    ctx.fillStyle = theme.ink;
    ctx.font = "800 360px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(t.days), W / 2, 580);

    ctx.beginPath();
    ctx.arc(W / 2 - 180, 660, 10, 0, Math.PI * 2);
    ctx.fillStyle = theme.accent;
    ctx.fill();

    ctx.fillStyle = theme.ink;
    ctx.font = "800 56px 'Bricolage Grotesque', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("days clean", W / 2 + 10, 680);

    ctx.font = "500 26px 'JetBrains Mono', monospace";
    ctx.fillStyle = theme.muted;
    ctx.fillText(`FROM ${(addiction.name || "addiction").toUpperCase()}`, W / 2, 730);

    const saved = ((addiction.daily_cost || 0) * (t.days + t.hours / 24)).toFixed(0);
    ctx.fillStyle = theme.saved;
    ctx.fillRect(80, 820, W - 160, 100);
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(80, 820, W - 160, 100);

    ctx.fillStyle = theme.savedInk;
    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.textAlign = "left";
    ctx.fillText("SAVED", 110, 855);
    ctx.font = "800 50px 'JetBrains Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText(`$${saved}`, W - 110, 890);

    ctx.fillStyle = theme.muted;
    ctx.font = "500 18px 'JetBrains Mono', monospace";
    ctx.textAlign = "left";
    ctx.fillText(userName ? `— ${userName}` : "— A QuitWeller", 80, H - 80);
    ctx.textAlign = "right";
    ctx.fillText("quitwell.app", W - 80, H - 80);
  };

  const download = async () => {
    setBusy(true);
    try {
      render();
      const url = canvasRef.current.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `quitwell-${addiction.name.toLowerCase().replace(/\s+/g, "-")}-day-${diff(addiction.quit_date).days}.png`;
      a.click();
    } finally { setBusy(false); }
  };

  const share = async () => {
    setBusy(true);
    try {
      render();
      canvasRef.current.toBlob(async (blob) => {
        if (!blob) return;
        const file = new File([blob], "quitwell-streak.png", { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "My QuitWell streak",
            text: `${diff(addiction.quit_date).days} days clean from ${addiction.name}. One block at a time.`,
          });
        } else {
          download();
        }
      }, "image/png");
    } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <canvas ref={canvasRef} className="hidden" />

      <Popover>
        <PopoverTrigger asChild>
          <Button
            data-testid="share-theme-picker"
            variant="outline"
            className="rounded-md border-border hover:border-foreground text-xs font-mono uppercase tracking-widest"
          >
            <Palette size={14} className="mr-2" /> {theme.label}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-56 p-2 bg-card border border-border rounded-md"
        >
          <p className="label-cap mb-2 px-1">Card theme</p>
          <ThemeSwatches currentKey={themeKey} onSelect={handleThemeSelect} isPro={isPro} />
          {!isPro && (
            <Link
              to="/pro"
              data-testid="share-pro-cta"
              className="block mt-2 text-center label-cap text-accent underline underline-offset-4"
            >
              Unlock all themes · Pro
            </Link>
          )}
        </PopoverContent>
      </Popover>

      <Button
        data-testid="share-download"
        onClick={download}
        disabled={busy}
        variant="outline"
        className="rounded-md border-border hover:border-foreground text-xs font-mono uppercase tracking-widest"
      >
        <Download size={14} className="mr-2" /> Download card
      </Button>
      <Button
        data-testid="share-native"
        onClick={share}
        disabled={busy}
        className="rounded-md bg-foreground text-background hover:bg-foreground/90 text-xs font-mono uppercase tracking-widest"
      >
        <Share2 size={14} className="mr-2" /> Share
      </Button>
    </div>
  );
}