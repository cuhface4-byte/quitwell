import React, { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { toast } from "sonner";
import { Footprints, Smartphone, Play, Pause, RotateCcw, Pencil } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid, ReferenceLine } from "recharts";

const todayKey = () => new Date().toISOString().slice(0, 10);
const LOCAL_KEY = "quitwell_steps_local";

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}"); } catch { return {}; }
}
function saveLocal(map) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(map));
}

// Simple peak-detection step counter from accelerometer magnitude.
function useStepCounter() {
  const [steps, setSteps] = useState(0);
  const [running, setRunning] = useState(false);
  const lastPeak = useRef(0);
  const lastMag = useRef(1);
  const handler = useRef(null);

  const onMotion = (e) => {
    const a = e.accelerationIncludingGravity || e.acceleration;
    if (!a) return;
    const m = Math.sqrt((a.x || 0) ** 2 + (a.y || 0) ** 2 + (a.z || 0) ** 2);
    const now = Date.now();
    // Peak: magnitude jumps above a threshold AND at least 300ms since last
    if (m - lastMag.current > 1.4 && now - lastPeak.current > 300) {
      lastPeak.current = now;
      setSteps((s) => s + 1);
    }
    lastMag.current = m;
  };

  const start = async () => {
    if (typeof DeviceMotionEvent === "undefined") {
      throw new Error("Your device has no motion sensor");
    }
    if (typeof DeviceMotionEvent.requestPermission === "function") {
      const p = await DeviceMotionEvent.requestPermission();
      if (p !== "granted") throw new Error("Motion permission denied");
    }
    handler.current = onMotion;
    window.addEventListener("devicemotion", handler.current);
    setRunning(true);
  };
  const stop = () => {
    if (handler.current) window.removeEventListener("devicemotion", handler.current);
    handler.current = null;
    setRunning(false);
  };
  const reset = () => setSteps(0);

  useEffect(() => () => stop(), []);

  return { steps, running, start, stop, reset };
}

