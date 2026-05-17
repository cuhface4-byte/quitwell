import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  Heart, Send, MessageCircle, Users, UserPlus,
  UserCheck, UserX, ChevronDown, ChevronUp, Flag, X, Mail
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

function CommunityFeed({ posts, cheered, onCheer, onDelete, user }) {
  return (
    <div className="space-y-3">
      {posts.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-6">Be the first to post.</p>
      )}
      {posts.map((p) => (
        <PostCard key={p.id} post={p} cheered={cheered} onCheer={onCheer} onDelete={onDelete} user={user} />
      ))}
    </div>
  );
}

function PostCard({ post, cheered, onCheer, onDelete, user }) {
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [loadingComments, setLoadingComments] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [sendingReport, setSendingReport] = useState(false);
  const [reportUserOpen, setReportUserOpen] = useState(false);
  const [reportUserReason, setReportUserReason] = useState("");
  const [sendingUserReport, setSendingUserReport] = useState(false);
  const isStaff = user?.is_admin || user?.is_moderator;

  const loadComments = async () => {
    setLoadingComments(true);
    try {
      const { data } = await api.get(`/community/posts/${post.id}/comments`);
      setComments(data);
    } catch { /* ignore */ }
    setLoadingComments(false);
  };

  const toggleComments = () => {
    if (!showComments) loadComments();
    setShowComments(!showComments);
  };

  const sendComment = async () => {
    if (!commentText.trim()) return;
    setSendingComment(true);
    try {
      await api.post(`/community/posts/${post.id}/comments`, { body: commentText.trim() });
      setCommentText("");
      loadComments();
      toast.success("Commented");
    } catch { toast.error("Could not comment"); }
    setSendingComment(false);
  };

  return (
    <article data-testid={`post-${post.id}`} className="blocky bg-card p-4">
      <div className="flex items-center gap-2.5 mb-2">
        <img src="/icon.png" alt="" className="app-icon w-7 h-7" />
        <div className="flex-1 min-w-0">
          <div className="font-mono text-sm truncate">
            {post.author_name}
            {post.is_admin && <span className="ml-1.5 inline-flex items-center px-1 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-red-600/10 text-red-500">Admin</span>}
            {post.is_moderator && !post.is_admin && <span className="ml-1.5 inline-flex items-center px-1 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-blue-600/10 text-blue-500">Mod</span>}
          </div>
          <div className="label-cap mt-0.5">{new Date(post.created_at).toLocaleString()}</div>
        </div>
        {isStaff && (
          <button
            onClick={() => onDelete?.(post.id)}
            disabled={deleting}
            className="px-2 py-1 rounded-md text-xs font-mono uppercase tracking-widest border border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
          >
            {deleting ? "..." : "Delete"}
          </button>
        )}
        {user && (
          <>
            <button
              onClick={() => setReportUserOpen(true)}
              className="px-2 py-1 rounded-md text-xs font-mono uppercase tracking-widest border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
            >
              <Flag size={11} className="mr-1" /> @user
            </button>
            <button
              onClick={() => setReportOpen(true)}
              className="px-2 py-1 rounded-md text-xs font-mono uppercase tracking-widest border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
            >
              <Flag size={11} className="mr-1" /> Post
            </button>
          </>
        )}
      </div>

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Report post</DialogTitle>
            <DialogDescription>Why are you reporting this? All reports are reviewed by admins.</DialogDescription>
          </DialogHeader>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="Spam, harassment, inappropriate content..."
            className="w-full rounded-md border border-border bg-background p-3 text-sm min-h-[80px] resize-y focus-visible:ring-foreground"
            maxLength={500}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setReportOpen(false); setReportReason(""); }}>Cancel</Button>
            <Button
              onClick={async () => {
                if (!reportReason.trim()) return;
                setSendingReport(true);
                try {
                  await api.post(`/community/posts/${post.id}/report`, { reason: reportReason.trim() });
                  toast.success("Reported. Admins will review it.");
                  setReportOpen(false);
                  setReportReason("");
                } catch (e) {
                  toast.error(e?.response?.data?.detail || "Could not report");
                }
                setSendingReport(false);
              }}
              disabled={!reportReason.trim() || sendingReport}
              className="rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {sendingReport ? "Sending..." : "Submit Report"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* User report dialog */}
      <Dialog open={reportUserOpen} onOpenChange={setReportUserOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Report @{post.author_name}</DialogTitle>
            <DialogDescription>Why are you reporting this user? All reports are reviewed by admins.</DialogDescription>
          </DialogHeader>
          <textarea
            value={reportUserReason}
            onChange={(e) => setReportUserReason(e.target.value)}
            placeholder="Spam, harassment, inappropriate behavior..."
            className="w-full rounded-md border border-border bg-background p-3 text-sm min-h-[80px] resize-y focus-visible:ring-foreground"
            maxLength={500}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setReportUserOpen(false); setReportUserReason(""); }}>Cancel</Button>
            <Button
              onClick={async () => {
                if (!reportUserReason.trim()) return;
                setSendingUserReport(true);
                try {
                  await api.post(`/report-user/${post.owner_id}`, { reason: reportUserReason.trim() });
                  toast.success("User reported. Admins will review it.");
                  setReportUserOpen(false);
                  setReportUserReason("");
                } catch (e) {
                  toast.error(e?.response?.data?.detail || "Could not report user");
                }
                setSendingUserReport(false);
              }}
              disabled={!reportUserReason.trim() || sendingUserReport}
              className="rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {sendingUserReport ? "Sending..." : "Submit Report"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {post.image_url && (
        <div className="mb-3 rounded-md overflow-hidden border border-border bg-muted">
          <div className="relative w-full aspect-[4/3]">
            <img
              src={post.image_url}
              alt="Post image"
              className="absolute inset-0 w-full h-full object-cover"
              loading="lazy"
              onError={(e) => { e.target.style.display = "none" }}
            />
          </div>
        </div>
      )}

      <p className="text-sm leading-relaxed whitespace-pre-wrap mb-3">{post.body}</p>

      <div className="flex items-center gap-2 flex-wrap">
        <button
          data-testid={`cheer-${post.id}`}
          onClick={() => onCheer(post.id)}
          disabled={cheered.has(post.id)}
          className={`px-4 py-2 rounded-md inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest border transition-colors ${
            cheered.has(post.id) ? "bg-foreground text-background border-foreground cursor-default" : "bg-background border-border hover:border-foreground"
          }`}
        >
          <Heart size={14} fill={cheered.has(post.id) ? "currentColor" : "none"} /> {post.cheers}
        </button>
        <button
          onClick={toggleComments}
          className="px-4 py-2 rounded-md inline-flex items-center gap-2 font-mono text-xs uppercase tracking-widest border border-border hover:border-foreground transition-colors bg-background"
        >
          <MessageCircle size={14} />
          {post.comment_count ?? 0}
          {showComments ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>

      {showComments && (
        <div className="mt-3 pt-3 border-t border-border space-y-2">
          {loadingComments ? (
            <p className="text-xs text-muted-foreground text-center py-2">Loading comments...</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-2">No comments yet.</p>
          ) : (
            comments.map((c) => (
              <div key={c.id} className="flex gap-2 text-sm">
                <span className="font-mono text-xs font-bold whitespace-nowrap">
                  {c.author_name}
                  {c.is_admin && <span className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-red-600/10 text-red-500">Admin</span>}
                  {c.is_moderator && !c.is_admin && <span className="ml-1 inline-flex items-center px-1 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-blue-600/10 text-blue-500">Mod</span>}
                </span>:
                <span className="text-muted-foreground">{c.body}</span>
              </div>
            ))
          )}
          <div className="flex gap-2 pt-1">
            <Input
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment..."
              className="rounded-md border-border text-sm focus-visible:ring-foreground h-9"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendComment(); } }}
            />
            <Button
              onClick={sendComment}
              disabled={sendingComment || !commentText.trim()}
              className="rounded-md bg-foreground text-background hover:bg-foreground/90 h-9 px-3"
            >
              <Send size={14} />
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

function NewPostForm({ onPosted, user }) {
  const [body, setBody] = useState("");
  const [name, setName] = useState(user?.name || "");
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      await api.post("/community/posts", {
        body: body.trim(),
        author_name: (name || "Anonymous").slice(0, 30),
      });
      setBody("");
      toast.success("Shared with the feed");
      onPosted?.();
    } catch (e) {
      console.error("Post error:", e);
      toast.error(e?.response?.data?.detail || "Could not post — server may be down");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="blocky bg-card p-4 space-y-3">
      <Input
        data-testid="community-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name (or leave blank)"
        className="rounded-md border-border focus-visible:ring-foreground"
      />
      <Textarea
        data-testid="community-body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Share a win, a struggle, a quote that helps..."
        className="rounded-md border-border min-h-24 focus-visible:ring-foreground"
      />
      <div className="flex gap-2 flex-wrap">
        <Button
          data-testid="community-post"
          onClick={submit}
          disabled={sending || !body.trim()}
          className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase tracking-widest ml-auto"
        >
          <Send size={14} className="mr-2" />
          {sending ? "Posting..." : "Post to feed"}
        </Button>
      </div>
    </div>
  );
}

