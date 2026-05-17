import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await login(email, password);
      toast.success("Welcome back");
      navigate("/");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Login failed");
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
        <h1 className="font-display font-extrabold text-3xl tracking-tighter mb-1">Sign in</h1>
        <p className="label-cap mb-6">Pick up where you left off</p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label className="label-cap">Email</Label>
            <Input
              data-testid="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-md border-border mt-1.5 focus-visible:ring-foreground"
            />
          </div>
          <div>
            <Label className="label-cap">Password</Label>
            <div className="relative mt-1.5">
              <Input
                data-testid="login-password"
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-md border-border pr-10 focus-visible:ring-foreground"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <Button
            type="submit"
            data-testid="login-submit"
            disabled={busy}
            className="w-full rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
          >
            {busy ? "Signing in..." : "Sign in"}
          </Button>
        </form>
        <p className="text-sm text-muted-foreground mt-5 text-center">
          New here?{" "}
          <Link to="/register" data-testid="login-to-register" className="text-foreground font-medium underline underline-offset-4">
            Create an account
          </Link>
        </p>
        <p className="text-xs text-muted-foreground mt-2 text-center">
          Or keep using as guest — <Link to="/" className="underline">go back</Link>
        </p>
      </div>
    </div>
  );
}
