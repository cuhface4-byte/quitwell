import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useDM } from "@/lib/dm";
import { useAudio } from "@/lib/audio";
import { X, MessageCircle } from "lucide-react";

export default function DMNotifications() {
  const { notifications, dismiss } = useDM();
  const { playSfx } = useAudio();
  const navigate = useNavigate();
  const prevCount = useRef(notifications.length);

  useEffect(() => {
    if (notifications.length > prevCount.current) {
      playSfx("ding");
    }
    prevCount.current = notifications.length;
  }, [notifications, playSfx]);

  if (notifications.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-xs w-full pointer-events-none">
      {[...notifications].reverse().map((n) => (
        <div
          key={n.id}
          onClick={() => { navigate("/dms"); dismiss(n.id); }}
          className="pointer-events-auto bg-card border border-border rounded-lg shadow-lg p-3 animate-slide-up flex gap-2 items-start cursor-pointer hover:bg-muted transition-colors"
        >
          <MessageCircle size={16} className="mt-0.5 text-accent flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="font-mono text-xs font-bold truncate">{n.name}</div>
            <div className="text-xs text-muted-foreground truncate mt-0.5">{n.text}</div>
          </div>
          <button onClick={(e) => { e.stopPropagation(); dismiss(n.id); }} className="text-muted-foreground hover:text-foreground flex-shrink-0">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
