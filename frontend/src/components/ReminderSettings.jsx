import React, { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Bell, Mail, BellOff, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  getNotifPermission,
  requestNotifPermission,
  loadReminder,
  saveReminder,
  scheduleNextReminder,
  pushSupported,
  enableWebPush,
  disableWebPush,
  getPushSubscription,
  sendTestPush,
} from "@/lib/notify";

export default function ReminderSettings() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [hour, setHour] = useState(9);
  const [emailOn, setEmailOn] = useState(false);
  const [pushOn, setPushOn] = useState(false);
  const [perm, setPerm] = useState(getNotifPermission());

  useEffect(() => {
    const local = loadReminder();
    if (local) { setEnabled(!!local.enabled); setHour(local.hour ?? 9); }
    if (user) {
      api.get("/reminders/prefs").then(({ data }) => {
        if (typeof data.enabled === "boolean") setEnabled(data.enabled);
        if (typeof data.hour === "number") setHour(data.hour);
        if (typeof data.email_enabled === "boolean") setEmailOn(data.email_enabled);
        if (typeof data.push_enabled === "boolean") setPushOn(data.push_enabled);
      }).catch(() => {});
    }
    getPushSubscription().then((s) => { if (s && !pushOn) setPushOn(true); }).catch(() => {});
    // eslint-disable-next-line
  }, [user]);

  const persistServer = async (patch) => {
    if (!user) return;
    try {
      await api.put("/reminders/prefs", {
        enabled: patch.enabled ?? enabled,
        hour: patch.hour ?? hour,
        email_enabled: patch.email_enabled ?? emailOn,
        push_enabled: patch.push_enabled ?? pushOn,
        timezone_offset_min: -new Date().getTimezoneOffset(),
      });
    } catch {/* ignore */}
  };

  const toggleEnabled = async (v) => {
    if (v && perm !== "granted") {
      const p = await requestNotifPermission();
      setPerm(p);
      if (p !== "granted") {
        toast.error("Browser notifications are blocked");
        return;
      }
    }
    setEnabled(v);
    saveReminder({ enabled: v, hour });
    await persistServer({ enabled: v });
    scheduleNextReminder();
    toast.success(v ? "Reminders on — you'll get a daily nudge" : "Reminders off");
  };

  const setHourAndSave = async (h) => {
    setHour(h);
    saveReminder({ enabled, hour: h });
    await persistServer({ hour: h });
    scheduleNextReminder();
  };

  const toggleEmail = async (v) => {
    setEmailOn(v);
    await persistServer({ email_enabled: v });
    toast.success(v ? "Email reminders enabled" : "Email reminders disabled");
  };

  const togglePush = async (v) => {
    try {
      if (v) {
        await enableWebPush();
        setPushOn(true);
        await persistServer({ push_enabled: true });
        toast.success("Web push enabled — works even when QuitWell isn't open");
      } else {
        await disableWebPush();
        setPushOn(false);
        await persistServer({ push_enabled: false });
        toast.success("Web push disabled");
      }
    } catch (e) {
      toast.error(e?.message || "Could not toggle web push");
    }
  };

  const sendTest = async () => {
    try {
      await api.post("/reminders/test");
      toast.success(`Test email sent to ${user.email}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not send test email");
    }
  };

  const sendPushTest = async () => {
    try {
      await sendTestPush();
      toast.success("Test push sent — check your notifications");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not send test push");
    }
  };

  return (
    <div className="blocky bg-card p-5 sm:p-6">
      <div className="flex items-center gap-2 mb-4">
        <Bell size={18} />
        <h3 className="font-display font-extrabold text-xl tracking-tighter">Daily reminders</h3>
      </div>

      <div className="flex items-center justify-between py-3 border-b border-border">
        <div>
          <div className="font-mono text-sm">Browser nudge</div>
          <p className="text-xs text-muted-foreground">Fires while QuitWell is open in a tab</p>
        </div>
        <Switch
          data-testid="reminder-browser-toggle"
          checked={enabled}
          onCheckedChange={toggleEnabled}
        />
      </div>

      <div className="py-3 border-b border-border">
        <Label className="label-cap">Reminder hour · {String(hour).padStart(2, "0")}:00</Label>
        <div className="grid grid-cols-12 gap-1 mt-2">
          {Array.from({ length: 24 }, (_, i) => (
            <button
              key={i}
              data-testid={`hour-${i}`}
              onClick={() => setHourAndSave(i)}
              className={`h-8 rounded-sm text-xs font-mono border transition-colors ${
                hour === i ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
              }`}
            >
              {i}
            </button>
          ))}
        </div>
      </div>

      {user && (
        <div className="py-3 border-b border-border">
          <div className="flex items-center justify-between mb-2">
            <div>
              <div className="font-mono text-sm flex items-center gap-2">
                <Smartphone size={14} /> Background push
              </div>
              <p className="text-xs text-muted-foreground">Works even when QuitWell is closed (web push)</p>
            </div>
            <Switch
              data-testid="reminder-push-toggle"
              checked={pushOn}
              onCheckedChange={togglePush}
              disabled={!pushSupported()}
            />
          </div>
          {pushOn && (
            <Button
              data-testid="reminder-push-test"
              onClick={sendPushTest}
              variant="outline"
              className="rounded-md border-border text-xs font-mono uppercase tracking-widest mt-1 hover:border-foreground"
            >
              Send test push now
            </Button>
          )}
          {!pushSupported() && (
            <p className="label-cap text-muted-foreground mt-1">Not supported in this browser</p>
          )}
        </div>
      )}

      <div className="py-3">
        {user ? (
          <>
            <div className="flex items-center justify-between mb-2">
              <div>
                <div className="font-mono text-sm flex items-center gap-2">
                  <Mail size={14} /> Email reminder
                </div>
                <p className="text-xs text-muted-foreground">Sent daily at your chosen hour to {user.email}</p>
              </div>
              <Switch
                data-testid="reminder-email-toggle"
                checked={emailOn}
                onCheckedChange={toggleEmail}
              />
            </div>
            <Button
              data-testid="reminder-test"
              onClick={sendTest}
              variant="outline"
              className="rounded-md border-border text-xs font-mono uppercase tracking-widest mt-2 hover:border-foreground"
            >
              Send test email now
            </Button>
          </>
        ) : (
          <p className="text-xs text-muted-foreground flex items-center gap-2">
            <BellOff size={14} /> Sign in to enable email + background push
          </p>
        )}
      </div>

      {perm === "denied" && (
        <p className="label-cap text-destructive mt-2">
          Browser notifications are blocked. Enable them in your browser settings to use this.
        </p>
      )}
    </div>
  );
}
