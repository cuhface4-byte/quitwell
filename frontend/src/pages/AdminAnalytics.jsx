import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Users, BarChart3, Activity, Crown, MessageSquare, FileText, TrendingUp, Hash, Bug, ChevronDown, ShieldAlert, ShieldCheck, X } from "lucide-react";

export default function AdminAnalytics() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bugs, setBugs] = useState([]);
  const [showBugs, setShowBugs] = useState(false);
  const [users, setUsers] = useState([]);
  const [showUsers, setShowUsers] = useState(false);
  const [banTarget, setBanTarget] = useState(null);
  const [banReason, setBanReason] = useState("");
  const [reports, setReports] = useState([]);
  const [showReports, setShowReports] = useState(false);

  const isStaff = user?.is_admin || user?.is_moderator;

  useEffect(() => {
    if (!isStaff) { setLoading(false); return; }
    if (user?.is_admin) {
      api.get("/admin/analytics").then(({ data }) => setData(data)).catch(() => {}).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [user, isStaff]);

  const loadBugs = async () => {
    try { const { data } = await api.get("/admin/bugs"); setBugs(data); } catch {}
  };

  const updateBug = async (bid, status) => {
    try { await api.put(`/admin/bugs/${bid}`, { status }); loadBugs(); } catch {}
  };

  const loadUsers = async () => {
    try { const { data } = await api.get("/admin/users"); setUsers(data); } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to load users");
    }
  };

  const loadReports = async () => {
    try { const { data } = await api.get("/admin/reports"); setReports(data); } catch {}
  };

  const dismissReport = async (rid) => {
    try { await api.put(`/admin/reports/${rid}`); loadReports(); } catch {}
  };

  const warnReport = async (rid) => {
    try {
      const { data } = await api.put(`/admin/reports/${rid}/warn`);
      if (data.banned) {
        toast.error(`User banned — 3/3 warnings reached`);
      } else {
        toast.warning(`Warning issued (${data.warnings}/3)`);
      }
      loadReports();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Could not warn");
    }
  };

  const doBan = async () => {
    if (!banTarget || !banReason.trim()) return;
    try {
      await api.post(`/admin/users/${banTarget.id}/ban`, { reason: banReason.trim() });
      toast.success(`${banTarget.name} banned`);
      setBanTarget(null);
      setBanReason("");
      loadUsers();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Ban failed");
    }
  };

  const doUnban = async (uid, name) => {
    try {
      await api.post(`/admin/users/${uid}/unban`);
      toast.success(`${name} unbanned`);
      loadUsers();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Unban failed");
    }
  };

  if (!isStaff) {
    return <div className="mx-auto max-w-3xl px-4 py-10 text-center"><p className="text-muted-foreground">Sign in as staff.</p></div>;
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div className="flex items-center gap-2">
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter">
          {user?.is_admin ? "Analytics" : "Moderation"}
        </h1>
        <span className={`label-cap px-2 py-0.5 rounded text-[9px] ${user?.is_moderator ? "text-blue-500 bg-blue-600/10" : "badge-green"}`}>{user?.is_moderator ? "Mod" : "Admin"}</span>
      </div>

      {/* Admin-only: analytics stats */}
      {user?.is_admin && data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat icon={Users} value={data.total_users} label="Total Users" />
            <Stat icon={BarChart3} value={data.total_addictions} label="Addictions" />
            <Stat icon={Activity} value={data.total_checkins} label="Check-ins" />
            <Stat icon={Crown} value={data.pro_users} label="Pro Users" />
            <Stat icon={MessageSquare} value={data.total_posts} label="Posts" />
            <Stat icon={FileText} value={data.total_comments} label="Comments" />
            <Stat icon={TrendingUp} value={data.active_streaks} label="Active (7d)" />
            <Stat icon={Hash} value={data.top_categories?.[0]?._id || "—"} label="Top Category" />
          </div>

          {data.top_categories && data.top_categories.length > 0 && (
            <div className="blocky bg-card p-5">
              <h3 className="font-display font-extrabold text-xl tracking-tighter mb-3">Top Categories</h3>
              <div className="space-y-2">
                {data.top_categories.map((c) => (
                  <div key={c._id} className="flex items-center justify-between py-2 border-b border-border last:border-b-0">
                    <span className="font-mono text-sm">{c._id}</span>
                    <span className="font-mono-strong">{c.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {data.signups_per_day && data.signups_per_day.length > 0 && (
            <div className="blocky bg-card p-5">
              <h3 className="font-display font-extrabold text-xl tracking-tighter mb-3">Signups (last 30 days)</h3>
              <div className="space-y-1">
                {data.signups_per_day.slice(-14).map((d) => (
                  <div key={d._id} className="flex items-center gap-3 text-xs font-mono">
                    <span className="w-24 text-muted-foreground">{d._id}</span>
                    <div className="h-4 rounded-sm bg-accent/30" style={{ width: `${Math.min(d.count * 20, 300)}px` }} />
                    <span className="font-mono-strong">{d.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Admin-only: User Management */}
      {user?.is_admin && (
        <div className="blocky bg-card p-3 sm:p-5">
          <button type="button" onClick={() => { setShowUsers(!showUsers); if (!showUsers && users.length === 0) loadUsers(); }}
            className="flex items-center gap-1.5 w-full text-left cursor-pointer"
          >
            <Users size={14} className="text-muted-foreground" />
            <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">Users</h3>
            <span className="label-cap">{data?.total_users || "—"} total</span>
            <ChevronDown size={13} className={`text-muted-foreground transition-transform duration-200 ${showUsers ? "rotate-180" : ""}`} />
          </button>
          {showUsers && (
            <div className="mt-3 space-y-1 max-h-[500px] overflow-y-auto">
              {users.length === 0 && <p className="text-xs text-muted-foreground py-2">No users loaded.</p>}
              {users.map((u) => (
                <div key={u.id} className={`flex items-center justify-between gap-2 p-2.5 rounded-md border ${u.is_banned ? 'border-red-500/30 bg-red-500/5' : 'border-border'}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm font-bold truncate">{u.name}</span>
                      {u.is_pro && <span className="label-cap badge-green px-1 py-0.5 rounded text-[8px]">Pro</span>}
                      {u.warnings > 0 && <span className="label-cap text-amber-500 text-[8px]">{u.warnings}/3 warnings</span>}
                      {u.is_banned && <span className="label-cap text-red-500 text-[8px]">Banned</span>}
                    </div>
                    <div className="text-[10px] text-muted-foreground truncate">{u.email} · {u.bonus_points || 0} pts</div>
                    {u.is_banned && u.ban_reason && <div className="text-[9px] text-red-400 mt-0.5 italic">"{u.ban_reason}"</div>}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    {u.is_banned ? (
                      <button onClick={() => doUnban(u.id, u.name)}
                        className="px-2 py-1 rounded text-[9px] font-mono uppercase tracking-widest border border-accent text-accent hover:bg-accent/10 transition-colors"
                      >
                        <ShieldCheck size={12} className="inline mr-0.5" /> Unban
                      </button>
                    ) : (
                      <button onClick={() => setBanTarget(u)}
                        className="px-2 py-1 rounded text-[9px] font-mono uppercase tracking-widest border border-red-500/50 text-red-500 hover:bg-red-500/10 transition-colors"
                      >
                        <ShieldAlert size={12} className="inline mr-0.5" /> Ban
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Bug Reports — staff only */}
      <div className="blocky bg-card p-3 sm:p-5">
        <button type="button" onClick={() => { setShowBugs(!showBugs); if (!showBugs && bugs.length === 0) loadBugs(); }}
          className="flex items-center gap-1.5 w-full text-left cursor-pointer"
        >
          <Bug size={14} className="text-muted-foreground" />
          <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">Bug Reports</h3>
          <span className="label-cap">{bugs.filter((b) => b.status !== "closed").length} open</span>
          <ChevronDown size={13} className={`text-muted-foreground transition-transform duration-200 ${showBugs ? "rotate-180" : ""}`} />
        </button>
        {showBugs && (
          <div className="mt-3 space-y-2">
            {bugs.length === 0 && <p className="text-xs text-muted-foreground py-2">No bug reports.</p>}
            {bugs.map((b) => (
              <div key={b.id} className="rounded-md border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="font-mono text-xs font-bold truncate">{b.title}</div>
                    <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{b.body}</div>
                    <div className="label-cap text-[9px] mt-1">by {b.user_name} · {new Date(b.created_at).toLocaleDateString()}</div>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    {["open", "in_progress", "resolved", "closed"].map((s) => (
                      <button key={s} onClick={() => updateBug(b.id, s)}
                        className={`px-2 py-0.5 rounded text-[9px] font-mono uppercase tracking-widest border transition-colors ${
                          b.status === s
                            ? s === "open" ? "border-red-500 text-red-500 bg-red-500/10"
                              : s === "in_progress" ? "border-blue-500 text-blue-500 bg-blue-500/10"
                              : s === "resolved" ? "border-accent text-accent bg-accent/10"
                              : "border-border text-muted-foreground"
                            : "border-border text-muted-foreground hover:border-foreground"
                        }`}
                      >
                        {s === "open" ? "Open" : s === "in_progress" ? "WIP" : s === "resolved" ? "Done" : "Close"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reports — staff only */}
      <div className="blocky bg-card p-3 sm:p-5">
        <button type="button" onClick={() => { setShowReports(!showReports); if (!showReports && reports.length === 0) loadReports(); }}
          className="flex items-center gap-1.5 w-full text-left cursor-pointer"
        >
          <ShieldAlert size={14} className="text-muted-foreground" />
          <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">Reports</h3>
          <span className="label-cap">{reports.filter((r) => r.status !== "dismissed").length} open</span>
          <ChevronDown size={13} className={`text-muted-foreground transition-transform duration-200 ${showReports ? "rotate-180" : ""}`} />
        </button>
        {showReports && (
          <div className="mt-3 space-y-2">
            {reports.length === 0 && <p className="text-xs text-muted-foreground py-2">No reports.</p>}
            {reports.map((r) => (
              <div key={r.id} className="rounded-md border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold">{r.target_user_name ? `@${r.target_user_name}` : "Post report"}</span>
                      <span className="label-cap text-[9px] text-muted-foreground">{new Date(r.created_at).toLocaleDateString()}</span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">{r.reason}</div>
                    {r.post_body && <div className="text-[10px] text-muted-foreground mt-1 italic">"{r.post_body}"</div>}
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <button onClick={() => warnReport(r.id)}
                      className="px-2 py-1 rounded text-[9px] font-mono uppercase tracking-widest border border-amber-500/50 text-amber-500 hover:bg-amber-500/10 transition-colors"
                    >
                      Warn
                    </button>
                    <button onClick={() => dismissReport(r.id)}
                      className="px-2 py-1 rounded text-[9px] font-mono uppercase tracking-widest border border-border text-muted-foreground hover:border-foreground hover:text-foreground transition-colors"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ban dialog */}
      {banTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50"
          onClick={(e) => { if (e.target === e.currentTarget) { setBanTarget(null); setBanReason(""); } }}
        >
          <div className="bg-background dark:bg-zinc-900 border border-border rounded-t-xl sm:rounded-xl w-full max-w-md p-4 animate-slide-up shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display font-extrabold text-lg">Ban user</h2>
              <button onClick={() => { setBanTarget(null); setBanReason(""); }}
                className="text-muted-foreground hover:text-foreground w-6 h-6 flex items-center justify-center rounded hover:bg-muted transition-colors"
              >
                <X size={15} />
              </button>
            </div>
            <p className="text-sm mb-1 font-mono">Ban <strong>{banTarget.name}</strong> ({banTarget.email})</p>
            <textarea value={banReason} onChange={(e) => setBanReason(e.target.value)} rows={3} autoFocus
              placeholder="Reason for ban (sent to user via email)"
              className="w-full rounded-md border border-border bg-card p-2.5 text-sm resize-none mt-2 focus:outline-none focus:ring-1 focus:ring-ring"
            />
            <div className="flex gap-2 mt-4">
              <button onClick={() => { setBanTarget(null); setBanReason(""); }}
                className="flex-1 py-2 text-center font-mono text-[10px] uppercase tracking-widest text-muted-foreground hover:text-foreground border border-border rounded-md hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button onClick={doBan} disabled={!banReason.trim()}
                className="flex-1 py-2 text-center font-mono text-[10px] uppercase tracking-widest rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90 transition-colors disabled:opacity-50"
              >
                Send & Ban
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ icon: Icon, value, label }) {
  return (
    <div className="blocky bg-card p-4 text-center">
      <Icon size={18} className="mx-auto mb-2 text-muted-foreground" />
      <div className="num-display text-xl sm:text-2xl">{value}</div>
      <div className="label-cap mt-1">{label}</div>
    </div>
  );
}