export default function Privacy() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-6">
      <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tighter">Privacy Policy</h1>
      <p className="label-cap text-muted-foreground">Last updated: May 2026</p>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">1. What we collect</h2>
        <p className="text-sm text-muted-foreground">
          When you register, we collect your email address and display name. You may also provide
          addiction names, categories, daily cost/usage, quit dates, check-in logs (mood, clean/slip status),
          craving logs (intensity, resisted/caved), journal entries, step counts, and mood history.
          Guest users are identified by a device-stored anonymous ID with no personal data.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">2. How we use it</h2>
        <p className="text-sm text-muted-foreground">
          Your data powers streak tracking, the AI coach (Sage), achievement badges, the leaderboard, 
          community feed, sobriety calculator, health milestones, and bug reporting. We use your email
          only for account recovery and (if enabled) reminder notifications. We never sell your data.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">3. Storage &amp; third parties</h2>
        <p className="text-sm text-muted-foreground">
          Data is stored in MongoDB. Emails are sent via Resend. Payments are processed through PayPal;
          we never see your payment details. The AI coach runs via Ollama (local inference) — no chat
          data is sent to external AI providers. Push notifications use browser-native APIs.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">4. Cookies &amp; local storage</h2>
        <p className="text-sm text-muted-foreground">
          We use localStorage (not third-party cookies) to persist your auth token, guest ID,
          theme preference, homepage layout, and consent choice. No tracking scripts or analytics cookies
          are used. Your consent preference is stored locally and can be reset anytime.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">5. Your rights</h2>
        <p className="text-sm text-muted-foreground">
          You may request export or deletion of your data by contacting us at the email below.
          You can delete individual streaks from the dashboard. Account deletion removes all
          associated data. Free accounts are limited to 3 streaks, 20 coach messages/hour,
          and 1 journal entry/day.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">6. Contact</h2>
        <p className="text-sm text-muted-foreground">
          Questions? Data requests? Email davidmihai928@gmail.com.
        </p>
      </section>
    </div>
  );
}