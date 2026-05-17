import React, { useState, useMemo, useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { useDM } from "@/lib/dm";
import { Sparkles, MessageCircle, Users, Trophy, Settings, Mail, Award, BookOpen, Calculator, Crown, Bug, Wind, Footprints, X, Shield, FileText, User } from "lucide-react";

const TABS = [
  { to: "/", label: "Home", Icon: Sparkles },
  { to: "/coach", label: "Coach", Icon: MessageCircle },
  { to: "/community", label: "Feed", Icon: Users },
  { to: "/leaderboard", label: "Ranks", Icon: Trophy },
  { to: "/settings", label: "Settings", Icon: Settings },
];

const SHEET_TABS = [
  { to: "/badges", label: "Badges", Icon: Award, color: "text-accent" },
  { to: "/dms", label: "DMs", Icon: Mail, color: "text-foreground" },
  { to: "/journal", label: "Journal", Icon: BookOpen, color: "text-blue-500" },
  { to: "/sobriety", label: "Calculator", Icon: Calculator, color: "text-teal-500" },
  { to: "/meditate", label: "Meditate", Icon: Wind, color: "text-purple-500" },
  { to: "/steps", label: "Steps", Icon: Footprints, color: "text-orange-500" },
  { to: "/bugs", label: "Bug Report", Icon: Bug, color: "text-pink-500" },
  { to: "/profile", label: "Profile", Icon: User, color: "text-foreground" },
  { to: "/privacy", label: "Privacy", Icon: Shield, color: "text-muted-foreground" },
  { to: "/terms", label: "Terms", Icon: FileText, color: "text-muted-foreground" },
];

export default function BottomNav() {
  const { user } = useAuth();
  const { unread } = useDM();
  const loc = useLocation();
  const [showSheet, setShowSheet] = useState(false);

  const activeTab = (to) => loc.pathname === to;
  const isPro = !!user?.is_pro;

  /* Cycle through sheet items as a floating preview above More */
  const available = useMemo(() => SHEET_TABS.filter((t) => !activeTab(t.to)), [loc.pathname]);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [fade, setFade] = useState(true);
  const timerRef = useRef(null);
  useEffect(() => {
    if (available.length === 0) return;
    timerRef.current = setInterval(() => {
      setFade(false);
      setTimeout(() => {
        setPreviewIdx((i) => (i + 1) % available.length);
        setFade(true);
      }, 200);
    }, 3000);
    return () => clearInterval(timerRef.current);
  }, [available.length]);
  const previewItem = available[previewIdx] || SHEET_TABS[0];

  const hidden = ["/login", "/register", "/pro/success"].includes(loc.pathname);
  if (hidden) return null;

  return (
    <>
      <nav className="fixed bottom-0 left-0 right-0 z-50 border-t border-border bg-background/95 backdrop-blur-md md:hidden safe-area-bottom">
        <div className="flex items-center justify-around h-16">
          {TABS.map(({ to, label, Icon }) => {
            return (
              <Link
                key={to}
                to={to}
                className={`flex flex-col items-center justify-center gap-0.5 min-w-0 px-2 py-1.5 rounded-md transition-colors ${
                  activeTab(to) ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon size={20} className={activeTab(to) ? "drop-shadow-sm" : ""} />
                <span className="text-[10px] font-mono uppercase tracking-widest leading-tight">{label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setShowSheet(true)}
            className={`flex flex-col items-center justify-center gap-0.5 min-w-0 px-2 py-1.5 rounded-md transition-colors relative ${
              showSheet ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <div className="relative">
              <span className="font-mono text-xs font-bold tracking-wider">···</span>
              {unread > 0 && (
                <span className="absolute -top-1.5 -right-2.5 inline-flex items-center justify-center min-w-[16px] h-4 rounded-full bg-accent text-accent-foreground text-[8px] font-mono-strong px-1">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
              {!isPro && unread === 0 && (
                <span className="absolute -top-1.5 -right-2.5 w-2 h-2 rounded-full bg-accent animate-pulse" />
              )}
            </div>
            <span className="text-[10px] font-mono uppercase tracking-widest leading-tight">More</span>
            {/* floating preview pill above button — fades every 3s */}
            {previewItem && (
              <div
                onClick={(e) => { e.stopPropagation(); setShowSheet(true); }}
                className={`absolute -top-5 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-0.5 rounded-full border border-border bg-card whitespace-nowrap cursor-pointer transition-opacity duration-200 ${fade ? "opacity-90 hover:opacity-100" : "opacity-0"}`}
              >
                {React.createElement(previewItem.Icon, { size: 10, className: previewItem.color || "text-muted-foreground" })}
                <span className="text-[8px] font-mono uppercase tracking-widest text-muted-foreground">{previewItem.label}</span>
              </div>
            )}
          </button>
        </div>
      </nav>

      {/* Bottom sheet overlay */}
      {showSheet && (
        <>
          <div className="fixed inset-0 z-50 bg-black/40 animate-fade-in md:hidden" onClick={() => setShowSheet(false)} />
          <div className="fixed bottom-0 left-0 right-0 z-50 bg-card border-t border-border rounded-t-2xl animate-slide-up md:hidden safe-area-bottom pb-4">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">More</span>
                {!isPro && (
                  <span className="label-cap badge-green px-1.5 py-0.5 rounded text-[9px]">new</span>
                )}
              </div>
              <button
                onClick={() => setShowSheet(false)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-3 pb-2 space-y-0.5">
              {!isPro && (
                <Link
                  to="/pro"
                  onClick={() => setShowSheet(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-md bg-accent/10 border border-accent/20 text-accent-foreground font-mono text-sm font-bold transition-colors hover:bg-accent/20"
                >
                  <Crown size={18} className="text-accent" />
                  <div className="flex-1">
                    <div className="font-mono uppercase tracking-widest text-xs">Go Pro</div>
                    <div className="text-[10px] opacity-70">Unlock unlimited streaks & more</div>
                  </div>
                  <span className="label-cap badge-green px-2 py-0.5 rounded text-[10px]">$8.00</span>
                </Link>
              )}
              {SHEET_TABS.map(({ to, label, Icon, color }) => (
                <Link
                  key={to}
                  to={to}
                  onClick={() => setShowSheet(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-mono transition-colors ${
                    activeTab(to) ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <div className={`w-7 h-7 rounded-md flex items-center justify-center border border-border ${activeTab(to) ? "border-background/20" : ""}`}>
                    <Icon size={15} className={activeTab(to) ? "" : color} />
                  </div>
                  <span className="flex items-center gap-2">
                    {label}
                    {to === "/dms" && unread > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-accent text-accent-foreground text-[9px] font-mono-strong px-1">
                        {unread > 99 ? "99+" : unread}
                      </span>
                    )}
                  </span>
                </Link>
              ))}
              {(user?.is_admin || user?.is_moderator) && (
                <Link
                  to="/admin"
                  onClick={() => setShowSheet(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-mono transition-colors ${
                    activeTab("/admin") ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  }`}
                >
                  <div className="w-7 h-7 rounded-md flex items-center justify-center border border-border">
                    <span className={`text-[10px] font-bold ${user?.is_admin ? "text-red-500" : "text-blue-500"}`}>{user?.is_admin ? "A" : "M"}</span>
                  </div>
                  {user?.is_admin ? "Admin" : "Mod"}
                </Link>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}