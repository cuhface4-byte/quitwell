import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAudio } from "@/lib/audio";
import { toast } from "sonner";

const STRATEGIES = [
  "Drink a glass of water slowly",
  "Step outside for 60 seconds",
  "Text someone you trust",
  "Do 10 pushups or jumping jacks",
  "Chew gum or eat a piece of fruit",
  "Open the Coach and talk it out",
  "Splash cold water on your face",
  "Tidy one small thing in your space",
];

export default function CravingDialog({ open, onOpenChange, addiction, onLogged }) {
  const [intensity, setIntensity] = useState(5);
  const [trigger, setTrigger] = useState("");
  const [coped, setCoped] = useState(STRATEGIES[0]);
  const [resisted, setResisted] = useState(true);
  const [saving, setSaving] = useState(false);
  const { playSfx } = useAudio();

  const submit = async () => {
    if (!addiction) return;
    setSaving(true);
    try {
      await api.post("/cravings", {
        addiction_id: addiction.id,
        intensity,
        trigger,
        coped_with: coped,
        resisted,
      });
      playSfx(resisted ? "success" : "sad");
      toast.success(resisted ? "You held the line. Proud of you." : "Logged. Tomorrow is a new block.");
      onLogged?.();
      onOpenChange(false);
    } catch {
      toast.error("Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-card border border-border rounded-xl">
        <DialogHeader>
          <DialogTitle className="font-display font-extrabold text-2xl tracking-tighter">
            Log a craving
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label className="label-cap">Intensity · <span className="text-foreground font-mono-strong">{intensity}/10</span></Label>
            <div className="flex gap-1 mt-2">
              {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                <button
                  type="button"
                  key={v}
                  data-testid={`craving-intensity-${v}`}
                  onClick={() => setIntensity(v)}
                  className={`flex-1 h-8 rounded-sm border transition-colors ${
                    v <= intensity
                      ? intensity >= 8
                        ? "bg-destructive border-destructive"
                        : intensity >= 5
                          ? "bg-foreground border-foreground"
                          : "bg-accent border-accent"
                      : "bg-background border-border"
                  }`}
                  aria-label={`intensity ${v}`}
                />
              ))}
            </div>
          </div>
          <div>
            <Label className="label-cap">Trigger</Label>
            <Input
              data-testid="craving-trigger"
              value={trigger}
              onChange={(e) => setTrigger(e.target.value)}
              placeholder="stress at work, friend offered, boredom..."
              className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
            />
          </div>
          <div>
            <Label className="label-cap">Try a coping move</Label>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {STRATEGIES.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setCoped(s)}
                  className={`px-2.5 py-1 text-xs text-left rounded-md border transition-colors ${
                    coped === s ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              data-testid="craving-resisted-yes"
              onClick={() => setResisted(true)}
              className={`flex-1 py-2 rounded-md border font-mono uppercase tracking-widest text-xs transition-colors ${
                resisted ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
              }`}
            >
              Resisted
            </button>
            <button
              data-testid="craving-resisted-no"
              onClick={() => setResisted(false)}
              className={`flex-1 py-2 rounded-md border font-mono uppercase tracking-widest text-xs transition-colors ${
                !resisted ? "bg-destructive text-destructive-foreground border-destructive" : "border-border hover:border-foreground"
              }`}
            >
              Slipped
            </button>
          </div>
          <Button
            onClick={submit}
            data-testid="craving-submit"
            disabled={saving}
            className="w-full rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            {saving ? "Saving..." : "Log it"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
