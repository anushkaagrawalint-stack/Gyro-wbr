'use client';

import Link from 'next/link';
import { useState } from 'react';

const input: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', height: 50, padding: '0 16px', fontSize: 16, color: '#1f1537',
  background: '#fff', border: '1px solid #e6e1f2', borderRadius: 14, outline: 'none', fontFamily: 'inherit',
};
const label: React.CSSProperties = { display: 'block', fontSize: 15, fontWeight: 700, color: '#1f1537', marginBottom: 8 };

const post = async (path: string, body: unknown) => {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'gwbr' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || 'Something went wrong.');
};

export default function ForgotPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState('');
  const ring = (name: string): React.CSSProperties => (focus === name ? { borderColor: '#7c3aed', boxShadow: '0 0 0 3px rgba(124,58,237,.18)' } : {});
  const field = (name: string, extra: React.CSSProperties = {}) => ({
    style: { ...input, ...ring(name), ...extra }, onFocus: () => setFocus(name), onBlur: () => setFocus(''),
  });

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await post('/api/forgot/request', { email });
      setNote(`If an account exists for ${email}, we sent a 6-digit code. It expires in 10 minutes.`);
      setStep(2);
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await post('/api/forgot/verify', { email, code, password });
      setDone(true);
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  }

  return (
    <>
      <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&display=swap" rel="stylesheet" />
      <div
        style={{
          minHeight: 'calc(100vh / .75)', width: '100%', display: 'grid', placeItems: 'center', padding: 16, fontFamily: "'Montserrat', 'Inter', system-ui, sans-serif",
          background: 'radial-gradient(120% 120% at 100% 100%, #6322bb 0%, #4a1f9a 28%, #321a6b 55%, #25104f 100%)',
        }}
      >
        <div style={{ display: 'grid', gap: 36, justifyItems: 'center', width: 'min(552px, 100%)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/kutlerri-logo.png" alt="Kutlerri" style={{ width: 230, height: 'auto' }} />
          <div style={{ width: '100%', boxSizing: 'border-box', background: '#fff', borderRadius: 24, padding: '44px 48px 40px', boxShadow: '0 24px 60px rgba(20,8,50,.35)' }}>
            <h1 style={{ margin: '0 0 6px', fontSize: 24, color: '#1f1537' }}>Reset your password</h1>
            <p style={{ margin: '0 0 28px', fontSize: 15, color: '#6b6580' }}>Weekly Business Review Dashboard</p>

            {done ? (
              <>
                <div role="status" style={{ color: '#166534', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: '14px 16px', fontSize: 15, marginBottom: 22 }}>
                  Your password has been changed. You can sign in with it now.
                </div>
                <Link href="/login" style={{ display: 'block', textAlign: 'center', height: 52, lineHeight: '52px', borderRadius: 14, background: '#7c3aed', color: '#fff', fontSize: 16, fontWeight: 700, textDecoration: 'none' }}>
                  Back to sign in
                </Link>
              </>
            ) : step === 1 ? (
              <form onSubmit={sendCode}>
                <label style={label} htmlFor="email">Email</label>
                <input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} {...field('email', { marginBottom: 28 })} />
                {error && <div role="alert" style={{ color: '#991b1b', fontSize: 13, marginBottom: 14 }}>{error}</div>}
                <button type="submit" disabled={busy} style={{ width: '100%', height: 52, border: 0, borderRadius: 14, background: '#7c3aed', color: '#fff', fontSize: 16, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1, fontFamily: 'inherit' }}>
                  {busy ? 'Sending...' : 'Send code'}
                </button>
              </form>
            ) : (
              <form onSubmit={reset}>
                {note && <div role="status" style={{ color: '#3730a3', background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 12, padding: '12px 14px', fontSize: 14, marginBottom: 22 }}>{note}</div>}
                <label style={label} htmlFor="code">6-digit code</label>
                <input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} {...field('code', { marginBottom: 22, letterSpacing: 6, fontFamily: 'monospace' })} />
                <label style={label} htmlFor="password">New password</label>
                <input id="password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} {...field('password', { marginBottom: 10 })} />
                <p style={{ margin: '0 0 22px', fontSize: 13, color: '#6b6580' }}>At least 8 characters.</p>
                {error && <div role="alert" style={{ color: '#991b1b', fontSize: 13, marginBottom: 14 }}>{error}</div>}
                <button type="submit" disabled={busy} style={{ width: '100%', height: 52, border: 0, borderRadius: 14, background: '#7c3aed', color: '#fff', fontSize: 16, fontWeight: 700, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1, fontFamily: 'inherit' }}>
                  {busy ? 'Saving...' : 'Set new password'}
                </button>
                <button type="button" onClick={() => { setStep(1); setError(''); setCode(''); setPassword(''); }} style={{ width: '100%', marginTop: 12, height: 44, border: 0, borderRadius: 12, background: 'transparent', color: '#7c3aed', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Use a different email
                </button>
              </form>
            )}

            {!done && (
              <p style={{ margin: '24px 0 0', textAlign: 'center', fontSize: 14 }}>
                <Link href="/login" style={{ color: '#7c3aed', fontWeight: 600, textDecoration: 'none' }}>Back to sign in</Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
