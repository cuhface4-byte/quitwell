import React, { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Send, Sparkles } from "lucide-react";
import { toast } from "sonner";

const SUGGESTIONS = {
  en: [
    "I'm having a strong craving right now",
    "I almost slipped today",
    "How do I tell friends I'm quitting?",
    "Why do mornings feel so hard?",
  ],
  fr: [
    "J'ai une forte envie en ce moment",
    "J'ai presque craqué aujourd'hui",
    "Comment dire à mes amis que j'arrête ?",
    "Pourquoi les matins sont-ils si difficiles ?",
  ],
  es: [
    "Tengo un deseo muy fuerte ahora mismo",
    "Casi recaigo hoy",
    "¿Cómo les digo a mis amigos que estoy dejando?",
    "¿Por qué las mañanas son tan difíciles?",
  ],
  de: [
    "Ich habe gerade ein starkes Verlangen",
    "Ich bin heute fast rückfällig geworden",
    "Wie sage ich Freunden, dass ich aufhöre?",
    "Warum sind Morgen so schwer?",
  ],
  pt: [
    "Estou com uma fissura forte agora",
    "Quase escorreguei hoje",
    "Como digo aos amigos que estou parando?",
    "Por que as manhãs são tão difíceis?",
  ],
};



export default function Coach() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  const loadHistory = async () => {
    try {
      const { data } = await api.get("/coach/history");
      setMessages(data);
    } catch {/* ignore */}
  };

  useEffect(() => { loadHistory(); }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 999999, behavior: "smooth" });
  }, [messages, sending]);

  const send = async (text) => {
    const t = (text ?? input).trim();
    if (!t || sending) return;
    setInput("");
    const tmpId = `tmp-${Date.now()}`;
    setMessages((m) => [...m, { id: tmpId, role: "user", content: t, created_at: new Date().toISOString() }]);
    setSending(true);
    try {
      const { data } = await api.post("/coach/chat", { message: t });
      setMessages((m) => [
        ...m,
        { id: data.id, role: "assistant", content: data.reply, created_at: data.created_at },
      ]);
    } catch (e) {
      toast.error("Sage isn't responding — try again in a moment");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10">
      <div className="mb-6 flex items-center gap-3 flex-wrap">
        <img src="/icon.png" alt="" className="app-icon w-10 h-10" />
        <div className="flex-1">
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter">Sage</h1>
          <p className="label-cap">Your AI recovery coach</p>
        </div>
      </div>

      <div className="blocky bg-card flex flex-col h-[70vh]">
        <div ref={scrollRef} data-testid="coach-messages" className="flex-1 overflow-y-auto p-4 space-y-3" style={{ overscrollBehavior: "contain" }}>
          {messages.length === 0 && (
            <div className="text-center py-10">
              <img src="/icon.png" alt="" className="app-icon w-12 h-12 mx-auto mb-4" />
              <p className="font-mono text-sm uppercase tracking-widest mb-2">Hi, I'm Sage.</p>
              <p className="text-sm text-muted-foreground mb-4">No judgment. Talk to me about anything.</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {SUGGESTIONS.en.map((s) => (
                  <button
                    key={s}
                    data-testid={`coach-suggest-${s.slice(0, 8)}`}
                    onClick={() => send(s)}
                    className="text-xs px-4 py-2 rounded-md border border-border hover:border-foreground transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                data-testid={`msg-${m.role}`}
                className={`max-w-[80%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-foreground text-background"
                    : "bg-muted text-foreground border border-border"
                }`}
              >
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-lg bg-muted border border-border px-3.5 py-2.5">
                <span className="inline-flex gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-foreground animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-foreground animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-foreground animate-bounce" style={{ animationDelay: "300ms" }} />
                </span>
              </div>
            </div>
          )}
        </div>
        <div className="border-t border-border p-3 flex gap-2">
          <Textarea
            data-testid="coach-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Tell Sage what's going on..."
            className="rounded-md border-border resize-none min-h-12 max-h-32 focus-visible:ring-foreground"
          />
          <Button
            data-testid="coach-send"
            onClick={() => send()}
            disabled={sending || !input.trim()}
            className="rounded-md bg-foreground text-background hover:bg-foreground/90 px-4"
          >
            <Send size={16} />
          </Button>
        </div>
      </div>
    </div>
  );
}