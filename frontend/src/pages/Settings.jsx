import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { useAudio, MUSIC_TRACKS } from "@/lib/audio";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import ReminderSettings from "@/components/ReminderSettings";
import {
  Volume2, VolumeX, Music, Music2, Sparkles, Eye, EyeOff, KeyRound,
  Download, Trash2, Sun, Moon, ShieldCheck, Play, Upload, Bug
} from "lucide-react";

function Section({ title, icon: Icon, children, testid }) {
  return (
    <section data-testid={testid} className="blocky bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        {Icon && <Icon size={18} />}
        <h3 className="font-display font-extrabold text-xl tracking-tighter">{title}</h3>
      </div>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Row({ label, sub, right, last }) {
  return (
    <div className={`flex items-center justify-between gap-4 py-3 ${last ? "" : "border-b border-border"}`}>
      <div className="min-w-0">
        <div className="font-mono text-sm">{label}</div>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
      <div className="flex-shrink-0">{right}</div>
    </div>
  );
}

export default function Settings() {
  const { user, logout } = useAuth();
  const { theme, colorTheme, setColorTheme, toggle } = useTheme();
  const { settings, update, playSfx } = useAudio();
  const navigate = useNavigate();

  const [pwOld, setPwOld] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwBusy, setPwBusy] = useState(false);

  const [delPw, setDelPw] = useState("");
  const [delConfirm, setDelConfirm] = useState(false);
  const [delBusy, setDelBusy] = useState(false);

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
        <h1 className="font-display font-extrabold text-4xl tracking-tighter mb-3">Settings</h1>
        <p className="text-muted-foreground mb-6">
          Sign in to manage your account, audio preferences, and reminders.
        </p>
        <Link to="/login">
          <Button data-testid="settings-signin-cta" className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest">
            Sign in
          </Button>
        </Link>
        <div className="mt-8">
          <Section title="Audio" icon={Volume2} testid="settings-audio-guest">
            <AudioControls />
          </Section>
        </div>
      </main>
    );
  }

  const changePassword = async () => {
    if (!pwOld || !pwNew) return;
    setPwBusy(true);
    try {
      await api.post("/auth/change-password", { old_password: pwOld, new_password: pwNew });
      toast.success("Password updated");
      setPwOld(""); setPwNew("");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not change password");
    } finally { setPwBusy(false); }
  };

  const exportData = async () => {
    try {
      const { data } = await api.get("/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quitwell-export-${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Your data is downloading");
    } catch {
      toast.error("Could not export data");
    }
  };

  const deleteAccount = async () => {
    if (!delConfirm || !delPw) {
      toast.error("Type your password and tick the confirm box");
      return;
    }
    setDelBusy(true);
    try {
      await api.post("/auth/delete-account", { password: delPw });
      toast.success("Account deleted");
      logout();
      navigate("/");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not delete account");
    } finally { setDelBusy(false); }
  };

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-4xl sm:text-5xl tracking-tighter mb-1">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as <span className="font-mono">{user.email}</span>
        </p>
      </div>

      {/* Audio */}
      <Section title="Audio" icon={settings.master_volume > 0 ? Volume2 : VolumeX} testid="settings-audio">
        <AudioControls />
      </Section>

      {/* Appearance */}
      <Section title="Appearance" icon={theme === "dark" ? Moon : Sun} testid="settings-appearance">
        <Row
          label={`${theme === "dark" ? "Dark" : "Light"} mode`}
          sub="Affects this device only"
          right={
            <button
              data-testid="settings-theme-toggle"
              onClick={toggle}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border hover:border-foreground font-mono text-xs uppercase tracking-widest"
            >
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
              Switch to {theme === "dark" ? "light" : "dark"}
            </button>
          }
        />
        <Row
          last
          label="Color theme"
          sub="Choose your accent color"
          right={
            <div className="flex gap-1.5 flex-wrap justify-end">
              {[
                { id: "default", color: "#84CC16" },
                { id: "forest", color: "#22C55E" },
                { id: "sunset", color: "#EA580C" },
                { id: "midnight", color: "#3B82F6" },
                { id: "aurora", color: "#A855F7" },
                { id: "slate", color: "#14B8A6" },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setColorTheme(t.id)}
                  className={`w-7 h-7 rounded-full border-2 transition-all ${
                    colorTheme === t.id ? "border-foreground scale-110" : "border-border hover:border-muted-foreground"
                  }`}
                  style={{ backgroundColor: t.color }}
                  title={t.id.charAt(0).toUpperCase() + t.id.slice(1)}
                />
              ))}
            </div>
          }
        />
      </Section>

      {/* Privacy */}
      <Section title="Privacy" icon={ShieldCheck} testid="settings-privacy">
        <Row
          last
          label="Hide my name on the leaderboard"
          sub={settings.display_name_private ? "You appear as Anonymous to other players" : "Other players see your first name"}
          right={
            <Switch
              data-testid="settings-private-toggle"
              checked={!!settings.display_name_private}
              onCheckedChange={(v) => {
                update({ display_name_private: v });
                playSfx("click");
                toast.success(v ? "You're now anonymous on the leaderboard" : "Your name will show on the leaderboard");
              }}
            />
          }
        />
      </Section>

      {/* Reminders (reuse) */}
      <ReminderSettings />

      {/* Account */}
      <Section title="Account" icon={KeyRound} testid="settings-account">
        <div className="py-3 border-b border-border">
          <Label className="label-cap">Change password</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
            <Input
              data-testid="settings-pw-old"
              type="password"
              placeholder="Current password"
              value={pwOld}
              onChange={(e) => setPwOld(e.target.value)}
              className="rounded-md border-border focus-visible:ring-foreground"
            />
            <Input
              data-testid="settings-pw-new"
              type="password"
              placeholder="New password (min 6)"
              value={pwNew}
              onChange={(e) => setPwNew(e.target.value)}
              className="rounded-md border-border focus-visible:ring-foreground"
            />
          </div>
          <Button
            data-testid="settings-pw-submit"
            onClick={changePassword}
            disabled={pwBusy || !pwOld || pwNew.length < 6}
            className="mt-2 rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            {pwBusy ? "Updating..." : "Update password"}
          </Button>
        </div>

        <Row
          label="Export my data"
          sub="Download a JSON of everything: streaks, check-ins, cravings, points"
          right={
            <Button
              data-testid="settings-export"
              onClick={exportData}
              variant="outline"
              className="rounded-md border-border hover:border-foreground font-mono text-xs uppercase tracking-widest"
            >
              <Download size={14} className="mr-1.5" /> Export
            </Button>
          }
        />

        <Row
          label="Import data"
          sub="Upload a JSON export from QuitWell to restore your data"
          right={
            <>
              <input
                type="file"
                accept=".json"
                id="import-file"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const text = await file.text();
                    const payload = JSON.parse(text);
                    const { data } = await api.post("/me/import", payload);
                    toast.success(`Imported: ${data.imported.addictions} addictions, ${data.imported.checkins} check-ins, ${data.imported.cravings} cravings`);
                  } catch (err) {
                    toast.error("Invalid file or import failed");
                  }
                  e.target.value = "";
                }}
              />
              <Button
                data-testid="settings-import"
                onClick={() => document.getElementById("import-file")?.click()}
                variant="outline"
                className="rounded-md border-border hover:border-foreground font-mono text-xs uppercase tracking-widest"
              >
                <Download size={14} className="mr-1.5 rotate-180" /> Import
              </Button>
            </>
          }
        />

        <Row
          label="Report a bug"
          sub="Found something broken? Let us know."
          right={
            <Link to="/bugs">
              <Button variant="outline" className="rounded-md border-border hover:border-foreground font-mono text-xs uppercase tracking-widest">
                Report
              </Button>
            </Link>
          }
        />

        <div className="py-3">
          <Label className="label-cap text-destructive">Danger zone</Label>
          <p className="text-xs text-muted-foreground mt-1 mb-2">
            Permanently deletes your account and all data. Cannot be undone.
          </p>
          <div className="space-y-2">
            <Input
              data-testid="settings-delete-pw"
              type="password"
              placeholder="Type your password to confirm"
              value={delPw}
              onChange={(e) => setDelPw(e.target.value)}
              className="rounded-md border-border focus-visible:ring-destructive"
            />
            <label className="flex items-center gap-2 text-xs font-mono">
              <input
                data-testid="settings-delete-confirm"
                type="checkbox"
                checked={delConfirm}
                onChange={(e) => setDelConfirm(e.target.checked)}
              />
              I understand this deletes everything forever.
            </label>
            <Button
              data-testid="settings-delete-submit"
              onClick={deleteAccount}
              disabled={delBusy || !delPw || !delConfirm}
              variant="outline"
              className="rounded-md border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground font-mono text-xs uppercase tracking-widest"
            >
              <Trash2 size={14} className="mr-1.5" />
              {delBusy ? "Deleting..." : "Delete my account"}
            </Button>
          </div>
        </div>
      </Section>
    </main>
  );
}

