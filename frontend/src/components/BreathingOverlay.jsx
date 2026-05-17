import React, { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";

const PHASES = [
  { label: "BREATHE IN", seconds: 4 },
  { label: "HOLD", seconds: 7 },
  { label: "BREATHE OUT", seconds: 8 },
];

export default function BreathingOverlay({ open, onClose }) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [count, setCount] = useState(PHASES[0].seconds);
  const [cycle, setCycle] = useState(0);
  const intRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setPhaseIdx(0);
    setCount(PHASES[0].seconds);
    setCycle(0);
    intRef.current = setInterval(() => {
      setCount((c) => {
        if (c > 1) return c - 1;
        setPhaseIdx((p) => {
          const next = (p + 1) % PHASES.length;
          if (next === 0) setCycle((cy) => cy + 1);
          setCount(PHASES[next].seconds);
          return next;
        });
        return PHASES[(phaseIdx + 1) % PHASES.length].seconds;
      });
    }, 1000);
    return () => clearInterval(intRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const phase = PHASES[phaseIdx];
  const scale =
    phase.label === "BREATHE IN" ? "scale-110" : phase.label === "BREATHE OUT" ? "scale-75" : "scale-100";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        data-testid="breathing-overlay"
        className="max-w-md p-0 bg-card border border-border rounded-xl"
      >
        <div className="p-6 sm:p-10 flex flex-col items-center gap-6 relative">
          <button
            onClick={onClose}
            data-testid="breathing-close"
            className="absolute right-3 top-3 inline-flex items-center justify-center w-8 h-8 rounded-md border border-border bg-background hover:bg-muted"
            aria-label="Close"
          >
            <X size={16} />
          </button>
          <div className="label-cap">4 · 7 · 8 breathing</div>
          <div
            className={`w-40 h-40 rounded-full border border-foreground bg-foreground transition-transform duration-1000 ease-in-out ${scale}`}
            aria-hidden
          />
          <div className="text-center">
            <div data-testid="breathing-phase" className="font-display font-extrabold text-2xl text-foreground tracking-tight">
              {phase.label}
            </div>
            <div data-testid="breathing-count" className="num-display text-6xl text-foreground mt-2">
              {count}
            </div>
            <div className="label-cap mt-2">cycle {cycle + 1}</div>
          </div>
          <p className="text-sm text-center text-muted-foreground max-w-xs">
            This wave will pass. Stay with the breath — you are stronger than the urge.
          </p>
          <Button
            onClick={onClose}
            data-testid="breathing-done"
            className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            I'm okay now
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
