import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { useDM } from "@/lib/dm";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sparkles, MessageCircle, Users, LogOut, User, Wind, Crown, Sun, Moon, Trophy, Settings as SettingsIcon, Mail, Award, BookOpen, Bug, BarChart3, Calculator, ChevronDown } from "lucide-react";

export default function Nav() {
  const { user, logout } = useAuth();
  const { unread } = useDM();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { theme, toggle } = useTheme();
  const loc = useLocation();
  const [rank, setRank] = useState(null);

  useEffect(() => {
    if (!user) { setRank(null); return; }
    api.get("/me/rank").then(({ data }) => setRank(data)).catch(() => {});
    const onFocus = () => api.get("/me/rank").then(({ data }) => setRank(data)).catch(() => {});
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, loc.pathname]);

  const [showMore, setShowMore] = useState(false);

  const link = (to, label, Icon) => {
    const active = loc.pathname === to;
    return (
      <Link
        to={to}
        data-testid={`nav-${label.toLowerCase()}`}
        className={`flex items-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-mono uppercase tracking-wider transition-colors ${
          active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
        }`}
      >
        <Icon size={13} />
        <span className="hidden lg:inline">{label}</span>
      </Link>
    );
  };

  const moreLink = (to, label, Icon) => {
    const active = loc.pathname === to;
    return (
      <Link
        to={to}
        onClick={() => setShowMore(false)}
        className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-mono transition-colors whitespace-nowrap ${
          active ? "bg-foreground text-background" : "text-foreground hover:bg-muted"
        }`}
      >
        <Icon size={15} className="text-muted-foreground" />
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto max-w-6xl px-2 sm:px-4 py-1.5 sm:py-2 flex items-center justify-between gap-1">
        <Link to="/" data-testid="nav-logo" className="flex items-center gap-2 group flex-shrink-0">
          <img src="/icon.png" alt="" className="app-icon w-6 sm:w-7 h-6 sm:h-7" />
          <span className="font-display font-extrabold text-lg sm:text-xl tracking-tighter hidden sm:inline">quitwell</span>
        </Link>
        <nav className="hidden md:flex items-center gap-1 overflow-x-auto">
          {link("/", "Home", Sparkles)}
          {link("/coach", "Coach", MessageCircle)}
          {link("/community", "Feed", Users)}
          {link("/leaderboard", "Ranks", Trophy)}
          {link("/badges", "Badges", Award)}
          {link("/journal", "Journal", BookOpen)}
          {(() => {
            const active = loc.pathname === "/dms";
            return (
              <Link
                to="/dms"
                data-testid="nav-dms"
                className={`relative flex items-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-mono uppercase tracking-wider transition-colors ${
                  active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Mail size={13} />
                <span className="hidden lg:inline">DMs</span>
                {unread > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex items-center justify-center min-w-[16px] h-4 rounded-full bg-accent text-accent-foreground text-[8px] font-mono-strong px-1">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
            );
          })()}
          {link("/settings", "Settings", SettingsIcon)}
          <button
            onClick={() => setShowMore(!showMore)}
            className="flex items-center gap-1 px-1.5 py-1.5 rounded-md text-[11px] font-mono uppercase tracking-wider transition-colors text-muted-foreground hover:text-foreground"
          >
            <ChevronDown size={13} />
            <span className="hidden lg:inline">More</span>
          </button>
        </nav>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            data-testid="theme-toggle"
            onClick={toggle}
            aria-label="Toggle theme"
            className="inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          {!user?.is_pro && (
            <Link to="/pro" data-testid="nav-pro">
              <Button className="h-8 px-2 rounded-md bg-accent text-accent-foreground hover:bg-accent/90 font-mono text-[11px] uppercase tracking-widest">
                <Crown size={12} className="mr-0.5" />
                <span className="hidden sm:inline">Pro</span>
              </Button>
            </Link>
          )}
          {user?.is_pro && (
            <Link to="/pro" data-testid="nav-pro-badge" className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-accent text-accent text-[11px] font-mono uppercase tracking-widest">
              <Crown size={11} /> Pro
            </Link>
          )}
          {user && rank && (
            <Link
              to="/leaderboard"
              data-testid="nav-rank-pill"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-mono uppercase tracking-widest"
              style={{
                borderColor: rank.color,
                color: rank.color,
                background: `${rank.color}14`,
              }}
              title={`${rank.label_full || rank.label} · ${rank.points} pts · #${rank.position}`}
            >
              <span className="font-mono-strong">{rank.division || ""}</span>
              <span className="hidden lg:inline">{rank.label}</span>
            </Link>
          )}
          {user ? (
            <>
              {(user.is_admin || user.is_moderator) && (
                <Link to="/admin" data-testid="nav-admin-link" className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-mono uppercase tracking-widest hover:bg-red-600/10 transition-colors ${
                  user.is_admin ? "border-red-600/40 text-red-500" : "border-blue-600/40 text-blue-500 hover:bg-blue-600/10"
                }`}>
                  <span className="text-[11px] font-bold">{user.is_admin ? "A" : "M"}</span> {user.is_admin ? "Admin" : "Mod"}
                </Link>
              )}
              <Link to="/profile" data-testid="nav-user-name" className="hidden xl:inline label-cap hover:text-foreground transition-colors">
                <User className="inline mr-0.5" size={11} />
                {user.name}
              </Link>
              <Button
                data-testid="nav-logout"
                onClick={() => setShowLogoutConfirm(true)}
                variant="ghost"
                className="h-8 px-2 text-muted-foreground hover:text-foreground"
              >
                <LogOut size={13} />
              </Button>
              <Dialog open={showLogoutConfirm} onOpenChange={setShowLogoutConfirm}>
                <DialogContent className="sm:max-w-xs">
                  <DialogHeader>
                    <DialogTitle>Sign out</DialogTitle>
                    <DialogDescription>Are you sure you want to sign out?</DialogDescription>
                  </DialogHeader>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setShowLogoutConfirm(false)}>Cancel</Button>
                    <Button onClick={() => { logout(); setShowLogoutConfirm(false); }}>Sign out</Button>
                  </div>
                </DialogContent>
              </Dialog>
            </>
          ) : (
            <Link to="/login" data-testid="nav-signin">
              <Button className="h-8 px-2 bg-foreground text-background hover:bg-foreground/90 rounded-md font-mono text-[11px] uppercase tracking-widest">
                Sign in
              </Button>
            </Link>
          )}
        </div>
      </div>
      {showMore && (
        <div className="animate-slide-down bg-card border-t border-border/50">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2.5 flex items-center gap-2 sm:gap-3 overflow-x-auto">
            {moreLink("/meditate", "Meditate", Wind)}
            <span className="w-px h-4 bg-border/50 flex-shrink-0" />
            {moreLink("/sobriety", "Sobriety Calc", Calculator)}
            <span className="w-px h-4 bg-border/50 flex-shrink-0" />
            {moreLink("/bugs", "Bug Report", Bug)}
            {user?.is_admin && <>
              <span className="w-px h-4 bg-border/50 flex-shrink-0" />
              {moreLink("/admin", "Analytics", BarChart3)}
            </>}
          </div>
        </div>
      )}
    </header>
  );
}