function FriendsPanel({ user }) {
  const navigate = useNavigate();
  const [tab, setTab] = useState("friends");
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState([]);
  const [searchId, setSearchId] = useState("");
  const [sending, setSending] = useState(false);

  const loadFriends = async () => {
    try {
      const { data } = await api.get("/friends");
      setFriends(data);
    } catch { /* ignore */ }
  };
  const loadRequests = async () => {
    try {
      const { data } = await api.get("/friends/requests");
      setRequests(data);
    } catch { /* ignore */ }
  };
  useEffect(() => { if (user) { loadFriends(); loadRequests(); } }, [user]);

  const sendRequest = async () => {
    if (!searchId.trim()) return;
    setSending(true);
    try {
      await api.post(`/friends/request/${searchId.trim()}`);
      toast.success("Friend request sent");
      setSearchId("");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not send request");
    }
    setSending(false);
  };

  const accept = async (uid) => {
    await api.post(`/friends/accept/${uid}`);
    toast.success("Friend added");
    loadFriends();
    loadRequests();
  };

  const decline = async (uid) => {
    await api.post(`/friends/decline/${uid}`);
    loadRequests();
  };

  const remove = async (uid) => {
    await api.delete(`/friends/${uid}`);
    toast.message("Friend removed");
    loadFriends();
  };

  const tabs = [
    { key: "friends", label: `Friends (${friends.length})`, icon: Users },
    { key: "requests", label: `Requests (${requests.length})`, icon: UserPlus },
    { key: "add", label: "Add friend", icon: UserCheck },
  ];

  return (
    <div className="blocky bg-card p-4 space-y-3">
      <div className="flex gap-1.5 flex-wrap">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-md text-xs font-mono uppercase tracking-widest border transition-colors ${
              tab === t.key ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
            }`}
          >
            <t.icon size={12} className="inline mr-1" />{t.label}
          </button>
        ))}
      </div>

      {tab === "friends" && (
        <div className="space-y-1">
          {friends.length === 0 && <p className="text-xs text-muted-foreground text-center py-4">No friends yet.</p>}
          {friends.map((f) => (
            <div key={f.id} className="flex items-center justify-between py-2 border-b border-border last:border-b-0">
              <span className="font-mono text-sm">{f.name}</span>
              <div className="flex gap-1">
                <Button
                  onClick={() => navigate("/dms", { state: { startUser: { id: f.id, name: f.name } } })}
                  variant="ghost"
                  className="h-8 px-2 text-muted-foreground"
                  title="Send message"
                >
                  <Mail size={14} />
                </Button>
                <Button
                  onClick={() => remove(f.id)}
                  variant="ghost"
                  className="h-8 px-2 text-muted-foreground hover:text-destructive"
                >
                  <UserX size={14} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "requests" && (
        <div className="space-y-1">
          {requests.length === 0 && <p className="text-xs text-muted-foreground text-center py-4">No pending requests.</p>}
          {requests.map((r) => (
            <div key={r.id} className="flex items-center justify-between py-2 border-b border-border last:border-b-0">
              <span className="font-mono text-sm">{r.from_user_name}</span>
              <div className="flex gap-1">
                <Button onClick={() => accept(r.from_user_id)} className="h-8 px-3 rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs">
                  <UserCheck size={12} className="mr-1" /> Accept
                </Button>
                <Button onClick={() => decline(r.from_user_id)} variant="ghost" className="h-8 px-2 text-muted-foreground">
                  <X size={14} />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "add" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Enter a user's ID or username to send a friend request.</p>
          <div className="flex gap-2">
            <Input
              value={searchId}
              onChange={(e) => setSearchId(e.target.value)}
              placeholder="User ID or username..."
              className="rounded-md border-border text-sm focus-visible:ring-foreground"
            />
            <Button
              onClick={sendRequest}
              disabled={sending || !searchId.trim()}
              className="rounded-md bg-foreground text-background hover:bg-foreground/90 font-mono text-xs"
            >
              <UserPlus size={14} className="mr-1" /> Send
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Community() {
  const { user } = useAuth();
  const [posts, setPosts] = useState([]);
  const [cheered, setCheered] = useState(new Set());
  const [tab, setTab] = useState("feed");

  const load = async () => {
    try {
      const [psRes, c] = await Promise.all([
        api.get("/community/posts"),
        api.get("/community/cheered").catch(() => ({ data: { post_ids: [] } })),
      ]);
      setPosts(psRes.data);
      setCheered(new Set(c.data.post_ids));
    } catch (e) {
      console.error("Failed to load feed:", e);
    }
  };
  useEffect(() => { load(); }, []);

  const cheer = async (id) => {
    if (cheered.has(id)) { toast.message("Already cheered — one per person."); return; }
    try {
      const { data } = await api.post(`/community/posts/${id}/cheer`);
      setPosts((p) => p.map((x) => (x.id === id ? { ...x, cheers: data.cheers } : x)));
      setCheered((s) => new Set([...s, id]));
    } catch { /* ignore */ }
  };

  const deletePost = async (id) => {
    if (!window.confirm("Delete this post?")) return;
    try {
      await api.delete(`/community/posts/${id}`);
      setPosts((p) => p.filter((x) => x.id !== id));
      toast.success("Post deleted");
    } catch (e) {
      const msg = e?.response?.data?.detail || "Could not delete";
      toast.error(msg);
    }
  };

  const feedTabs = [
    { key: "feed", label: "Feed", icon: MessageCircle },
    { key: "friends", label: "Friends", icon: Users },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-6 sm:py-10 space-y-5">
      {user?.is_banned && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3">
          <p className="font-mono text-xs font-bold text-red-500 uppercase tracking-widest">Account suspended</p>
          <p className="text-xs text-red-400 mt-0.5">Social features (posts, cheers, comments, DMs) are disabled. {user.ban_reason ? `Reason: ${user.ban_reason}` : ""}</p>
        </div>
      )}

      <div>
        <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tighter">The feed</h1>
        <p className="label-cap mt-1">Anonymous encouragement · no replies, only cheers</p>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {feedTabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-md text-xs font-mono uppercase tracking-widest border transition-colors ${
              tab === t.key ? "bg-foreground text-background border-foreground" : "border-border hover:border-foreground"
            }`}
          >
            <t.icon size={12} className="inline mr-1.5" />{t.label}
          </button>
        ))}
      </div>

      {tab === "feed" && (
        <>
          <NewPostForm onPosted={load} user={user} />
          <CommunityFeed posts={posts} cheered={cheered} onCheer={cheer} onDelete={deletePost} user={user} />
        </>
      )}

      {tab === "friends" && <FriendsPanel user={user} />}
    </div>
  );
}
