import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from "react";
import { api } from "./api";
import { useAuth } from "./auth";

const DMContext = createContext({ unread: 0 });

export function DMProvider({ children }) {
  const { user } = useAuth();
  const [unread, setUnread] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const prevUnread = useRef(0);
  const ready = useRef(false);

  const dismiss = useCallback((id) => {
    setNotifications((n) => n.filter((x) => x.id !== id));
  }, []);

  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) QuitWell` : "QuitWell";
  }, [unread]);

  useEffect(() => {
    if (!user) { setUnread(0); prevUnread.current = 0; ready.current = false; setNotifications([]); document.title = "QuitWell"; return; }

    const poll = async () => {
      try {
        const { data } = await api.get("/dm/unread");
        setUnread(data.unread);
        if (ready.current && data.unread > prevUnread.current) {
          try {
            const { data: convs } = await api.get("/dm/conversations");
            const newOnes = convs.filter((c) => c.unread > 0);
            if (newOnes.length > 0) {
              const c = newOnes[0];
              const id = Date.now() + Math.random();
              setNotifications((n) => [...n.slice(-4), { id, name: c.name, text: c.last_message }]);
              setTimeout(() => dismiss(id), 5000);
            }
          } catch {}
        }
        prevUnread.current = data.unread;
        ready.current = true;
      } catch {}
    };

    poll();
    const interval = setInterval(poll, 5000);
    return () => clearInterval(interval);
  }, [user, dismiss]);

  return (
    <DMContext.Provider value={{ unread, notifications, dismiss }}>
      {children}
    </DMContext.Provider>
  );
}

export const useDM = () => useContext(DMContext);
