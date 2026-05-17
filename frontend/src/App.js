import React, { useEffect } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { AuthProvider } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import { AudioProvider } from "@/lib/audio";
import { DMProvider } from "@/lib/dm";
import { Toaster } from "@/components/ui/sonner";
import { scheduleNextReminder } from "@/lib/notify";
import { registerSWAutoUpdate } from "@/lib/sw-register";

import Nav from "@/components/Nav";
import BottomNav from "@/components/BottomNav";
import Dashboard from "@/pages/Dashboard";
import Coach from "@/pages/Coach";
import Community from "@/pages/Community";
import Login from "@/pages/Login";
import Register from "@/pages/Register";
import Pro from "@/pages/Pro";
import ProSuccess from "@/pages/ProSuccess";
import Meditate from "@/pages/Meditate";
import Steps from "@/pages/Steps";
import Leaderboard from "@/pages/Leaderboard";
import Settings from "@/pages/Settings";
import DMs from "@/pages/DMs";
import SobrietyCalculator from "@/pages/SobrietyCalculator";
import Badges from "@/pages/Badges";
import Journal from "@/pages/Journal";
import BugReport from "@/pages/BugReport";
import AdminAnalytics from "@/pages/AdminAnalytics";
import Profile from "@/pages/Profile";
import PublicProfile from "@/pages/PublicProfile";
import Privacy from "@/pages/Privacy";
import Terms from "@/pages/Terms";
import RankUpWatcher from "@/components/RankUpWatcher";
import ConsentBanner from "@/components/ConsentBanner";
import DMNotifications from "@/components/DMNotifications";

export default function App() {
  useEffect(() => {
    registerSWAutoUpdate();
    scheduleNextReminder();
  }, []);
  return (
    <div className="App min-h-screen bg-background text-foreground">
      <ThemeProvider>
        <AudioProvider>
          <AuthProvider>
            <DMProvider>
              <BrowserRouter>
                <Nav />
                <Routes>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/coach" element={<Coach />} />
                  <Route path="/community" element={<Community />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/pro" element={<Pro />} />
                  <Route path="/pro/success" element={<ProSuccess />} />
                  <Route path="/meditate" element={<Meditate />} />
                  <Route path="/steps" element={<Steps />} />
                  <Route path="/leaderboard" element={<Leaderboard />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/dms" element={<DMs />} />
                  <Route path="/sobriety" element={<SobrietyCalculator />} />
                  <Route path="/badges" element={<Badges />} />
                  <Route path="/journal" element={<Journal />} />
                  <Route path="/bugs" element={<BugReport />} />
                  <Route path="/admin" element={<AdminAnalytics />} />
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/user/:id" element={<PublicProfile />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/terms" element={<Terms />} />
                </Routes>
                <BottomNav />
                <footer className="mx-auto max-w-6xl px-4 sm:px-6 py-10 pb-24 md:pb-10 text-center label-cap">
                  <span className="block text-xs">quitwell · not a substitute for medical care · in crisis, call 988 (us) / 116 123 (eu)</span>
                  <span className="block text-[9px] mt-2 space-x-3">
                    <Link to="/privacy" className="underline underline-offset-2 hover:text-foreground">Privacy</Link>
                    <span className="text-muted-foreground/40">·</span>
                    <Link to="/terms" className="underline underline-offset-2 hover:text-foreground">Terms</Link>
                  </span>
                </footer>
                <Toaster
                  position="top-center"
                  toastOptions={{
                    style: { background: "hsl(var(--card))", color: "hsl(var(--foreground))", border: "1px solid hsl(var(--border))", borderRadius: 8 },
                  }}
                />
                <RankUpWatcher />
                <ConsentBanner />
                <DMNotifications />
              </BrowserRouter>
            </DMProvider>
          </AuthProvider>
        </AudioProvider>
      </ThemeProvider>
    </div>
  );
}
