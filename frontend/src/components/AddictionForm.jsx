import React, { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { toast } from "sonner";

const CATEGORIES = ["nicotine", "alcohol", "substances", "gambling", "social media", "porn", "sugar", "other"];

export default function AddictionForm({ open, onOpenChange, onCreated, onUpdated, addiction }) {
  const isEdit = Boolean(addiction);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("nicotine");
  const [dailyCost, setDailyCost] = useState("");
  const [unitPerDay, setUnitPerDay] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (addiction) {
      setName(addiction.name || "");
      setCategory(addiction.category || "nicotine");
      setDailyCost(addiction.daily_cost ? String(addiction.daily_cost) : "");
      setUnitPerDay(addiction.unit_per_day ? String(addiction.unit_per_day) : "");
      setNotes(addiction.notes || "");
    } else {
      setName("");
      setCategory("nicotine");
      setDailyCost("");
      setUnitPerDay("");
      setNotes("");
    }
  }, [addiction, open]);

  const submit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`/addictions/${addiction.id}`, {
          name: name.trim(),
          category,
          quit_date: addiction.quit_date,
          daily_cost: parseFloat(dailyCost) || 0,
          unit_per_day: parseFloat(unitPerDay) || 0,
          notes,
        });
        toast.success("Streak updated.");
        onUpdated?.();
        onOpenChange(false);
      } else {
        const { data } = await api.post("/addictions", {
          name: name.trim(),
          category,
          quit_date: new Date().toISOString(),
          daily_cost: parseFloat(dailyCost) || 0,
          unit_per_day: parseFloat(unitPerDay) || 0,
          notes,
        });
        toast.success("Streak started. Block by block.");
        onCreated?.(data);
        onOpenChange(false);
      }
    } catch (err) {
      const detail = err?.response?.data?.detail || "";
      if (err?.response?.status === 402) {
        toast.error(detail, { duration: 5000 });
      } else {
        toast.error(isEdit ? "Could not update — try again" : "Could not create — try again");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-card border border-border rounded-xl">
        <DialogHeader>
          <DialogTitle className="font-display font-extrabold text-2xl tracking-tighter">
            {isEdit ? "Edit streak" : "Start a new streak"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label className="label-cap">What are you quitting?</Label>
            <Input
              data-testid="addiction-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Cigarettes, Instagram"
              className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
              required
            />
          </div>
          <div>
            <Label className="label-cap">Category</Label>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {CATEGORIES.map((c) => (
                <button
                  type="button"
                  key={c}
                  data-testid={`addiction-cat-${c}`}
                  onClick={() => setCategory(c)}
                  className={`px-2.5 py-1 text-xs font-mono uppercase tracking-wider rounded-md border transition-colors ${
                    category === c ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="label-cap">Cost/day ($)</Label>
              <Input
                data-testid="addiction-cost"
                type="number"
                step="0.01"
                value={dailyCost}
                onChange={(e) => setDailyCost(e.target.value)}
                className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
                placeholder="12.00"
              />
            </div>
            <div>
              <Label className="label-cap">Units/day</Label>
              <Input
                data-testid="addiction-units"
                type="number"
                step="0.1"
                value={unitPerDay}
                onChange={(e) => setUnitPerDay(e.target.value)}
                className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
                placeholder="20"
              />
            </div>
          </div>
          <div>
            <Label className="label-cap">Why this matters to you</Label>
            <Textarea
              data-testid="addiction-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="My reason..."
              className="rounded-md border-border mt-1.5 min-h-20 focus-visible:ring-foreground"
            />
          </div>
          <Button
            type="submit"
            data-testid="addiction-submit"
            disabled={saving}
            className="w-full rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            {saving ? "Saving..." : (isEdit ? "Save changes" : "Start streak")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}