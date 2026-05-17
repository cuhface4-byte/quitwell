import React, { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Check, Sparkles, Crown, Infinity as InfIcon, Palette, Layers, BarChart3, CreditCard, Lock } from "lucide-react";
import { toast } from "sonner";

const FEATURES = [
  { Icon: InfIcon, title: "Unlimited AI coach", sub: "No 20-msg/hour cap" },
  { Icon: Layers, title: "Unlimited streaks", sub: "Track every habit (free: 3 max)" },
  { Icon: Palette, title: "All share-card themes", sub: "Mono, Paper, Midnight, Lime, Coral" },
  { Icon: BarChart3, title: "Full history", sub: "Beyond 14 days, forever" },
  { Icon: Sparkles, title: "Priority coach", sub: "Faster Sage responses" },
];

export default function Pro() {
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [clientId, setClientId] = useState(null);
  const [sdkReady, setSdkReady] = useState(false);
  const rendered = useRef(false);

  useEffect(() => {
    if (!user) { setLoading(false); return; }
    api.get("/billing/paypal-config")
      .then(({ data }) => setClientId(data.client_id))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    if (!clientId) return;
    if (window.paypal) { setSdkReady(true); return; }

    const script = document.createElement("script");
    script.src = `https://www.paypal.com/sdk/js?client-id=${clientId}&currency=USD&intent=capture`;
    script.async = true;
    script.onload = () => setSdkReady(true);
    script.onerror = () => setSdkReady(false);
    document.body.appendChild(script);

    return () => {
      const s = document.querySelector(`script[src*="paypal.com/sdk/js"]`);
      if (s) s.remove();
    };
  }, [clientId]);

  useEffect(() => {
    if (!sdkReady || !window.paypal || rendered.current) return;

    const create = async () => {
      const { data } = await api.post("/billing/create-order");
      return data.order_id;
    };
    const approve = async (data) => {
      await api.post(`/billing/capture/${data.orderID}`);
      await refresh();
      toast.success("Welcome to QuitWell Pro");
    };

    setTimeout(() => {
      const paypalEl = document.getElementById("paypal-btn-container");
      if (paypalEl && paypalEl.childElementCount === 0) {
        paypal.Buttons({
          fundingSource: paypal.FUNDING.PAYPAL,
          createOrder: create,
          onApprove: approve,
          onError: () => toast.error("PayPal payment failed"),
        }).render("#paypal-btn-container");
      }

      const cardEl = document.getElementById("card-btn-container");
      if (cardEl && cardEl.childElementCount === 0) {
        try {
          const btn = paypal.Buttons({
            fundingSource: paypal.FUNDING.CARD,
            createOrder: create,
            onApprove: approve,
            onError: () => toast.error("Card payment failed"),
          });
          if (btn.isEligible && !btn.isEligible()) {
            cardEl.innerHTML = '<p class="label-cap text-muted-foreground text-xs text-center py-2">Card not available in your region</p>';
          } else {
            btn.render("#card-btn-container");
          }
        } catch {
          cardEl.innerHTML = '<p class="label-cap text-muted-foreground text-xs text-center py-2">Card option unavailable</p>';
        }
      }

      rendered.current = true;
    }, 100);
  }, [sdkReady, refresh]);

  const isPro = !!user?.is_pro;

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 sm:py-12">
      <div className="flex items-center gap-2 mb-2">
        <Crown size={18} className="text-accent" />
        <span className="label-cap">quitwell pro</span>
      </div>
      <h1 className="font-display font-extrabold text-4xl sm:text-6xl tracking-tighter">
        Go further, faster.
      </h1>
      <p className="text-base text-muted-foreground mt-3 max-w-xl">
        Recovery doesn't fit in a box. Pro unlocks every tool QuitWell has — so the app gets out of your way.
      </p>

      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="blocky bg-card p-4 flex items-start gap-3">
            <div className="rounded-md border border-border p-2"><f.Icon size={18} /></div>
            <div>
              <div className="font-mono text-sm">{f.title}</div>
              <p className="text-xs text-muted-foreground mt-0.5">{f.sub}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="blocky bg-card p-6 sm:p-8 mt-6">
        <div className="flex items-baseline gap-2 mb-2">
          <span className="num-display text-5xl sm:text-6xl">$8.00</span>
          <span className="label-cap">/ 30 days</span>
        </div>
        <p className="text-sm text-muted-foreground mb-5">
          One-time charge. No subscription. Renew when you want. Secure checkout via PayPal.
        </p>

        {isPro ? (
          <div className="rounded-md border border-accent bg-accent/10 p-4">
            <div className="flex items-center gap-2 font-mono text-sm">
              <Check size={16} className="text-accent" />
              You're Pro until {new Date(user.pro_until).toLocaleDateString()}
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Extend any time by paying $8.00 — days stack on top of your current balance.
            </p>
            <div className="mt-4 space-y-3">
              <div id="paypal-btn-container" className="min-h-[40px]" />
              <div id="card-btn-container" className="min-h-[40px]" />
              {!sdkReady && !loading && (
                <p className="label-cap text-muted-foreground text-center">Loading payment options...</p>
              )}
            </div>
          </div>
        ) : (
          <>
            {loading ? (
              <p className="label-cap text-muted-foreground">Loading checkout...</p>
            ) : !user ? (
              <Button
                onClick={() => navigate("/login")}
                className="w-full sm:w-auto rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest"
              >
                Sign in to upgrade
              </Button>
            ) : clientId ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-md border border-border p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <CreditCard size={18} />
                      <span className="font-mono text-sm font-bold">Credit / Debit Card</span>
                    </div>
                    <div id="card-btn-container" className="min-h-[60px]" />
                    <p className="label-cap text-muted-foreground mt-2">Visa, Mastercard, Amex</p>
                  </div>
                  <div className="rounded-md border border-border p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <Lock size={18} />
                      <span className="font-mono text-sm font-bold">PayPal</span>
                    </div>
                    <div id="paypal-btn-container" className="min-h-[60px]" />
                    <p className="label-cap text-muted-foreground mt-2">Pay with your PayPal account</p>
                  </div>
                </div>
                {!sdkReady && <p className="label-cap text-muted-foreground text-center">Loading payment options...</p>}
              </div>
            ) : (
              <p className="label-cap text-muted-foreground">PayPal not configured</p>
            )}
            {!user && (
              <p className="text-xs text-muted-foreground mt-2">
                You'll be asked to sign in first — guests can't upgrade.
              </p>
            )}
          </>
        )}
      </div>

      <p className="label-cap mt-6 text-center">
        thirty days at a time · cancel any time by simply not renewing
      </p>
    </div>
  );
}
