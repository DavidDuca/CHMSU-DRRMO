import { env } from '../../config/env';
import type { Severity } from '../../config/constants';

/** Centralized brand tokens for emails (mirrors the frontend design tokens). */
export const BRAND = {
  green: '#1B6B3A',
  greenDark: '#145230',
  blue: '#1D5FA8',
  orange: '#E8832A',
  text: '#1f2937',
  muted: '#6b7280',
  border: '#e5e7eb',
  bg: '#f3f6f4',
};

export const SEVERITY_STYLE: Record<Severity, { label: string; bg: string; fg: string }> = {
  low: { label: 'LOW', bg: '#DBEAFE', fg: '#1E3A8A' },
  moderate: { label: 'MODERATE', bg: '#FEF3C7', fg: '#78350F' },
  high: { label: 'HIGH', bg: '#FFEDD5', fg: '#9A3412' },
  critical: { label: 'CRITICAL', bg: '#FEE2E2', fg: '#991B1B' },
};

export interface EmailContent {
  greeting?: string;
  heading: string;
  intro: string;
  severity?: Severity;
  details?: [label: string, value: string][];
  /** Longer free-text block (e.g. hazard description or a reason). */
  bodyTitle?: string;
  body?: string;
  advisory?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footnote?: string;
}

/** Escapes all user-controlled text: reports and reasons are user/staff-authored and must never inject HTML. */
export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDateTime(d: Date | string | number, timeZone = env.APP_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone }).format(new Date(d));
}

export function logoUrl(): string {
  return env.EMAIL_LOGO_URL || `${env.CLIENT_URL.replace(/\/$/, '')}/assets/chmsu-logo.png`;
}

function safeUrl(u?: string): string | undefined {
  return u && /^https?:\/\//i.test(u) ? u : undefined;
}

