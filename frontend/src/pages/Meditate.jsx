import React, { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Play, Pause, RotateCcw } from "lucide-react";

const PATTERNS = [
  {
    id: "478",
    name: "4 · 7 · 8",
    subtitle: "Classic calming",
    phases: [
      { label: "Breathe in", seconds: 4 },
      { label: "Hold", seconds: 7 },
      { label: "Breathe out", seconds: 8 },
    ],
  },
  {
    id: "box",
    name: "Box breathing",
    subtitle: "Navy SEAL focus",
    phases: [
      { label: "Breathe in", seconds: 4 },
      { label: "Hold", seconds: 4 },
      { label: "Breathe out", seconds: 4 },
      { label: "Hold", seconds: 4 },
    ],
  },
  {
    id: "coherent",
    name: "Coherent",
    subtitle: "Heart-brain sync",
    phases: [
      { label: "Breathe in", seconds: 5 },
      { label: "Breathe out", seconds: 5 },
    ],
  },
  {
    id: "urge-surf",
    name: "Urge surf",
    subtitle: "Ride a 90-second wave",
    phases: [
      { label: "Notice it", seconds: 15 },
      { label: "Feel it rise", seconds: 30 },
      { label: "Peak — stay", seconds: 15 },
      { label: "Feel it fade", seconds: 30 },
    ],
  },
  {
    id: "body-scan",
    name: "Body scan",
    subtitle: "5-minute reset",
    phases: [
      { label: "Head & jaw", seconds: 60 },
      { label: "Shoulders & arms", seconds: 60 },
      { label: "Chest & belly", seconds: 60 },
      { label: "Hips & legs", seconds: 60 },
      { label: "Whole body", seconds: 60 },
    ],
  },
];

function Player({ pattern, onBack }) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secsLeft, setSecsLeft] = useState(pattern.phases[0].seconds);
  const [cycle, setCycle] = useState(0);
  const [running, setRunning] = useState(true);
  const intRef = useRef(null);

  useEffect(() => {
    if (!running) return;
    intRef.current = setInterval(() => {
      setSecsLeft((s) => {
        if (s > 1) return s - 1;
        setPhaseIdx((p) => {
          const next = (p + 1) % pattern.phases.length;
          if (next === 0) setCycle((c) => c + 1);
          setSecsLeft(pattern.phases[next].seconds);
          return next;
        });
        return pattern.phases[(phaseIdx + 1) % pattern.phases.length].seconds;
      });
    }, 1000);
    return () => clearInterval(intRef.current);
    // eslint-disable-next-line
  }, [running, phaseIdx]);

  const phase = pattern.phases[phaseIdx];
  const scaleMap = {
    "Breathe in": "scale-110",
    "Breathe out": "scale-75",
    "Notice it": "scale-90",
    "Feel it rise": "scale-110",
    "Peak — stay": "scale-110",
    "Feel it fade": "scale-90",
  };
  const scale = scaleMap[phase.label] || "scale-100";

  const reset = () => {
    setPhaseIdx(0);
    setSecsLeft(pattern.phases[0].seconds);
    setCycle(0);
  };

  return (
    <div className="blocky bg-card p-6 sm:p-10 flex flex-col items-center gap-6">
      <div className="self-start">
        <Button
          data-testid="meditation-back"
          onClick={onBack}
          variant="ghost"
          className="text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={14} className="mr-1" /> All meditations
        </Button>
      </div>
      <div className="text-center">
        <div className="label-cap">{pattern.subtitle.toUpperCase()}</div>
        <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter mt-1">
          {pattern.name}
        </h2>
      </div>
      <div
        className={`w-44 h-44 rounded-full border border-foreground bg-foreground transition-transform duration-1000 ease-in-out ${scale}`}
        aria-hidden
      />
      <div className="text-center">
        <div data-testid="meditation-phase" className="font-display font-extrabold text-2xl tracking-tight">
          {phase.label}
        </div>
        <div data-testid="meditation-count" className="num-display text-6xl mt-2">
          {secsLeft}
        </div>
        <div className="label-cap mt-2">cycle {cycle + 1}</div>
      </div>
      <div className="flex gap-2">
        <Button
          data-testid="meditation-play-pause"
          onClick={() => setRunning((r) => !r)}
          className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
        >
          {running ? <><Pause size={14} className="mr-2" /> Pause</> : <><Play size={14} className="mr-2" /> Play</>}
        </Button>
        <Button
          data-testid="meditation-reset"
          onClick={reset}
          variant="outline"
          className="rounded-md border-border hover:border-foreground text-xs font-mono uppercase tracking-widest"
        >
          <RotateCcw size={14} className="mr-2" /> Reset
        </Button>
      </div>
    </div>
  );
}

export default function Meditate() {
  const [active, setActive] = useState(null);

  if (active) return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-6 sm:py-10">
      <Player pattern={active} onBack={() => setActive(null)} />
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-6 sm:py-10 space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter">Meditate</h1>
        <p className="label-cap mt-1">Free for everyone · ride the urge, drop the craving</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {PATTERNS.map((p) => {
          const total = p.phases.reduce((s, x) => s + x.seconds, 0);
          return (
            <button
              key={p.id}
              data-testid={`meditation-${p.id}`}
              onClick={() => setActive(p)}
              className="blocky blocky-lift bg-card p-5 text-left"
            >
              <div className="label-cap">{p.subtitle}</div>
              <h2 className="font-display font-extrabold text-2xl tracking-tighter mt-1">{p.name}</h2>
              <p className="text-xs text-muted-foreground mt-3 font-mono">
                {p.phases.length} phase{p.phases.length === 1 ? "" : "s"} · {total}s per cycle
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
