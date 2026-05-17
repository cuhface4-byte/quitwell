import React, { useEffect, useState, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { ArrowLeft, Send, MessageCircle, Users, User } from "lucide-react";

function Conversation({ userId, userName, userAvatar, onBack }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);
  const latestRef = useRef(null);

  const load = async (since) => {
    try {
      const url = since ? `/dm/messages/${userId}?since=${encodeURIComponent(since)}` : `/dm/messages/${userId}`;
      const { data } = await api.get(url);
      if (since) {
        if (data.length > 0) {
          setMessages((prev) => {
            const existing = new Set(prev.map((m) => m.id));
            const newMsgs = data.filter((m) => !existing.has(m.id));
            if (newMsgs.length === 0) return prev;
            return [...prev, ...newMsgs];
          });
          latestRef.current = data[data.length - 1].created_at;
        }
      } else {
        setMessages(data);
        if (data.length > 0) latestRef.current = data[data.length - 1].created_at;
      }
    } catch { /* ignore */ }
  };

  useEffect(() => { load(); // eslint-disable-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (latestRef.current) load(latestRef.current);
    }, 3000);
    return () => clearInterval(interval);
  }, [userId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 999999, behavior: "smooth" });
  }, [messages]);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const { data } = await api.post("/dm/send", { recipient_id: userId, body: text.trim() });
      setMessages((m) => [...m, data]);
      if (data.created_at > (latestRef.current || "")) latestRef.current = data.created_at;
      setText("");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not send");
    }
    setSending(false);
  };

  return (
    <div className="blocky bg-card flex flex-col h-[65vh]">
      <div className="flex items-center gap-3 p-3 border-b border-border">
        <Button onClick={onBack} variant="ghost" className="h-8 px-2 text-muted-foreground">
          <ArrowLeft size={16} />
        </Button>
        <button onClick={() => navigate(`/user/${userId}`)} className="flex items-center gap-3 flex-1 min-w-0 text-left hover:opacity-80 transition-opacity">
          {userAvatar ? (
            <img src={userAvatar} alt="" className="w-7 h-7 rounded-full object-cover border border-border" />
          ) : (
            <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center border border-border">
              <User size={14} className="text-muted-foreground" />
            </div>
          )}
          <span className="font-mono text-sm font-bold truncate">{userName}</span>
        </button>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2" style={{ overscrollBehavior: "contain" }}>
        {messages.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-6">No messages yet. Say hello!</p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-2 items-end ${m.sender_id === userId ? "justify-start" : "justify-end"}`}>
            {m.sender_id === userId ? (
              <>
                {m.sender_avatar_url ? (
                  <img src={m.sender_avatar_url} alt="" className="w-6 h-6 rounded-full object-cover border border-border flex-shrink-0" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center border border-border flex-shrink-0">
                    <User size={10} className="text-muted-foreground" />
                  </div>
                )}
                <div className="max-w-[80%] rounded-lg px-3 py-2 text-sm leading-relaxed bg-muted text-foreground border border-border">
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </div>
              </>
            ) : (
              <>
                <div className="max-w-[80%] rounded-lg px-3 py-2 text-sm leading-relaxed bg-foreground text-background">
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </div>
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover border border-border flex-shrink-0" />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center border border-border flex-shrink-0">
                    <User size={10} className="text-muted-foreground" />
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <div className="border-t border-border p-3 flex gap-2">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write a message..."
          className="rounded-md border-border resize-none min-h-10 max-h-24 text-sm focus-visible:ring-foreground"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
        />
        <Button
          onClick={send}
          disabled={sending || !text.trim()}
          className="rounded-md bg-foreground text-background hover:bg-foreground/90 px-3"
        >
          <Send size={16} />
        </Button>
      </div>
    </div>
  );
}

export default function DMs() {
  const { user } = useAuth();
  const location = useLocation();
  const [conversations, setConversations] = useState([]);
  const [friends, setFriends] = useState([]);
  const [activeConv, setActiveConv] = useState(null);

  const load = async () => {
    try {
      const [convRes, friendsRes] = await Promise.all([
        api.get("/dm/conversations"),
        api.get("/friends"),
      ]);
      setConversations(convRes.data);
      setFriends(friendsRes.data);
    } catch { /* ignore */ }
  };
  useEffect(() => { if (user) load(); }, [user]);

  useEffect(() => {
    if (!user) return;
    const startUser = location.state?.startUser;
    if (startUser) {
      setActiveConv({ user_id: startUser.id, name: startUser.name });
    }
  }, [user, location.state]);

  const existingConvIds = new Set(conversations.map((c) => c.user_id));
  const otherFriends = friends.filter((f) => !existingConvIds.has(f.id));

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter mb-2">Messages</h1>
        <p className="text-muted-foreground">Sign in to message your friends.</p>
      </div>
    );
  }

  if (activeConv) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10">
        <Conversation
          userId={activeConv.user_id}
          userName={activeConv.name}
          userAvatar={activeConv.avatar_url}
          onBack={() => { setActiveConv(null); load(); }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-5">
      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter">Messages</h1>
        <p className="label-cap mt-1">Direct messages with friends</p>
      </div>

      {conversations.length > 0 && (
        <div>
          <h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-2">Recent</h3>
          <div className="blocky bg-card divide-y divide-border">
            {conversations.map((c) => (
              <button
                key={c.user_id}
                onClick={() => setActiveConv(c)}
                className="w-full text-left p-4 hover:bg-muted transition-colors"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    {c.avatar_url ? (
                      <img src={c.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover border border-border flex-shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center border border-border flex-shrink-0">
                        <User size={14} className="text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-mono text-sm truncate">
                        {c.name}
                        {c.unread > 0 && (
                          <span className="ml-2 inline-flex items-center justify-center w-5 h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-mono-strong">
                            {c.unread}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground truncate mt-0.5">{c.last_message}</div>
                    </div>
                  </div>
                  <div className="label-cap text-[10px]">{new Date(c.last_message_at).toLocaleDateString()}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {otherFriends.length > 0 && (
        <div>
          <h3 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-2">All friends</h3>
          <div className="blocky bg-card divide-y divide-border">
            {otherFriends.map((f) => (
              <button
                key={f.id}
                onClick={() => setActiveConv({ user_id: f.id, name: f.name, avatar_url: f.avatar_url })}
                className="w-full text-left p-4 hover:bg-muted transition-colors"
              >
                <div className="flex items-center gap-3">
                  {f.avatar_url ? (
                    <img src={f.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover border border-border flex-shrink-0" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center border border-border flex-shrink-0">
                      <User size={14} className="text-muted-foreground" />
                    </div>
                  )}
                  <div className="font-mono text-sm truncate">{f.name}</div>
                  <div className="text-xs text-muted-foreground truncate ml-auto">Start chatting</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {conversations.length === 0 && otherFriends.length === 0 && (
        <div className="blocky bg-card p-6 text-center">
          <Users size={24} className="mx-auto mb-3 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No friends yet. Add friends from the Camp to start chatting.</p>
        </div>
      )}
    </div>
  );
}
