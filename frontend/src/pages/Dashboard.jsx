import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Plus, AlertCircle, ClipboardList, Flame, Trash2, RotateCcw, Pencil, Palette, Award, BookOpen, Calculator, ChevronDown, Settings, EyeOff, Eye, ChevronUp } from "lucide-react";
import { Link } from "react-router-dom";

import StreakHero from "@/components/StreakHero";
import AddictionForm from "@/components/AddictionForm";
import BreathingOverlay from "@/components/BreathingOverlay";
import CravingDialog from "@/components/CravingDialog";
import CheckInDialog from "@/components/CheckInDialog";
import Achievements from "@/components/Achievements";
import ShareCard, { ThemeSwatches, THEMES } from "@/components/ShareCard";
import RankCard from "@/components/RankCard";
import useHomeLayout, { SECTION_DEFS } from "@/lib/useHomeLayout";

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [addictions, setAddictions] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [checkins, setCheckins] = useState([]);
  const [cravings, setCravings] = useState([]);
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showBreathing, setShowBreathing] = useState(false);
  const [showCraving, setShowCraving] = useState(false);
  const [showCheckin, setShowCheckin] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [shareThemeKey, setShareThemeKey] = useState("mono");
  const { layout, order, sortedVisible, hiddenIds, toggleVisible, toggleCollapsed, moveSection, reset: resetLayout } = useHomeLayout();

  const active = addictions.find((a) => a.id === activeId) || addictions[0];
  const isPro = !!user?.is_pro;

  const load = async () => {
    try {
      const { data } = await api.get("/addictions");
      setAddictions(data);
      if (!activeId && data[0]) setActiveId(data[0].id);
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id) => {
    if (!id) return;
    const [c, cr] = await Promise.all([
      api.get(`/checkins?addiction_id=${id}`),
      api.get(`/cravings?addiction_id=${id}`),
    ]);
    setCheckins(c.data);
    setCravings(cr.data);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, []);

  useEffect(() => {
    if (!active?.id || !user) return;
    api.post(`/addictions/${active.id}/check-milestones`).then(({ data }) => {
      if (data?.awarded_days?.length) {
        const ds = data.awarded_days.join(" / ");
        toast.success(`Streak milestone${data.awarded_days.length > 1 ? "s" : ""} unlocked · ${ds}-day · +${data.awarded_days.length * 100} pts`, { duration: 6000 });
      }
    }).catch(() => {});
  }, [active?.id, user]);

  useEffect(() => {
    loadDetail(active?.id);
    // eslint-disable-next-line
  }, [active?.id]);

  const remove = async (id) => {
    if (!window.confirm("Remove this streak? Your logged data goes too.")) return;
    await api.delete(`/addictions/${id}`);
    toast.success("Removed");
    setActiveId(null);
    load();
  };

  const reset = async (id) => {
    if (!window.confirm("Reset streak to zero?")) return;
    await api.post(`/addictions/${id}/reset`);
    toast.message("Streak reset. Every block counts.");
    load();
  };

  function renderSection(id) {
    if (!active) return null;
    switch (id) {
      case "rank":
        return <RankCard key="rank" />;
      case "panic":
        return (
          <button key="panic" data-testid="panic-button" onClick={() => setShowBreathing(true)}
            className="w-full rounded-lg border border-destructive bg-destructive text-destructive-foreground p-2.5 sm:p-5 hover:bg-destructive/90 active:scale-[0.997] transition-all font-mono uppercase tracking-[0.2em] flex items-center justify-center gap-1.5"
          >
            <AlertCircle size={14} />
            <span className="text-[11px] sm:text-sm">Panic · Breathe with me</span>
          </button>
        );
      case "streak":
        return (
          <div key="streak">
            <div className="label-cap text-muted-foreground pb-1">STREAK</div>
            <div className="flex items-center gap-1.5 mb-2 flex-wrap">
              <select value={active.id} onChange={(e) => setActiveId(e.target.value)}
                className="bg-card border border-border rounded-md text-[10px] font-mono uppercase tracking-widest px-2 py-1 outline-none focus:ring-1 focus:ring-ring"
              >
                {addictions.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
              <Button onClick={() => setShowAdd(true)}
                className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase tracking-widest h-6 px-2"
              >
                <Plus size={10} className="mr-0.5" /> Add
              </Button>
            </div>
            <StreakHero addiction={active} />
          </div>
        );
      case "share":
        return (
          <div key="share" className="flex items-center justify-between flex-wrap gap-2">
            <div className="label-cap text-muted-foreground">SHARE YOUR STREAK</div>
            <ShareCard addiction={active} userName={user?.name} themeKey={shareThemeKey} onThemeChange={setShareThemeKey} />
          </div>
        );
      case "themes":
        return (
          <CollapsibleSection key="themes" title="Card themes" icon={<Palette size={14} />} color="section-accent-orange"
            isOpen={!layout.themes?.collapsed} onToggle={() => toggleCollapsed("themes")}
          >
            {!isPro && (
              <div className="flex justify-end mb-2">
                <Button onClick={() => navigate("/pro")} variant="ghost"
                  className="text-xs font-mono uppercase tracking-widest text-accent underline underline-offset-4 h-auto p-0"
                >
                  Unlock all · Pro
                </Button>
              </div>
            )}
            <ThemeSwatches currentKey={shareThemeKey} onSelect={setShareThemeKey} isPro={isPro} />
          </CollapsibleSection>
        );
      case "actions":
        return (
          <div key="actions">
            <div className="label-cap text-muted-foreground pt-2 pb-1">ACTIONS</div>
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <ActionTile testid="action-checkin" onClick={() => setShowCheckin(true)}
                icon={<ClipboardList size={18} />} title="Daily check-in" sub="Log mood + status" accent="green"
              />
              <ActionTile testid="action-craving" onClick={() => setShowCraving(true)}
                icon={<Flame size={18} />} title="Log a craving" sub="Beat it block by block" accent="orange"
              />
              <ActionTile testid="action-coach" onClick={() => navigate("/coach")}
                icon={<span className="font-mono text-xs font-bold">AI</span>} title="Talk to Sage" sub="Your AI coach" highlight
              />
              <ActionTile testid="action-edit" onClick={() => setShowEdit(true)}
                icon={<Pencil size={18} />} title="Edit streak" sub="Change name, category, notes" accent="blue"
              />
            </div>
          </div>
        );
      case "recent":
        return (
          <CollapsibleSection key="recent" title="Recent" icon={<ClipboardList size={14} />} color="section-accent-blue"
            isOpen={!layout.recent?.collapsed} onToggle={() => toggleCollapsed("recent")}
          >
            <div className="space-y-2">
              {[...checkins.slice(0, 3).map((c) => ({ type: "check-in", ...c })), ...cravings.slice(0, 3).map((c) => ({ type: "craving", ...c }))]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .slice(0, 6)
                .map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 py-2 border-b border-border last:border-b-0">
                    <div>
                      <div className="font-mono text-sm">
                        {ev.type === "check-in" ? `Check-in · mood ${ev.mood}/5` : `Craving · ${ev.intensity}/10`}
                      </div>
                      <div className="label-cap mt-0.5">{new Date(ev.created_at).toLocaleString()}</div>
                    </div>
                    <span className={`label-cap ${ev.type === "check-in" ? (ev.stayed_clean ? "text-accent" : "text-destructive") : (ev.resisted ? "text-accent" : "text-destructive")}`}>
                      {ev.type === "check-in" ? (ev.stayed_clean ? "clean" : "slip") : (ev.resisted ? "won" : "lost")}
                    </span>
                  </div>
                ))}
              {checkins.length === 0 && cravings.length === 0 && (
                <p className="text-sm text-muted-foreground">Nothing logged yet — start with a check-in.</p>
              )}
            </div>
          </CollapsibleSection>
        );
      case "achievements":
        return (
          <div key="achievements">
            <div className="label-cap text-muted-foreground pt-2 pb-1">PROGRESS</div>
            <CollapsibleSection title="Achievements" icon={<Award size={16} />} color="section-accent-purple"
              isOpen={!layout.achievements?.collapsed} onToggle={() => toggleCollapsed("achievements")}
            >
              <Achievements addiction={active} />
            </CollapsibleSection>
          </div>
        );
      case "links":
        return (
          <div key="links">
            <div className="label-cap text-muted-foreground pt-2 pb-1">LINKS</div>
            <div className="grid grid-cols-3 gap-1.5">
              <Link to="/sobriety" className="blocky bg-card p-2 text-center hover:border-foreground transition-colors">
                <Calculator size={14} className="mx-auto mb-0.5 text-muted-foreground" />
                <div className="font-mono text-[10px] font-bold">Sobriety</div>
                <div className="label-cap text-[8px] mt-0">Money</div>
              </Link>
              <Link to="/badges" className="blocky bg-card p-2 text-center hover:border-foreground transition-colors">
                <Award size={14} className="mx-auto mb-0.5 text-muted-foreground" />
                <div className="font-mono text-[10px] font-bold">Badges</div>
                <div className="label-cap text-[8px] mt-0">Awards</div>
              </Link>
              <Link to="/journal" className="blocky bg-card p-2 text-center hover:border-foreground transition-colors">
                <BookOpen size={14} className="mx-auto mb-0.5 text-muted-foreground" />
                <div className="font-mono text-[10px] font-bold">Journal</div>
                <div className="label-cap text-[8px] mt-0">Notes</div>
              </Link>
            </div>
          </div>
        );
      case "danger":
        return (
          <div key="danger" className="flex flex-wrap gap-2 pt-1">
            <Button data-testid="edit-streak" onClick={() => setShowEdit(true)} variant="ghost"
              className="text-muted-foreground hover:text-foreground text-[11px] h-7"
            >
              <Pencil size={12} className="mr-1" /> Edit
            </Button>
            <Button data-testid="reset-streak" onClick={() => reset(active.id)} variant="ghost"
              className="text-muted-foreground hover:text-foreground text-[11px] h-7"
            >
              <RotateCcw size={12} className="mr-1" /> Reset
            </Button>
            <Button data-testid="delete-streak" onClick={() => remove(active.id)} variant="ghost"
              className="text-muted-foreground hover:text-destructive text-[11px] h-7"
            >
              <Trash2 size={12} className="mr-1" /> Remove
            </Button>
          </div>
        );
      default:
        return null;
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-2 sm:px-6 py-3 sm:py-10 space-y-3 sm:space-y-6">
      {/* welcome strip */}
      <div className="flex items-end justify-between flex-wrap gap-1.5">
        <div>
          <p className="label-cap">
            {user ? `Welcome back, ${user.name}` : "Guest mode · saved on this device"}
          </p>
          <h1 className="font-display font-extrabold text-xl sm:text-5xl tracking-tighter mt-0">
            One block at a time.
          </h1>
        </div>
        <div className="flex items-center gap-1.5">
          {!user && (
            <Button
              data-testid="header-signin-bonus"
              onClick={() => navigate("/register")}
              variant="outline"
              className="rounded-md border-foreground text-foreground bg-background hover:bg-foreground hover:text-background font-mono text-[10px] uppercase tracking-widest h-7 px-2"
            >
              + 50 · sign up
            </Button>
          )}
          <Button
            data-testid="customize-home-btn"
            onClick={() => setShowCustomize(true)}
            variant="ghost"
            className="rounded-md text-muted-foreground hover:text-foreground font-mono text-[10px] uppercase tracking-widest h-7 px-2"
          >
            <Settings size={12} className="mr-0.5" /> Arrange
          </Button>
          <Button
            data-testid="add-addiction-btn"
            onClick={() => setShowAdd(true)}
            className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase tracking-widest h-7 px-2"
          >
            <Plus size={12} className="mr-0.5" /> New streak
          </Button>
        </div>
      </div>

      {user?.is_banned && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 sm:p-4">
          <p className="font-mono text-xs sm:text-sm font-bold text-red-500 uppercase tracking-widest">Account suspended</p>
          <p className="text-[11px] sm:text-sm text-red-400 mt-1">{user.ban_reason || "No reason provided"}</p>
          <p className="text-[10px] text-red-400/70 mt-2">You can still use private tracking features, but social features (posts, comments, DMs) are disabled.</p>
        </div>
      )}

      {loading ? (
        <div className="text-center py-8 label-cap text-muted-foreground">Loading...</div>
      ) : addictions.length === 0 ? (
        <EmptyState onAdd={() => setShowAdd(true)} />
      ) : (
        <>
          {active && sortedVisible.map((id) => renderSection(id))}
          {hiddenIds.length > 0 && (
            <button
              onClick={() => setShowCustomize(true)}
              className="w-full text-center py-2 font-mono text-[9px] uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors"
            >
              {hiddenIds.length} section{hiddenIds.length > 1 ? 's' : ''} hidden · Customize
            </button>
          )}
        </>
      )}

      <AddictionForm open={showAdd} onOpenChange={setShowAdd} onCreated={load} />
      {active && (
        <AddictionForm open={showEdit} onOpenChange={setShowEdit} addiction={active} onUpdated={load} />
      )}
      <BreathingOverlay open={showBreathing} onClose={() => setShowBreathing(false)} />
      <CravingDialog open={showCraving} onOpenChange={setShowCraving} addiction={active} onLogged={() => loadDetail(active?.id)} />
      <CheckInDialog open={showCheckin} onOpenChange={setShowCheckin} addiction={active} onLogged={() => loadDetail(active?.id)} />

      {/* Customize dialog */}
      {showCustomize && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50"
          onClick={(e) => { if (e.target === e.currentTarget) setShowCustomize(false) }}
        >
          <div className="bg-background dark:bg-zinc-900 border border-border rounded-t-xl sm:rounded-xl w-full max-w-md max-h-[80vh] overflow-y-auto p-4 animate-slide-up shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display font-extrabold text-lg">Customize Home</h2>
              <button onClick={() => setShowCustomize(false)}
                className="text-muted-foreground hover:text-foreground w-6 h-6 flex items-center justify-center rounded hover:bg-muted transition-colors"
              >
                ✕
              </button>
            </div>
            <p className="label-cap text-xs text-muted-foreground mb-4">
              Drag or use arrows to reorder · Toggle visibility
            </p>
            <div className="space-y-1">
              {order.map((id, idx) => {
                const def = SECTION_DEFS.find(d => d.id === id);
                const s = layout[id];
                if (!def || !s) return null;
                return (
                  <div key={id}
                    className={`flex items-center gap-2 p-2 rounded-md border ${s.visible ? 'bg-card border-border' : 'bg-muted/40 border-dashed border-muted-foreground/30 opacity-60'}`}
                  >
                    <div className="flex flex-col gap-px">
                      <button onClick={() => { if (idx > 0) moveSection(id, order[idx - 1]) }}
                        className="text-muted-foreground hover:text-foreground p-0.5 rounded hover:bg-muted transition-colors"
                        title="Move up"
                      >
                        <ChevronUp size={11} />
                      </button>
                      <button onClick={() => { if (idx < order.length - 1) moveSection(id, order[idx + 1]) }}
                        className="text-muted-foreground hover:text-foreground p-0.5 rounded hover:bg-muted transition-colors"
                        title="Move down"
                      >
                        <ChevronDown size={11} />
                      </button>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={`font-mono text-sm ${s.visible ? '' : 'line-through'}`}>{def.label}</div>
                      <div className="label-cap text-[10px] truncate">{def.desc}</div>
                    </div>
                    <button onClick={() => toggleVisible(id)}
                      className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted transition-colors flex-shrink-0"
                      title={s.visible ? 'Hide' : 'Show'}
                    >
                      {s.visible ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                );
              })}
            </div>
            <button onClick={() => { resetLayout(); setShowCustomize(false) }}
              className="mt-4 w-full py-2 text-center font-mono text-[10px] uppercase tracking-widest text-muted-foreground hover:text-foreground border border-border rounded-md hover:bg-muted transition-colors"
            >
              Reset to default
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CollapsibleSection({ title, icon, color, isOpen, onToggle, children }) {
  return (
    <section className={`blocky bg-card p-2.5 sm:p-6 ${color || ""}`}>
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-1.5 w-full text-left cursor-pointer"
      >
        {icon && <span className="flex-shrink-0 text-muted-foreground">{icon}</span>}
        <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter flex-1">{title}</h3>
        <ChevronDown size={13} className={`flex-shrink-0 text-muted-foreground transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {isOpen && <div className="mt-2 sm:mt-4">{children}</div>}
    </section>
  );
}

function ActionTile({ onClick, icon, title, sub, testid, highlight, accent }) {
  const colorMap = {
    green: "section-bg-green", blue: "section-bg-blue", purple: "section-bg-purple",
    orange: "section-bg-orange", pink: "section-bg-pink", teal: "section-bg-teal",
  };
  return (
    <button
      data-testid={testid}
      onClick={onClick}
      className={`blocky blocky-lift p-2.5 text-left transition-colors ${highlight ? "bg-foreground text-background hover:bg-foreground/90" : accent ? `${colorMap[accent] || ""} hover:bg-muted` : "bg-card hover:bg-muted"}`}
    >
      <div className="flex items-center gap-1.5 mb-0">
        <span className={`inline-flex items-center justify-center w-7 h-7 rounded-md border ${highlight ? "border-background/30 bg-background/10" : "border-border bg-background"}`}>{icon}</span>
        <span className="font-mono uppercase tracking-widest text-[11px] sm:text-sm">{title}</span>
      </div>
      <p className={`text-[10px] mt-0.5 ${highlight ? "text-background/70" : "text-muted-foreground"}`}>{sub}</p>
    </button>
  );
}

function EmptyState({ onAdd }) {
  return (
    <div className="blocky bg-card p-6 sm:p-16 text-center">
      <img src="/icon.png" alt="" className="app-icon w-12 h-12 mx-auto mb-4" />
      <h2 className="font-display font-extrabold text-xl sm:text-3xl tracking-tighter mb-1">
        Start your first streak
      </h2>
      <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto mb-4">
        Pick what you're quitting — smoking, alcohol, social media, anything.
      </p>
      <Button
        data-testid="empty-add-btn"
        onClick={onAdd}
        className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase tracking-widest h-7 px-2"
      >
        <Plus size={12} className="mr-0.5" /> Start
      </Button>
    </div>
  );
}