export function renderEmail(c: EmailContent, subject: string): { subject: string; html: string; text: string } {
  const url = safeUrl(c.ctaUrl);
  const sev = c.severity ? SEVERITY_STYLE[c.severity] : undefined;

  const detailRows = (c.details ?? [])
    .map(
      ([k, v]) => `<tr class="email-detail-row"><td class="email-detail-label" width="32%" style="width:32%;padding:6px 12px 6px 0;color:${BRAND.muted};font-size:13px;vertical-align:top;white-space:normal;word-break:break-word">${esc(k)}</td><td class="email-detail-value" width="68%" style="width:68%;padding:6px 0;color:${BRAND.text};font-size:14px;font-weight:600;word-break:break-word">${esc(v)}</td></tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title>
<style type="text/css">
@media only screen and (max-width:480px) {
  .email-shell {padding:10px 4px !important}
  .email-card {border-radius:10px !important}
  .email-header {padding:16px !important}
  .email-brand-cell {padding-right:10px !important}
  .email-logo {width:40px !important;height:40px !important}
  .email-brand-name {font-size:10px !important;letter-spacing:.04em !important;line-height:1.4 !important}
  .email-app-name {font-size:14px !important;line-height:1.35 !important}
  .email-intro-cell {padding:22px 16px 8px !important}
  .email-heading {font-size:20px !important;line-height:1.3 !important}
  .email-intro {font-size:15px !important;line-height:1.55 !important}
  .email-details-cell,.email-body-cell,.email-advisory-cell,.email-cta-cell,.email-footnote,.email-footer-cell {padding-left:16px !important;padding-right:16px !important}
  .email-detail-label,.email-detail-value {display:block !important;width:100% !important;box-sizing:border-box !important}
  .email-detail-label {padding:10px 0 2px !important;font-size:12px !important;white-space:normal !important}
  .email-detail-value {padding:0 0 10px !important;font-size:14px !important}
  .email-advisory {padding:12px !important}
  .email-cta-cell {padding-top:20px !important}
  .email-cta {display:block !important;padding:13px 16px !important;text-align:center !important}
  .email-footer-cell {padding-top:20px !important;padding-bottom:20px !important}
}
</style></head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%">
<table class="email-shell" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:18px 10px"><tr><td align="center">
<table class="email-card" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid ${BRAND.border}">
  <tr><td class="email-header" style="background:${BRAND.green};padding:18px 20px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="email-brand-cell" width="48" style="width:48px;padding-right:14px"><img class="email-logo" src="${esc(logoUrl())}" width="48" height="48" alt="CHMSU" style="display:block;border:0;width:48px;height:48px"></td>
      <td style="color:#ffffff;word-break:break-word"><div class="email-brand-name" style="font-size:12px;letter-spacing:.08em;line-height:1.45">CARLOS HILADO MEMORIAL STATE UNIVERSITY</div><div class="email-app-name" style="font-size:16px;font-weight:700;line-height:1.4">Campus Hazard Reporting System</div></td>
    </tr></table>
  </td></tr>
  <tr><td style="height:4px;background:${BRAND.orange};line-height:4px;font-size:0">&nbsp;</td></tr>
  <tr><td class="email-intro-cell" style="padding:28px 20px 8px">
    ${c.greeting ? `<p style="margin:0 0 12px;color:${BRAND.muted};font-size:14px">${esc(c.greeting)}</p>` : ''}
    ${sev ? `<span style="display:inline-block;background:${sev.bg};color:${sev.fg};font-size:12px;font-weight:700;letter-spacing:.06em;padding:4px 10px;border-radius:999px;margin-bottom:10px">${sev.label} SEVERITY</span>` : ''}
    <h1 class="email-heading" style="margin:0 0 10px;color:${BRAND.text};font-size:21px;line-height:1.3;word-break:break-word">${esc(c.heading)}</h1>
    <p class="email-intro" style="margin:0;color:${BRAND.text};font-size:15px;line-height:1.6;word-break:break-word">${esc(c.intro)}</p>
  </td></tr>
  ${detailRows ? `<tr><td class="email-details-cell" style="padding:12px 20px 0"><table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-top:1px solid ${BRAND.border};border-bottom:1px solid ${BRAND.border};margin-top:8px">${detailRows}</table></td></tr>` : ''}
  ${c.body ? `<tr><td class="email-body-cell" style="padding:16px 20px 0">${c.bodyTitle ? `<div style="color:${BRAND.muted};font-size:12px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:4px">${esc(c.bodyTitle)}</div>` : ''}<div style="color:${BRAND.text};font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:break-word">${esc(c.body)}</div></td></tr>` : ''}
  ${c.advisory ? `<tr><td class="email-advisory-cell" style="padding:16px 20px 0"><div class="email-advisory" style="border-left:4px solid ${BRAND.orange};background:#FFF7ED;padding:12px 14px;border-radius:6px"><div style="font-size:12px;font-weight:700;letter-spacing:.06em;color:#9A3412;margin-bottom:4px">SAFETY ADVISORY</div><div style="color:${BRAND.text};font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:break-word">${esc(c.advisory)}</div></div></td></tr>` : ''}
  ${url ? `<tr><td class="email-cta-cell" style="padding:22px 20px 8px"><a class="email-cta" href="${esc(url)}" style="display:inline-block;background:${BRAND.green};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px">${esc(c.ctaLabel ?? 'View details')}</a></td></tr>` : ''}
  ${c.footnote ? `<tr><td class="email-footnote" style="padding:12px 20px 0;color:${BRAND.muted};font-size:12px;line-height:1.5;word-break:break-word">${esc(c.footnote)}</td></tr>` : ''}
  <tr><td class="email-footer-cell" style="padding:20px"><div class="email-footer" style="border-top:1px solid ${BRAND.border};padding-top:14px;color:${BRAND.muted};font-size:11px;line-height:1.6;word-break:break-word">
    This is an automated message from the CHMSU Disaster Risk Reduction and Management Office (DRRMO). Please do not reply to this email.<br>
    You are receiving it because you have a registered account in the CHMSU Campus Hazard Reporting System. Your personal data is processed in accordance with the Data Privacy Act of 2012 (RA 10173).
  </div></td></tr>
</table></td></tr></table></body></html>`;

  const lines = [
    'CARLOS HILADO MEMORIAL STATE UNIVERSITY - Campus Hazard Reporting System',
    '',
    c.greeting ?? '',
    sev ? `[${sev.label} SEVERITY]` : '',
    c.heading,
    '',
    c.intro,
    '',
    ...(c.details ?? []).map(([k, v]) => `${k}: ${v}`),
    c.body ? `\n${c.bodyTitle ? c.bodyTitle + ':\n' : ''}${c.body}` : '',
    c.advisory ? `\nSAFETY ADVISORY:\n${c.advisory}` : '',
    url ? `\n${c.ctaLabel ?? 'View details'}: ${url}` : '',
    c.footnote ? `\n${c.footnote}` : '',
    '\n--\nAutomated message from CHMSU DRRMO. Please do not reply.',
  ];
  return { subject, html, text: lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim() };
}
