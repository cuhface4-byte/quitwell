import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Book, Plus, Trash2, Edit3, Smile, Frown, Meh, AlertTriangle, ChevronDown, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import MoodChart from "@/components/MoodChart";

const MOODS = [
  { value: 1, icon: Frown, label: "Bad" },
  { value: 3, icon: Meh, label: "OK" },
  { value: 5, icon: Smile, label: "Good" },
];

export default function Journal() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [mood, setMood] = useState(3);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [checkins, setCheckins] = useState([]);
  const [showMood, setShowMood] = useState(false);

  const load = async () => {
    try {
      const { data } = await api.get("/journal");
      setEntries(data);
    } catch { /* ignore */ }
    setLoading(false);
  };

  useEffect(() => {
    if (!user) return;
    api.get("/checkins?limit=100").then(({ data }) => setCheckins(data)).catch(() => {});
  }, [user]);

  useEffect(() => { if (user) load(); else setLoading(false); }, [user]);

  const submit = async () => {
    if (!body.trim() || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await api.put(`/journal/${editingId}`, { body: body.trim(), mood });
        toast.success("Entry updated");
      } else {
        await api.post("/journal", { body: body.trim(), mood });
        toast.success("Entry saved");
      }
      setBody(""); setMood(3); setEditingId(null);
      await load();
    } catch (e) {
      const msg = e?.response?.data?.detail || "Could not save entry";
      if (msg.includes("Free tier limit")) {
        toast.error("Free: 1 entry/day. Upgrade to Pro for unlimited.");
      } else {
        toast.error(msg);
      }
    }
    setSaving(false);
  };

  const edit = (e) => {
    setBody(e.body); setMood(e.mood); setEditingId(e.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async (id) => {
    try {
      await api.delete(`/journal/${id}`);
      setEntries((prev) => prev.filter((e) => e.id !== id));
      toast.success("Entry deleted");
    } catch { toast.error("Could not delete"); }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 text-center">
        <Book size={32} className="mx-auto mb-3 text-muted-foreground" />
        <h1 className="font-display font-extrabold text-3xl tracking-tighter mb-2">Journal</h1>
        <p className="text-muted-foreground mb-4">Sign in to write private journal entries.</p>
        <Button onClick={() => navigate("/login")} className="rounded-md bg-foreground text-background">Sign in</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter">Journal</h1>
        <p className="text-sm text-muted-foreground mt-1">Private thoughts on your journey</p>
      </div>

      <div className="blocky bg-card p-5 space-y-4">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={editingId ? "Edit your entry..." : "What's on your mind today?"}
          className="w-full rounded-md border border-border bg-background p-3 text-sm min-h-[120px] resize-y focus-visible:ring-foreground"
          maxLength={5000}
        />
        <div className="flex items-center gap-4 flex-wrap">
          {MOODS.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setMood(m.value)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-mono transition-colors ${
                mood === m.value ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
              }`}
            >
              <m.icon size={14} /> {m.label}
            </button>
          ))}
          <div className="ml-auto flex gap-2">
            {editingId && (
              <Button variant="ghost" onClick={() => { setBody(""); setMood(3); setEditingId(null); }}>
                Cancel
              </Button>
            )}
            <Button
              onClick={submit}
              disabled={!body.trim() || saving}
              className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
            >
              {saving ? "Saving..." : editingId ? "Update" : "Save"}
            </Button>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="label-cap">Loading entries...</p>
      ) : entries.length === 0 ? (
        <div className="blocky bg-card p-10 text-center">
          <Book size={24} className="mx-auto mb-2 text-muted-foreground" />
          <p className="text-muted-foreground">No entries yet. Write your first one above.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {entries.map((e) => {
            const MoodIcon = MOODS.find((m) => m.value === e.mood)?.icon || Meh;
            const moodLabel = MOODS.find((m) => m.value === e.mood)?.label || "";
            return (
              <div key={e.id} className="blocky bg-card p-4">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2">
                    <MoodIcon size={14} className="text-muted-foreground" />
                    <span className="label-cap text-[10px]">{moodLabel}</span>
                    <span className="label-cap text-[10px] text-muted-foreground">
                      {new Date(e.created_at).toLocaleDateString()} {new Date(e.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => edit(e)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground">
                      <Edit3 size={13} />
                    </button>
                    <button onClick={() => remove(e.id)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-destructive">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <p className="text-sm whitespace-pre-wrap">{e.body}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Mood chart */}
      {user && checkins.length > 0 && (
        <div>
          <div
            onClick={() => setShowMood(!showMood)}
            className="flex items-center gap-1.5 cursor-pointer py-1 section-accent-pink"
          >
            <BarChart3 size={14} className="text-muted-foreground" />
            <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">Mood Chart</h3>
            <ChevronDown size={13} className={`text-muted-foreground transition-transform duration-200 ${showMood ? "rotate-180" : ""}`} />
          </div>
          {showMood && <MoodChart checkins={checkins} />}
        </div>
      )}
    </div>
  );
}
