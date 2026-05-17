import React, { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { User, Save, Copy, Check, ArrowLeft, Camera, Loader2 } from "lucide-react";

export default function Profile() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef(null);

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10">
        <h1 className="font-display font-extrabold text-4xl tracking-tighter mb-3">Profile</h1>
        <p className="text-muted-foreground">
          <Link to="/login" className="underline underline-offset-2 hover:text-foreground">Sign in</Link> to view your profile.
        </p>
      </main>
    );
  }

  if (!loaded) {
    setName(user.name || "");
    setAvatarUrl(user.avatar_url || "");
    setLoaded(true);
  }

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5 MB");
      return;
    }
    setUploading(true);
    try {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const b64 = ev.target.result;
        const { data } = await api.post("/me/avatar", { image: b64 });
        setAvatarUrl(data.avatar_url);
        await refresh();
        toast.success("Avatar updated");
      };
      reader.onerror = () => toast.error("Failed to read file");
      reader.readAsDataURL(file);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not upload avatar");
    }
    setUploading(false);
  };

  const handleSave = async () => {
    if (!name.trim()) return toast.error("Name cannot be empty");
    setSaving(true);
    try {
      await api.put("/me", { name: name.trim(), avatar_url: avatarUrl.trim() || null });
      await refresh();
      toast.success("Profile updated");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not update profile");
    }
    setSaving(false);
  };

  const copyId = () => {
    navigator.clipboard.writeText(user.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success("User ID copied");
  };

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/" className="text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft size={20} />
        </Link>
        <h1 className="font-display font-extrabold text-4xl tracking-tighter">Profile</h1>
      </div>

      <section className="blocky bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-4">
          <User size={18} />
          <h3 className="font-display font-extrabold text-xl tracking-tighter">Profile</h3>
        </div>
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-3 mb-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="relative group cursor-pointer"
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="avatar" className="w-20 h-20 rounded-full object-cover border-2 border-border" />
              ) : (
                <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center border-2 border-border">
                  {uploading ? (
                    <Loader2 size={24} className="animate-spin text-muted-foreground" />
                  ) : (
                    <User size={32} className="text-muted-foreground" />
                  )}
                </div>
              )}
              <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera size={20} className="text-white" />
              </div>
            </button>
            <span className="text-xs text-muted-foreground">Click avatar to upload</span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarUpload}
            />
          </div>
          <div>
            <label className="font-mono text-sm mb-1 block text-muted-foreground">Avatar URL</label>
            <Input value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://example.com/avatar.jpg" className="rounded-md border-border text-sm" />
          </div>
          <div>
            <label className="font-mono text-sm mb-1 block text-muted-foreground">Display name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="rounded-md border-border text-sm" />
          </div>
          <div>
            <label className="font-mono text-sm mb-1 block text-muted-foreground">Email</label>
            <div className="text-sm py-2 px-3 rounded-md bg-muted/50 text-muted-foreground">{user.email}</div>
          </div>
          <div>
            <label className="font-mono text-sm mb-1 block text-muted-foreground">User ID</label>
            <div className="flex items-center gap-2">
              <code className="text-xs py-2 px-3 rounded-md bg-muted/50 text-muted-foreground flex-1 truncate">{user.id}</code>
              <Button variant="outline" size="sm" onClick={copyId} className="h-8 gap-1">
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
          <div className="pt-2">
            <Button onClick={handleSave} disabled={saving} className="w-full sm:w-auto gap-1">
              <Save size={16} />
              {saving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}