function AudioControls() {
  const { settings, update, playSfx } = useAudio();
  return (
    <>
      <Row
        label="Master volume"
        sub={`${Math.round(settings.master_volume * 100)}%`}
        right={
          <div className="w-40">
            <Slider
              data-testid="audio-master-volume"
              value={[Math.round(settings.master_volume * 100)]}
              min={0} max={100} step={1}
              onValueChange={([v]) => update({ master_volume: v / 100 })}
            />
          </div>
        }
      />
      <Row
        label="Sound effects"
        sub="Tap-ding, rank-up fanfare, check-in chimes"
        right={
          <Switch
            data-testid="audio-sfx-toggle"
            checked={!!settings.sfx_enabled}
            onCheckedChange={(v) => { update({ sfx_enabled: v }); if (v) setTimeout(() => playSfx("ding"), 100); }}
          />
        }
      />
      {settings.sfx_enabled && (
        <Row
          label="SFX volume"
          sub={`${Math.round(settings.sfx_volume * 100)}%`}
          right={
            <div className="w-40 flex items-center gap-2">
              <Slider
                data-testid="audio-sfx-volume"
                value={[Math.round(settings.sfx_volume * 100)]}
                min={0} max={100} step={1}
                onValueChange={([v]) => update({ sfx_volume: v / 100 })}
              />
              <button
                onClick={() => playSfx("ding")}
                data-testid="audio-sfx-preview"
                aria-label="Preview SFX"
                className="inline-flex items-center justify-center w-7 h-7 rounded-sm border border-border hover:border-foreground"
              >
                <Play size={12} />
              </button>
            </div>
          }
        />
      )}

      <Row
        label="Background music"
        sub="Calm, royalty-free, generated live in your browser"
        right={
          <Switch
            data-testid="audio-music-toggle"
            checked={!!settings.music_enabled}
            onCheckedChange={(v) => { update({ music_enabled: v }); if (v) playSfx("click"); }}
          />
        }
      />
      {settings.music_enabled && (
        <>
          <Row
            label="Music volume"
            sub={`${Math.round(settings.music_volume * 100)}%`}
            right={
              <div className="w-40">
                <Slider
                  data-testid="audio-music-volume"
                  value={[Math.round(settings.music_volume * 100)]}
                  min={0} max={100} step={1}
                  onValueChange={([v]) => update({ music_volume: v / 100 })}
                />
              </div>
            }
          />
          <div className="py-3" data-testid="audio-tracks-grid">
            <Label className="label-cap">Track</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
              {MUSIC_TRACKS.map((t) => {
                const active = settings.music_track === t.id;
                return (
                  <button
                    key={t.id}
                    data-testid={`audio-track-${t.id}`}
                    onClick={() => update({ music_track: t.id })}
                    className={`text-left p-3 rounded-md border transition-colors ${
                      active ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest">
                      {active ? <Music2 size={12} /> : <Music size={12} />}
                      {t.label}
                    </div>
                    <div className={`text-xs mt-1 ${active ? "opacity-80" : "text-muted-foreground"}`}>
                      {t.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      <Row
        last
        label="Preview a fanfare"
        sub="So you know what rank-ups sound like"
        right={
          <Button
            data-testid="audio-fanfare-preview"
            onClick={() => playSfx("fanfare")}
            variant="outline"
            className="rounded-md border-border hover:border-foreground font-mono text-xs uppercase tracking-widest"
          >
            <Sparkles size={14} className="mr-1.5" /> Play
          </Button>
        }
      />
    </>
  );
}
