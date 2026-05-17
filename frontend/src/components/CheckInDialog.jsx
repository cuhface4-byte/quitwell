import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAudio } from "@/lib/audio";
import { toast } from "sonner";

const MOODS = ["😞", "😕", "😐", "🙂", "😄"];
const MOOD_LABELS = ["Rough", "Low", "Steady", "Good", "Great"];

export default function CheckInDialog({ open, onOpenChange, addiction, onLogged }) {
  const [mood, setMood] = useState(3);
  const [stayedClean, setStayedClean] = useState(true);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const { playSfx } = useAudio();

  const submit = async () => {
    if (!addiction) return;
    setSaving(true);
    try {
      await api.post("/checkins", {
        addiction_id: addiction.id,
        mood,
        stayed_clean: stayedClean,
        note,
      });
      playSfx(stayedClean ? "ding" : "sad");
      toast.success("Check-in logged");
      onLogged?.();
      onOpenChange(false);
      setNote(""); setMood(3); setStayedClean(true);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-card border border-border rounded-xl">
        <DialogHeader>
          <DialogTitle className="font-display font-extrabold text-2xl tracking-tighter">
            Daily check-in
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <div className="label-cap mb-2">How are you today?</div>
            <div className="flex gap-2">
              {MOODS.map((m, i) => {
                const val = i + 1;
                const active = mood === val;
                return (
                  <button
                    key={val}
                    data-testid={`mood-${val}`}
                    onClick={() => setMood(val)}
                    className={`flex-1 p-3 rounded-md border text-2xl transition-colors ${active ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"}`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
            <div className="text-center label-cap mt-2">{MOOD_LABELS[mood - 1]}</div>
          </div>
          <div className="flex gap-2">
            <button
              data-testid="checkin-clean-yes"
              onClick={() => setStayedClean(true)}
              className={`flex-1 py-2 rounded-md border font-mono uppercase tracking-widest text-xs transition-colors ${
                stayedClean ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
              }`}
            >
              Stayed clean
            </button>
            <button
              data-testid="checkin-clean-no"
              onClick={() => setStayedClean(false)}
              className={`flex-1 py-2 rounded-md border font-mono uppercase tracking-widest text-xs transition-colors ${
                !stayedClean ? "bg-destructive text-destructive-foreground border-destructive" : "border-border hover:border-foreground"
              }`}
            >
              Slipped
            </button>
          </div>
          <Textarea
            data-testid="checkin-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="A note for future-you..."
            className="rounded-md border-border focus-visible:ring-foreground"
          />
          <Button
            onClick={submit}
            data-testid="checkin-submit"
            disabled={saving}
            className="w-full rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            {saving ? "Saving..." : "Save check-in"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
