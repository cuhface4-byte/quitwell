import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { api } from "./api";

const KEY = "quitwell_audio_v1";

const DEFAULT_SETTINGS = {
  master_volume: 0.7,
  sfx_enabled: true,
  sfx_volume: 0.7,
  music_enabled: false,
  music_volume: 0.35,
  music_track: "lofi",
  display_name_private: false,
};

export const MUSIC_TRACKS = [
  { id: "lofi", label: "Lo-fi Pulse", desc: "Soft arpeggio with mellow bass" },
  { id: "ambient", label: "Ambient Drift", desc: "Slow drones, no rhythm" },
  { id: "forest", label: "Forest Mist", desc: "Wind, pads & distant birds" },
  { id: "rain", label: "Rain Pad", desc: "Steady rain hiss" },
];

const AudioCtx = createContext(null);

function readLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
function writeLocal(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export function AudioProvider({ children }) {
  const [settings, setSettings] = useState(readLocal);
  const ctxRef = useRef(null);
  const masterRef = useRef(null);
  const musicRef = useRef(null); // { stop, out }
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const ensureCtx = useCallback(() => {
    if (!ctxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctxRef.current = new AC();
      masterRef.current = ctxRef.current.createGain();
      masterRef.current.gain.value = settingsRef.current.master_volume;
      masterRef.current.connect(ctxRef.current.destination);
    }
    if (ctxRef.current.state === "suspended") {
      ctxRef.current.resume().catch(() => {});
    }
    return ctxRef.current;
  }, []);

  // Unlock audio on first user gesture
  useEffect(() => {
    const mark = () => { ensureCtx(); };
    window.addEventListener("pointerdown", mark);
    window.addEventListener("keydown", mark);
    return () => {
      window.removeEventListener("pointerdown", mark);
      window.removeEventListener("keydown", mark);
    };
  }, [ensureCtx]);

  // Global soft click SFX on any <button> element
  useEffect(() => {
    const onClick = (e) => {
      const s = settingsRef.current;
      if (!s.sfx_enabled) return;
      const tgt = e.target;
      if (!tgt || !tgt.closest) return;
      const btn = tgt.closest("button, a[role='button']");
      if (!btn) return;
      if (btn.getAttribute("data-no-sfx") === "true") return;
      try {
        const ctx = ctxRef.current;
        if (!ctx || ctx.state !== "running" || !masterRef.current) return;
        const now = ctx.currentTime;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(1400, now);
        o.frequency.exponentialRampToValueAtTime(700, now + 0.03);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.08 * s.sfx_volume, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
        o.connect(g); g.connect(masterRef.current);
        o.start(now); o.stop(now + 0.05);
      } catch { /* ignore */ }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Master volume react
  useEffect(() => {
    if (masterRef.current) masterRef.current.gain.value = settings.master_volume;
  }, [settings.master_volume]);

  // Sync from server once when token appears
  useEffect(() => {
    const token = localStorage.getItem("quitwell_token");
    if (!token) return;
    api.get("/me/settings").then(({ data }) => {
      setSettings((prev) => {
        const next = { ...prev, ...data };
        writeLocal(next);
        return next;
      });
    }).catch(() => {});
  }, []);

  const persistServer = useCallback((patch) => {
    const token = localStorage.getItem("quitwell_token");
    if (!token) return;
    const body = { ...settingsRef.current, ...patch };
    api.put("/me/settings", {
      display_name_private: !!body.display_name_private,
      sfx_enabled: !!body.sfx_enabled,
      music_enabled: !!body.music_enabled,
      sfx_volume: body.sfx_volume,
      music_volume: body.music_volume,
      master_volume: body.master_volume,
      music_track: body.music_track,
    }).catch(() => {});
  }, []);

  const update = useCallback((patch) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      writeLocal(next);
      return next;
    });
    persistServer(patch);
  }, [persistServer]);

  // ============ SFX ============
  const playSfx = useCallback((name) => {
    const s = settingsRef.current;
    if (!s.sfx_enabled) return;
    const ctx = ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const sfxGain = ctx.createGain();
    sfxGain.gain.value = s.sfx_volume;
    sfxGain.connect(masterRef.current);

    const burst = (freq, dur, type = "sine", peak = 0.3, startOffset = 0, filterFreq = null) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, now + startOffset);
      g.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
      let last = g;
      if (filterFreq) {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass"; lp.frequency.value = filterFreq;
        o.connect(lp); lp.connect(g);
      } else {
        o.connect(g);
      }
      last.connect(sfxGain);
      o.start(now + startOffset); o.stop(now + startOffset + dur + 0.05);
    };

    if (name === "click") {
      burst(1400, 0.045, "triangle", 0.12);
    } else if (name === "ding") {
      burst(880, 0.5, "sine", 0.35, 0);
      burst(1318.5, 0.5, "sine", 0.3, 0.08);
    } else if (name === "success") {
      [523.25, 659.25, 783.99].forEach((f, i) => burst(f, 0.4, "triangle", 0.32, i * 0.09));
    } else if (name === "sad") {
      [392.0, 329.6, 261.6].forEach((f, i) => burst(f, 0.5, "sine", 0.22, i * 0.14));
    } else if (name === "fanfare") {
      const notes = [261.6, 329.6, 392.0, 523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => burst(f, 0.6, "sawtooth", 0.28, i * 0.07, 2200));
      burst(1567.98, 1.2, "triangle", 0.42, notes.length * 0.07);
    }
  }, [ensureCtx]);

  // ============ Music ============
  const stopMusic = useCallback(() => {
    if (musicRef.current) {
      try { musicRef.current.stop(); } catch { /* ignore */ }
      musicRef.current = null;
    }
  }, []);

  const startMusic = useCallback((trackId) => {
    stopMusic();
    const s = settingsRef.current;
    if (!s.music_enabled) return;
    const ctx = ensureCtx();
    if (!ctx) return;
    const out = ctx.createGain();
    out.gain.value = s.music_volume;
    out.connect(masterRef.current);

    let cleanup = () => {};

    if (trackId === "rain") {
      const bufSize = 2 * ctx.sampleRate;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufSize; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.96300 * b1 + w * 0.2965164;
        b2 = 0.57000 * b2 + w * 1.0526913;
        ch[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buf; noise.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = 320;
      noise.connect(hp); hp.connect(out);
      noise.start();
      cleanup = () => { try { noise.stop(); } catch { /* ignore */ } };
    } else if (trackId === "forest") {
      const stops = [];
      const padOsc = ctx.createOscillator();
      const padOsc2 = ctx.createOscillator();
      padOsc.type = "sine"; padOsc.frequency.value = 196;
      padOsc2.type = "sine"; padOsc2.frequency.value = 246.94;
      const padGain = ctx.createGain(); padGain.gain.value = 0.18;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.1;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.08;
      lfo.connect(lfoGain); lfoGain.connect(padGain.gain);
      padOsc.connect(padGain); padOsc2.connect(padGain); padGain.connect(out);
      padOsc.start(); padOsc2.start(); lfo.start();
      stops.push(padOsc, padOsc2, lfo);

      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) ch[i] = (Math.random() * 2 - 1) * 0.5;
      const wind = ctx.createBufferSource(); wind.buffer = buf; wind.loop = true;
      const windFilt = ctx.createBiquadFilter();
      windFilt.type = "bandpass"; windFilt.frequency.value = 420; windFilt.Q.value = 0.6;
      const windGain = ctx.createGain(); windGain.gain.value = 0.06;
      wind.connect(windFilt); windFilt.connect(windGain); windGain.connect(out);
      wind.start();
      stops.push(wind);

      let birdTimer;
      const chirp = () => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const base = 1800 + Math.random() * 1400;
        const t = ctx.currentTime;
        o.type = "sine";
        o.frequency.setValueAtTime(base, t);
        o.frequency.exponentialRampToValueAtTime(base * 1.3, t + 0.08);
        o.frequency.exponentialRampToValueAtTime(base * 0.75, t + 0.18);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.1, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g); g.connect(out);
        o.start(t); o.stop(t + 0.25);
        birdTimer = setTimeout(chirp, 3500 + Math.random() * 6000);
      };
      birdTimer = setTimeout(chirp, 2500 + Math.random() * 3500);

      cleanup = () => {
        stops.forEach((n) => { try { n.stop(); } catch { /* ignore */ } });
        clearTimeout(birdTimer);
      };
    } else if (trackId === "ambient") {
      const notes = [146.83, 220.0, 293.66, 440.0];
      const stops = [];
      notes.forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = i % 2 === 0 ? "sine" : "triangle";
        o.frequency.value = f;
        g.gain.value = 0.09 / (i * 0.5 + 1);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.05 + i * 0.03;
        const lfoG = ctx.createGain(); lfoG.gain.value = 0.04;
        lfo.connect(lfoG); lfoG.connect(g.gain);
        o.connect(g); g.connect(out);
        o.start(); lfo.start();
        stops.push(o, lfo);
      });
      cleanup = () => { stops.forEach((n) => { try { n.stop(); } catch { /* ignore */ } }); };
    } else {
      // lofi
      const stops = [];
      const bass = ctx.createOscillator();
      const bg = ctx.createGain();
      bass.type = "sine"; bass.frequency.value = 110; bg.gain.value = 0.15;
      const bassFilt = ctx.createBiquadFilter();
      bassFilt.type = "lowpass"; bassFilt.frequency.value = 400;
      bass.connect(bassFilt); bassFilt.connect(bg); bg.connect(out);
      bass.start();
      stops.push(bass);

      const padOsc = ctx.createOscillator();
      const padG = ctx.createGain();
      padOsc.type = "triangle"; padOsc.frequency.value = 220; padG.gain.value = 0.06;
      padOsc.connect(padG); padG.connect(out);
      padOsc.start();
      stops.push(padOsc);

      const scale = [220.0, 261.6, 329.6, 392.0, 523.25];
      let step = 0;
      let timer;
      const tick = () => {
        const f = scale[step % scale.length];
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f;
        const t = ctx.currentTime;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
        o.connect(g); g.connect(out);
        o.start(t); o.stop(t + 0.85);
        step++;
        timer = setTimeout(tick, 700);
      };
      timer = setTimeout(tick, 100);

      cleanup = () => {
        stops.forEach((n) => { try { n.stop(); } catch { /* ignore */ } });
        clearTimeout(timer);
      };
    }

    musicRef.current = {
      stop: () => { try { cleanup(); } catch { /* ignore */ } try { out.disconnect(); } catch { /* ignore */ } },
      out,
    };
  }, [ensureCtx, stopMusic]);

  // React to music settings changes
  useEffect(() => {
    if (settings.music_enabled) {
      startMusic(settings.music_track);
    } else {
      stopMusic();
    }
    return () => {};
  }, [settings.music_enabled, settings.music_track, startMusic, stopMusic]);

  // React to music volume changes (without restart)
  useEffect(() => {
    if (musicRef.current && musicRef.current.out) {
      musicRef.current.out.gain.value = settings.music_volume;
    }
  }, [settings.music_volume]);

  const value = { settings, update, playSfx, startMusic, stopMusic };
  return <AudioCtx.Provider value={value}>{children}</AudioCtx.Provider>;
}

export const useAudio = () => useContext(AudioCtx) || {
  settings: DEFAULT_SETTINGS,
  update: () => {},
  playSfx: () => {},
  startMusic: () => {},
  stopMusic: () => {},
};
