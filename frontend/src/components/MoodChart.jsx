import React from "react";
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid } from "recharts";

export default function MoodChart({ checkins }) {
  // group by day, average mood last 14 days
  const buckets = {};
  const days = 14;
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    buckets[key] = { day: key.slice(5), values: [] };
  }
  checkins.forEach((c) => {
    const key = c.created_at.slice(0, 10);
    if (buckets[key]) buckets[key].values.push(c.mood);
  });
  const data = Object.values(buckets).map((b) => ({
    day: b.day,
    mood: b.values.length ? b.values.reduce((a, x) => a + x, 0) / b.values.length : 0,
  }));

  return (
    <div className="blocky bg-card p-3 sm:p-6">
      <h3 className="font-display font-extrabold text-base sm:text-xl tracking-tighter mb-0.5">Mood · 14d</h3>
      <p className="label-cap text-[9px] sm:text-[10px] mb-2">Higher is better</p>
      <div style={{ width: "100%", height: 140 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 10, right: 5, bottom: 0, left: -25 }}>
            <CartesianGrid stroke="#0000001A" vertical={false} />
            <XAxis dataKey="day" stroke="#121212" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
            <YAxis domain={[0, 5]} stroke="#121212" tick={{ fontSize: 10, fontFamily: "JetBrains Mono" }} />
            <Tooltip
              cursor={{ fill: "#0000000A" }}
              contentStyle={{
                background: "#FFFFFF",
                border: "1px solid #121212",
                borderRadius: 8,
                fontFamily: "JetBrains Mono",
                fontSize: 12,
              }}
            />
            <Bar dataKey="mood" fill="#121212" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
