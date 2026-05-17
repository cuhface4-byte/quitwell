import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Bug, Send, ChevronDown, CheckCircle, Clock, AlertTriangle, Loader } from "lucide-react";
import { toast } from "sonner";

const STATUS_META = {
  open: { label: "Open", color: "text-red-500 bg-red-500/10 border-red-500/30" },
  in_progress: { label: "In Progress", color: "text-blue-500 bg-blue-500/10 border-blue-500/30" },
  resolved: { label: "Resolved", color: "text-accent bg-accent/10 border-accent/30" },
  closed: { label: "Closed", color: "text-muted-foreground bg-muted border-border" },
};

export default function BugReport() {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [myBugs, setMyBugs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    api.get("/me/bugs").then(({ data }) => setMyBugs(data)).catch(() => {}).finally(() => setLoading(false));
  }, [user]);

  const submit = async () => {
    if (!title.trim() || !body.trim() || sending) return;
    setSending(true);
    try {
      await api.post("/bugs", { title: title.trim(), body: body.trim() });
      toast.success("Bug report submitted. Thank you!");
      setTitle("");
      setBody("");
      const { data } = await api.get("/me/bugs");
      setMyBugs(data);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not submit");
    }
    setSending(false);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div className="flex items-center gap-2">
        <Bug size={18} />
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter">Report a Bug</h1>
      </div>
      <p className="text-sm text-muted-foreground">Found something broken? Let us know and we'll fix it.</p>

      {!user ? (
        <p className="text-muted-foreground">Sign in to submit a bug report.</p>
      ) : (
        <>
          <div className="blocky bg-card p-5 space-y-4">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short summary of the bug"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus-visible:ring-foreground"
              maxLength={200}
            />
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Describe what happened, steps to reproduce, and what you expected..."
              className="w-full rounded-md border border-border bg-background p-3 text-sm min-h-[150px] resize-y focus-visible:ring-foreground"
              maxLength={5000}
            />
            <div className="flex justify-end">
              <Button
                onClick={submit}
                disabled={!title.trim() || !body.trim() || sending}
                className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
              >
                <Send size={14} className="mr-1.5" />
                {sending ? "Sending..." : "Submit Report"}
              </Button>
            </div>
          </div>

          {/* My reports */}
          <div className="blocky bg-card p-3 sm:p-5">
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="flex items-center gap-1.5 w-full text-left cursor-pointer"
            >
              <Clock size={14} className="text-muted-foreground" />
              <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">My Reports</h3>
              <span className="label-cap">{myBugs.length}</span>
              <ChevronDown size={13} className={`text-muted-foreground transition-transform duration-200 ${showHistory ? "rotate-180" : ""}`} />
            </button>
            {showHistory && (
              <div className="mt-3 space-y-2">
                {loading && <p className="text-xs text-muted-foreground py-2">Loading...</p>}
                {!loading && myBugs.length === 0 && <p className="text-xs text-muted-foreground py-2">No reports yet.</p>}
                {!loading && myBugs.map((b) => {
                  const meta = STATUS_META[b.status] || STATUS_META.open;
                  return (
                    <div key={b.id} className="rounded-md border border-border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="font-mono text-xs font-bold truncate">{b.title}</div>
                          <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{b.body}</div>
                          <div className="label-cap text-[9px] mt-1">{new Date(b.created_at).toLocaleDateString()}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[9px] font-mono uppercase tracking-widest border whitespace-nowrap ${meta.color}`}>
                          {meta.label}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}