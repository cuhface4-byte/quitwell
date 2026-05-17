import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Check, Crown, Loader2 } from "lucide-react";

export default function ProSuccess() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState("processing");
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");
    if (!token) {
      setError("No payment token found");
      setStatus("error");
      return;
    }
    const capture = async () => {
      try {
        await api.post(`/billing/capture/${token}`);
        await refresh();
        setStatus("done");
        toast.success("Welcome to QuitWell Pro");
      } catch (e) {
        const msg = e?.response?.data?.detail || "Payment verification failed";
        setError(msg);
        setStatus("error");
        toast.error(msg);
      }
    };
    capture();
  }, [user, refresh]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="label-cap mb-4">Please sign in to activate Pro</p>
        <Button onClick={() => navigate("/login")} className="rounded-md bg-foreground text-background">
          Sign in
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      {status === "processing" && (
        <>
          <Loader2 size={40} className="mx-auto mb-4 animate-spin text-muted-foreground" />
          <h1 className="font-display font-extrabold text-2xl tracking-tighter mb-2">Activating Pro...</h1>
          <p className="text-sm text-muted-foreground">Verifying your payment.</p>
        </>
      )}
      {status === "done" && (
        <>
          <div className="w-16 h-16 rounded-full bg-accent/20 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-accent" />
          </div>
          <Crown size={28} className="text-accent mx-auto mb-2" />
          <h1 className="font-display font-extrabold text-2xl tracking-tighter mb-2">You're Pro</h1>
          <p className="text-sm text-muted-foreground mb-6">
            Active until {new Date(user.pro_until).toLocaleDateString()}
          </p>
          <Button
            onClick={() => navigate("/")}
            className="rounded-md bg-foreground text-background hover:bg-foreground/90"
          >
            Back to dashboard
          </Button>
        </>
      )}
      {status === "error" && (
        <>
          <h1 className="font-display font-extrabold text-2xl tracking-tighter mb-2">Payment issue</h1>
          <p className="text-sm text-muted-foreground mb-2">{error || "Something went wrong"}</p>
          <Button
            onClick={() => navigate("/pro")}
            className="rounded-md bg-foreground text-background hover:bg-foreground/90"
          >
            Try again
          </Button>
        </>
      )}
    </div>
  );
}