export default function Steps() {
  const [goal, setGoal] = useState(() => parseInt(localStorage.getItem("quitwell_step_goal") || "8000", 10));
  const [history, setHistory] = useState([]);
  const [manual, setManual] = useState("");
  const [savedToday, setSavedToday] = useState(0);
  const { steps, running, start, stop, reset } = useStepCounter();
  const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

  // Bootstrap: load 14 days history (server first, fallback local)
  const load = async () => {
    try {
      const { data } = await api.get(`/steps?days=14`);
      setHistory(data);
      const today = data.find((r) => r.date === todayKey());
      if (today) setSavedToday(today.count);
    } catch {
      const local = loadLocal();
      const out = Object.entries(local).map(([date, count]) => ({ date, count }));
      setHistory(out);
      setSavedToday(local[todayKey()] || 0);
    }
  };
  useEffect(() => { load(); }, []);

  // Persist current live count whenever it changes
  useEffect(() => {
    if (!running) return;
    const total = savedToday + steps;
    const m = loadLocal();
    m[todayKey()] = total;
    saveLocal(m);
    api.post("/steps", { date: todayKey(), count: total, goal }).then(({ data }) => {
      if (data.awarded_points > 0) {
        toast.success(`Goal hit · +${data.awarded_points} points`, { duration: 5000 });
      }
    }).catch(() => {});
  }, [steps, running, savedToday, goal]);

  const saveManual = async () => {
    const n = parseInt(manual, 10);
    if (!Number.isFinite(n) || n < 0) return;
    try {
      const { data } = await api.post("/steps", { date: todayKey(), count: n, goal });
      setSavedToday(n);
      const m = loadLocal(); m[todayKey()] = n; saveLocal(m);
      setManual("");
      if (data.awarded_points > 0) {
        toast.success(`Goal hit · +${data.awarded_points} points`, { duration: 5000 });
      } else {
        toast.success("Steps saved");
      }
      load();
    } catch {
      toast.error("Could not save");
    }
  };

  const stopAndSave = () => {
    stop();
    reset();
    toast.success(`Saved · ${savedToday + steps} steps today`);
    setSavedToday((s) => s + steps);
    load();
  };

  const total = savedToday + (running ? steps : 0);
  const pct = Math.min(100, Math.round((total / goal) * 100));

  // build 14-day chart data (zero-fill missing)
  const chartData = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const found = history.find((r) => r.date === key);
    chartData.push({ day: key.slice(5), count: key === todayKey() ? total : (found?.count || 0) });
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter">Steps</h1>
        <p className="label-cap mt-1">Walking soothes the body & resets the urge cycle</p>
      </div>

      {/* Today card */}
      <section className="blocky bg-card p-5 sm:p-7">
        <div className="flex items-baseline justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Footprints size={18} />
            <span className="label-cap">Today</span>
          </div>
          <span className="label-cap">{pct}% of goal</span>
        </div>
        <div className="flex items-baseline gap-2 mt-1">
          <span data-testid="steps-total" className="num-display text-5xl sm:text-7xl">{total.toLocaleString()}</span>
          <span className="font-display text-lg text-muted-foreground">/ {goal.toLocaleString()}</span>
        </div>

        <div className="mt-4 h-2 w-full bg-muted rounded-full overflow-hidden">
          <div
            className="h-full bg-foreground transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>

        {/* Live tracking */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {isMobile ? (
            running ? (
              <>
                <Button
                  data-testid="steps-stop"
                  onClick={stopAndSave}
                  className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
                >
                  <Pause size={14} className="mr-2" /> Stop tracking
                </Button>
                <span className="label-cap text-accent">● live · +{steps} this session</span>
              </>
            ) : (
              <Button
                data-testid="steps-start"
                onClick={async () => {
                  try { await start(); } catch (e) { toast.error(e.message); }
                }}
                className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
              >
                <Play size={14} className="mr-2" /> Start tracking (phone)
              </Button>
            )
          ) : (
            <span className="label-cap text-muted-foreground inline-flex items-center gap-1.5">
              <Smartphone size={12} /> Live tracking is mobile-only · enter manually below
            </span>
          )}
        </div>

        {/* Manual entry */}
        <div className="mt-5 pt-5 border-t border-border">
          <Label className="label-cap">Manual entry</Label>
          <div className="flex gap-2 mt-2">
            <Input
              data-testid="steps-manual"
              type="number"
              min={0}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder={`e.g. ${goal}`}
              className="rounded-md border-border focus-visible:ring-foreground"
            />
            <Button
              data-testid="steps-save-manual"
              onClick={saveManual}
              variant="outline"
              className="rounded-md border-border hover:border-foreground font-mono text-xs uppercase tracking-widest"
            >
              <Pencil size={14} className="mr-2" /> Save
            </Button>
          </div>
        </div>

        {/* Goal slider */}
        <div className="mt-5 pt-5 border-t border-border">
          <Label className="label-cap">Daily goal · {goal.toLocaleString()} steps</Label>
          <div className="mt-3">
            <Slider
              data-testid="steps-goal"
              value={[goal]}
              min={2000}
              max={20000}
              step={500}
              onValueChange={([v]) => {
                setGoal(v);
                localStorage.setItem("quitwell_step_goal", String(v));
              }}
            />
          </div>
        </div>
      </section>

      {/* 14-day chart */}
      <section className="blocky bg-card p-5">
        <h3 className="font-display font-extrabold text-xl tracking-tighter mb-1">Last 14 days</h3>
        <p className="label-cap mb-3">Each bar = one day</p>
        <div style={{ width: "100%", height: 220 }}>
          <ResponsiveContainer>
            <BarChart data={chartData} margin={{ top: 10, right: 5, bottom: 0, left: -5 }}>
              <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="day" stroke="hsl(var(--foreground))" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
              <YAxis stroke="hsl(var(--foreground))" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
              <Tooltip
                cursor={{ fill: "hsl(var(--muted))" }}
                contentStyle={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--foreground))",
                  borderRadius: 8,
                  fontFamily: "JetBrains Mono",
                  fontSize: 12,
                  color: "hsl(var(--foreground))",
                }}
              />
              <ReferenceLine y={goal} stroke="hsl(var(--accent))" strokeDasharray="4 4" />
              <Bar dataKey="count" fill="hsl(var(--foreground))" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <p className="label-cap text-center text-muted-foreground">
        Phone accelerometer-based · best when phone is in your pocket while walking
      </p>
    </div>
  );
}
