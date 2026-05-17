import React, { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { DollarSign, Calendar, BarChart3, TrendingDown, TrendingUp, Eye } from "lucide-react";

export default function SobrietyCalculator() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    api.get("/sobriety/summary").then(({ data }) => setData(data)).catch(() => {}).finally(() => setLoading(false));
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 text-center">
        <h1 className="font-display font-extrabold text-3xl tracking-tighter mb-2">Sobriety Calculator</h1>
        <p className="text-muted-foreground">Sign in to see your stats.</p>
      </div>
    );
  }

  if (loading) {
    return <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10"><p className="label-cap">Calculating...</p></div>;
  }

  if (!data || data.addictions === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 text-center">
        <h1 className="font-display font-extrabold text-3xl tracking-tighter mb-2">Sobriety Calculator</h1>
        <p className="text-muted-foreground">Create an addiction to see your stats.</p>
      </div>
    );
  }

  const totalHours = data.total_days * 24;
  const totalMinutes = totalHours * 60;
  const avgPerDay = data.total_days > 0 ? (data.money_saved / data.total_days).toFixed(2) : "0.00";

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tighter">Sobriety Calculator</h1>
        <p className="text-sm text-muted-foreground mt-1">See what you've gained since quitting</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard icon={Calendar} value={data.total_days} label="Total Days" />
        <StatCard icon={DollarSign} value={`$${data.money_saved}`} label="Money Saved" />
        <StatCard icon={TrendingDown} value={data.units_avoided} label="Units Avoided" />
        <StatCard icon={Eye} value={`$${avgPerDay}`} label="Avg Saved / Day" />
      </div>

      <div className="blocky bg-card p-5 sm:p-6">
        <h3 className="font-display font-extrabold text-xl tracking-tighter mb-4">Time Regained</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <TimeCard value={data.total_days} unit="days" />
          <TimeCard value={Math.floor(totalHours)} unit="hours" />
          <TimeCard value={Math.floor(totalMinutes)} unit="minutes" />
        </div>
      </div>

      {data.per_addiction.length > 1 && (
        <div className="blocky bg-card p-5 sm:p-6">
          <h3 className="font-display font-extrabold text-xl tracking-tighter mb-4">Per Addiction</h3>
          <div className="space-y-3">
            {data.per_addiction.map((a) => (
              <div key={a.id} className="flex items-center justify-between p-3 rounded-md border border-border">
                <div>
                  <div className="font-mono text-sm font-bold">{a.name}</div>
                  <div className="label-cap">{a.days} days</div>
                </div>
                <div className="text-right">
                  <div className="font-mono-strong text-accent">${a.money_saved}</div>
                  <div className="label-cap">{a.units_avoided} units avoided</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, value, label }) {
  return (
    <div className="blocky bg-card p-4 text-center">
      <Icon size={18} className="mx-auto mb-2 text-muted-foreground" />
      <div className="num-display text-2xl sm:text-3xl">{value}</div>
      <div className="label-cap mt-1">{label}</div>
    </div>
  );
}

function TimeCard({ value, unit }) {
  return (
    <div className="rounded-md border border-border p-4 text-center">
      <div className="num-display text-4xl sm:text-5xl">{value.toLocaleString()}</div>
      <div className="label-cap mt-1">{unit}</div>
    </div>
  );
}
