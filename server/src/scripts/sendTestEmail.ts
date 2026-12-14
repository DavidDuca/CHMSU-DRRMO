import { env } from '../config/env';
import { getEmailProvider } from '../services/email/provider';
import { renderEmail } from '../services/email/templates';

/** Usage: npm run send-test-email --workspace server -- you@example.com */
async function main() {
  const to = process.argv[2];
  if (!to) throw new Error('Usage: npm run send-test-email --workspace server -- <recipient@example.com>');
  const sender = env.EMAIL_PROVIDER === 'gmail-api'
    ? `${env.GMAIL_SENDER_NAME} <${env.GMAIL_SENDER_EMAIL}>`
    : env.EMAIL_FROM;
  const r = renderEmail(
    {
      heading: 'Test email from the CHMSU Campus Hazard Reporting System',
      intro: 'If you can read this, your email provider credentials and sender identity are configured correctly.',
      severity: 'moderate',
      details: [['Provider', env.EMAIL_PROVIDER], ['Sender', sender]],
      ctaLabel: 'Open the portal',
      ctaUrl: env.CLIENT_URL,
    },
    'CHMSU Hazard System: test email',
  );
  const out = await getEmailProvider().send({ to, ...r });
   
  console.log(out.ok ? `Sent via ${env.EMAIL_PROVIDER}. Message id: ${out.id}` : `FAILED (${out.permanent ? 'permanent' : 'transient'}): ${out.error}`);
  process.exit(out.ok ? 0 : 1);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
