import { randomUUID } from 'node:crypto';

/**
 * Transactional email through the Resend REST API (no SDK). Needs RESEND_API_KEY and EMAIL_FROM.
 * Without RESEND_API_KEY it is a dev stub that logs to the console, so local development and tests
 * never try to send real mail. Retries 429/5xx with backoff and a stable Idempotency-Key so a retry
 * cannot send twice.
 */
export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendResult {
  id: string;
  stub: boolean;
}

const RESEND_URL = 'https://api.resend.com/emails';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function sendEmail(m: Mail): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || 'WBR <no-reply@kutlerri.ai>';
  if (!key) {
    // Dev stub: never sends, just shows what would have gone out.
    console.log(`\n[email stub -> no RESEND_API_KEY]\n  To: ${m.to}\n  Subject: ${m.subject}\n  ${m.text.replace(/\n/g, '\n  ')}\n`);
    return { id: 'dev-stub', stub: true };
  }
  const idempotencyKey = randomUUID();
  const body = JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text });
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await wait(300 * 2 ** (attempt - 1)); // 300ms, 600ms, 1200ms
    try {
      const r = await fetch(RESEND_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body,
      });
      if (r.ok) {
        const d = (await r.json().catch(() => ({}))) as { id?: string };
        return { id: d.id ?? 'sent', stub: false };
      }
      if (r.status === 429 || r.status >= 500) { lastErr = new Error(`Resend responded ${r.status}`); continue; } // transient: retry
      throw new Error(`Resend responded ${r.status}: ${(await r.text().catch(() => '')).slice(0, 200)}`); // 4xx: do not retry
    } catch (e) {
      lastErr = e; // network error: retry
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Email could not be sent.');
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const shell = (inner: string) =>
  `<div style="font-family:'Montserrat',Arial,sans-serif;max-width:520px;margin:0 auto;color:#1f1537">
     <div style="background:#381d7c;color:#fff;padding:20px 24px;border-radius:14px 14px 0 0;font-weight:700;font-size:18px">Gyro Republic - Weekly Business Review</div>
     <div style="background:#fff;border:1px solid #e6e1f2;border-top:0;border-radius:0 0 14px 14px;padding:24px">${inner}</div>
   </div>`;

const btn = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#7c3aed;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:12px">${esc(label)}</a>`;

/** The account's details and a sign-in link, sent when an admin adds a user. */
export async function sendWelcomeEmail(opts: { to: string; name: string; email: string; password: string; loginUrl: string }): Promise<SendResult> {
  const { to, name, email, password, loginUrl } = opts;
  const text = `Hi ${name},

An account was created for you on the Gyro Republic Weekly Business Review dashboard.

Sign in at: ${loginUrl}
Email: ${email}
Password: ${password}

Please sign in and keep these details private.`;
  const html = shell(
    `<p style="margin:0 0 14px">Hi ${esc(name)},</p>
     <p style="margin:0 0 14px">An account was created for you on the Weekly Business Review dashboard. Here are your sign-in details:</p>
     <table style="border-collapse:collapse;margin:0 0 18px;font-size:15px">
       <tr><td style="padding:4px 14px 4px 0;color:#6b6580">Email</td><td style="font-weight:600">${esc(email)}</td></tr>
       <tr><td style="padding:4px 14px 4px 0;color:#6b6580">Password</td><td style="font-weight:600;font-family:monospace">${esc(password)}</td></tr>
     </table>
     <p style="margin:0 0 20px">${btn(loginUrl, 'Sign in')}</p>
     <p style="margin:0;color:#6b6580;font-size:13px">Please keep these details private. You can change your password from the sign-in page.</p>`,
  );
  return sendEmail({ to, subject: 'Your Weekly Business Review account', html, text });
}

/** A one-time 6-digit code for the /forgot flow. */
export async function sendResetCodeEmail(opts: { to: string; name: string; code: string; minutes: number }): Promise<SendResult> {
  const { to, name, code, minutes } = opts;
  const text = `Hi ${name},

Your password reset code is: ${code}

It expires in ${minutes} minutes and can be used once. If you did not request this, you can ignore this email.`;
  const html = shell(
    `<p style="margin:0 0 14px">Hi ${esc(name)},</p>
     <p style="margin:0 0 10px">Your password reset code is:</p>
     <p style="margin:0 0 16px;font-size:30px;font-weight:700;letter-spacing:6px;font-family:monospace">${esc(code)}</p>
     <p style="margin:0;color:#6b6580;font-size:13px">It expires in ${minutes} minutes and can be used once. If you did not request this, you can ignore this email.</p>`,
  );
  return sendEmail({ to, subject: 'Your password reset code', html, text });
}
