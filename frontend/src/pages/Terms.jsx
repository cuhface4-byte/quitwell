export default function Terms() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-6">
      <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tighter">Terms of Service</h1>
      <p className="label-cap text-muted-foreground">Last updated: May 2026</p>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">1. Acceptance</h2>
        <p className="text-sm text-muted-foreground">
          By using QuitWell you agree to these terms. If you do not agree, do not use the app.
          Continued use after updates constitutes acceptance of revised terms.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">2. Service description</h2>
        <p className="text-sm text-muted-foreground">
          QuitWell is a gamified addiction recovery tool that tracks streaks, provides AI coaching,
          and offers community features. It is not a substitute for professional medical or
          therapeutic advice. In crisis, call 988 (US) or 116 123 (EU).
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">3. Accounts</h2>
        <p className="text-sm text-muted-foreground">
          You are responsible for maintaining the confidentiality of your credentials.
          Guest mode is provided without registration but data may be lost if you clear
          browser storage. One account per person.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">4. Free &amp; Pro tiers</h2>
        <p className="text-sm text-muted-foreground">
          Free accounts: max 3 streaks, 20 AI coach messages/hour, 1 journal entry/day.
          Pro costs $8.00 per 30 days and unlocks unlimited streaks, unlimited coach messages,
          unlimited journal entries, and premium card themes. Payments are processed by PayPal.
          Refunds are handled on a case-by-case basis.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">5. Acceptable use</h2>
        <p className="text-sm text-muted-foreground">
          Do not abuse the platform (spam, harassment, impersonation, data scraping).
          Community posts must be respectful. We reserve the right to suspend accounts
          that violate these rules.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">6. Limitation of liability</h2>
        <p className="text-sm text-muted-foreground">
          QuitWell is provided "as is" without warranty. We are not liable for any damages
          arising from use or inability to use the service. Data loss may occur despite backups.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="font-display font-extrabold text-lg tracking-tight">7. Termination</h2>
        <p className="text-sm text-muted-foreground">
          You may delete your account at any time. We may terminate accounts for terms violations.
          Upon termination, your data will be deleted within a reasonable period.
        </p>
      </section>
    </div>
  );
}