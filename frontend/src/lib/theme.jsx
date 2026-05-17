import React, { createContext, useContext, useEffect, useState } from "react";

const ThemeContext = createContext({ theme: "light", colorTheme: "default", setTheme: () => {}, setColorTheme: () => {}, toggle: () => {} });

const KEY = "quitwell_theme";
const COLOR_KEY = "quitwell_color_theme";

export const COLOR_THEMES = [
  { id: "default", name: "Default", color: "#84CC16" },
  { id: "forest", name: "Forest Green", color: "#22C55E" },
  { id: "sunset", name: "Warm Sunset", color: "#EA580C" },
  { id: "midnight", name: "Ocean Blue", color: "#3B82F6" },
  { id: "aurora", name: "Purple Haze", color: "#A855F7" },
  { id: "slate", name: "Slate Teal", color: "#14B8A6" },
];

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  const [colorTheme, setColorThemeState] = useState(() => {
    const saved = localStorage.getItem(COLOR_KEY);
    if (COLOR_THEMES.find((t) => t.id === saved)) return saved;
    return "default";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", ...COLOR_THEMES.map((t) => "theme-" + t.id));
    if (theme === "dark") root.classList.add("dark");
    root.classList.add("theme-" + colorTheme);
    localStorage.setItem(KEY, theme);
    localStorage.setItem(COLOR_KEY, colorTheme);
  }, [theme, colorTheme]);

  const setTheme = (t) => setThemeState(t);
  const setColorTheme = (t) => setColorThemeState(t);
  const toggle = () => setThemeState((t) => (t === "dark" ? "light" : "dark"));

  return (
    <ThemeContext.Provider value={{ theme, colorTheme, setTheme, setColorTheme, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
