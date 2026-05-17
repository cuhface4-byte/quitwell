import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { User, ArrowLeft, MessageCircle, Calendar } from "lucide-react";

export default function PublicProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get(`/users/${id}`);
        setProfile(data);
      } catch {
        toast.error("User not found");
        navigate(-1);
      }
      setLoading(false);
    })();
  }, [id, navigate]);

  const startDM = () => {
    if (!user) {
      toast.error("Sign in to send a message");
      return;
    }
    navigate("/dms", { state: { startUser: { id: profile.id, name: profile.name } } });
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
        <p className="text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (!profile) return null;

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft size={20} />
        </button>
        <h1 className="font-display font-extrabold text-4xl tracking-tighter">{profile.name}</h1>
      </div>

      <section className="blocky bg-card p-5 sm:p-6">
        <div className="flex flex-col items-center gap-4 mb-6">
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="w-24 h-24 rounded-full object-cover border-2 border-border" />
          ) : (
            <div className="w-24 h-24 rounded-full bg-muted flex items-center justify-center border-2 border-border">
              <User size={40} className="text-muted-foreground" />
            </div>
          )}
          <div className="text-center">
            <h2 className="font-display font-extrabold text-2xl tracking-tighter">{profile.name}</h2>
            {profile.is_pro && (
              <span className="inline-block mt-1 text-[10px] font-mono-strong uppercase tracking-widest bg-foreground text-background px-2 py-0.5 rounded-full">Pro</span>
            )}
            {profile.created_at && (
              <p className="text-xs text-muted-foreground mt-2 flex items-center justify-center gap-1">
                <Calendar size={12} />
                Joined {new Date(profile.created_at).toLocaleDateString()}
              </p>
            )}
          </div>
          <Button onClick={startDM} className="gap-1.5 mt-2">
            <MessageCircle size={16} />
            Send message
          </Button>
        </div>
      </section>
    </main>
  );
}