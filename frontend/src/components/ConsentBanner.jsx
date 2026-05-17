import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "quitwell-consent-v1";

export default function ConsentBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      if (val !== "accepted") setShow(true);
    } catch {
      setShow(true);
    }
  }, []);

  const accept = () => {
    try { localStorage.setItem(STORAGE_KEY, "accepted"); } catch {}
    setShow(false);
  };

  if (!show) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 p-3 pb-20 md:pb-3 pointer-events-none">
      <div className="mx-auto max-w-2xl bg-card border border-border rounded-xl shadow-2xl p-4 pointer-events-auto animate-slide-up">
        <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
          We use localStorage for authentication, preferences, and core functionality.
          No tracking scripts or third-party cookies. Your data is never sold.
          By continuing, you agree to our{" "}
          <Link to="/terms" className="underline underline-offset-2 hover:text-foreground">Terms</Link>{" "}
          and{" "}
          <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">Privacy Policy</Link>.
        </p>
        <div className="flex gap-2">
          <Button onClick={accept} size="sm"
            className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-[10px] uppercase tracking-widest h-7 px-3"
          >
            I agree
          </Button>
          <Link to="/privacy" onClick={accept}
            className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground hover:text-foreground underline underline-offset-2 self-center"
          >
            Learn more
          </Link>
        </div>
      </div>
    </div>
  );
}