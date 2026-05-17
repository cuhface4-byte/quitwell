import React, { useEffect, useState } from "react";

function diff(quitISO) {
  const start = new Date(quitISO).getTime();
  let ms = Math.max(0, Date.now() - start);
  const days = Math.floor(ms / 86400000); ms -= days * 86400000;
  const hours = Math.floor(ms / 3600000); ms -= hours * 3600000;
  const minutes = Math.floor(ms / 60000); ms -= minutes * 60000;
  const seconds = Math.floor(ms / 1000);
  return { days, hours, minutes, seconds };
}

export default function StreakHero({ addiction }) {
  const [t, setT] = useState(() => diff(addiction.quit_date));
  useEffect(() => {
    const id = setInterval(() => setT(diff(addiction.quit_date)), 1000);
    return () => clearInterval(id);
  }, [addiction.quit_date]);

  const moneySaved = ((addiction.daily_cost || 0) * (t.days + t.hours / 24)).toFixed(2);

  return (
    <section
      data-testid="streak-hero"
      className="blocky bg-card p-4 sm:p-10"
    >
      <div className="flex items-start justify-between gap-2 mb-3 sm:mb-6">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-accent" />
          <span className="label-cap text-[9px] sm:text-[10px]">Clean from {addiction.name}</span>
        </div>
        <div className="text-right">
          <div className="label-cap text-[9px] sm:text-[10px]">Saved</div>
          <div data-testid="streak-saved" className="font-mono-strong text-xs sm:text-xl tabular-nums">
            ${moneySaved}
          </div>
        </div>
      </div>

      <div className="flex items-baseline gap-1 sm:gap-2 flex-wrap">
        <span data-testid="streak-days" className="num-display text-4xl sm:text-9xl text-foreground">
          {t.days}
        </span>
        <span className="font-display text-base sm:text-3xl text-muted-foreground ml-1.5">days</span>
      </div>

      <div className="hairline mt-3 sm:mt-6 pt-2 sm:pt-4 grid grid-cols-3 gap-2 sm:gap-4 max-w-md">
        <Cell value={t.hours} label="hrs" testid="streak-hours" />
        <Cell value={t.minutes} label="min" testid="streak-minutes" />
        <Cell value={t.seconds} label="sec" testid="streak-seconds" />
      </div>
    </section>
  );
}

function Cell({ value, label, testid }) {
  return (
    <div>
      <div data-testid={testid} className="num-display text-lg sm:text-3xl text-foreground tabular-nums">
        {String(value).padStart(2, "0")}
      </div>
      <div className="label-cap mt-0 text-[9px] sm:text-[10px]">{label}</div>
    </div>
  );
}
