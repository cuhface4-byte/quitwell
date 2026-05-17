import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!agree) { toast.error("Please agree to the Terms and Privacy Policy"); return; }
    setBusy(true);
    try {
      await register(email, password, name);
      toast.success("Welcome to QuitWell · +50 bonus points");
      navigate("/");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 sm:px-6 py-12">
      <div className="blocky bg-card p-6 sm:p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <img src="/icon.png" alt="" className="app-icon w-7 h-7" />
          <span className="font-display font-extrabold text-xl tracking-tighter">quitwell</span>
        </div>
        <div className="inline-flex items-center gap-2 mb-2">
          <span className="dot" />
          <span className="label-cap text-accent">+ 50 bonus points</span>
        </div>
        <h1 className="font-display font-extrabold text-3xl tracking-tighter mb-1">Create account</h1>
        <p className="text-sm text-muted-foreground mb-6">
          Save your streaks across devices. Earn bonuses. Your guest data will move with you.
        </p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label className="label-cap">Name</Label>
            <Input
              data-testid="register-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
            />
          </div>
          <div>
            <Label className="label-cap">Email</Label>
            <Input
              data-testid="register-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
            />
          </div>
          <div>
            <Label className="label-cap">Password (6+ chars)</Label>
            <Input
              data-testid="register-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
            />
          </div>
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)}
              className="mt-0.5 accent-foreground"
            />
            <span className="text-xs text-muted-foreground leading-relaxed">
              I agree to the{" "}
              <Link to="/terms" target="_blank" className="underline underline-offset-2 hover:text-foreground">Terms of Service</Link>{" "}
              and{" "}
              <Link to="/privacy" target="_blank" className="underline underline-offset-2 hover:text-foreground">Privacy Policy</Link>
            </span>
          </label>
          <Button
            type="submit"
            data-testid="register-submit"
            disabled={busy}
            className="w-full rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            {busy ? "Creating..." : "Create account"}
          </Button>
        </form>
        <p className="text-sm text-muted-foreground mt-5 text-center">
          Have an account?{" "}
          <Link to="/login" data-testid="register-to-login" className="text-foreground font-medium underline underline-offset-4">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
