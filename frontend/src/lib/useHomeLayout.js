import { useState, useCallback } from "react";

const STORAGE_KEY = "quitwell-home-v3";

export const SECTION_DEFS = [
  { id: "rank", label: "Rank Card", desc: "Your rank and points" },
  { id: "panic", label: "Panic Button", desc: "Breathe with me" },
  { id: "streak", label: "Streak Hero", desc: "Day counter & money saved" },
  { id: "share", label: "Share Streak", desc: "Share your progress" },
  { id: "themes", label: "Card Themes", desc: "Change share card style" },
  { id: "actions", label: "Actions", desc: "Check-in, craving, coach, edit" },
  { id: "recent", label: "Recent Activity", desc: "Latest check-ins & cravings" },
  { id: "achievements", label: "Achievements", desc: "Streak milestones" },
  { id: "links", label: "Quick Links", desc: "Sobriety, badges, journal" },
  { id: "danger", label: "Danger Zone", desc: "Edit, reset, remove streak" },
];

const DEFAULT_ORDER = SECTION_DEFS.map((s) => s.id);
const DEFAULT_COLLAPSED = ["themes", "recent", "achievements"];

function getDefaults() {
  const layout = {};
  DEFAULT_ORDER.forEach((id, i) => {
    layout[id] = { visible: true, order: i, collapsed: DEFAULT_COLLAPSED.includes(id) };
  });
  return { layout, order: DEFAULT_ORDER };
}

export default function useHomeLayout() {
  const [state, setState] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.layout && parsed.order) return parsed;
      }
    } catch {}
    return getDefaults();
  });

  const persist = useCallback((newState) => {
    setState(newState);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(newState)); } catch {}
  }, []);

  const { layout, order } = state;
  const sortedVisible = order.filter((id) => layout[id]?.visible !== false);
  const hiddenIds = order.filter((id) => layout[id]?.visible === false);

  const toggleVisible = useCallback((id) => {
    const newLayout = { ...layout, [id]: { ...layout[id], visible: !layout[id]?.visible } };
    persist({ ...state, layout: newLayout });
  }, [layout, state, persist]);

  const toggleCollapsed = useCallback((id) => {
    const newLayout = { ...layout, [id]: { ...layout[id], collapsed: !layout[id]?.collapsed } };
    persist({ ...state, layout: newLayout });
  }, [layout, state, persist]);

  const moveSection = useCallback((fromId, toId) => {
    const idx = order.indexOf(fromId);
    const toIdx = order.indexOf(toId);
    if (idx === -1 || toIdx === -1) return;
    const newOrder = [...order];
    newOrder.splice(idx, 1);
    newOrder.splice(toIdx, 0, fromId);
    persist({ ...state, order: newOrder });
  }, [order, state, persist]);

  const reset = useCallback(() => {
    persist(getDefaults());
  }, [persist]);

  return { layout, order, sortedVisible, hiddenIds, toggleVisible, toggleCollapsed, moveSection, reset };
}