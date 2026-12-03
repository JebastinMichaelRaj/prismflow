import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Banner, Spinner } from '../../components/ui/Feedback';
import { TextField } from '../../components/ui/Form';
import { toApiError } from '../../services/api';
import { authApi } from '../../services/endpoints';
import { useToast } from '../../context/ToastContext';
import { emailProblem, passwordProblem } from '../../utils/format';
import { AuthShell } from './AuthShell';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string; devResetToken?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const p = emailProblem(email);
    if (p) return setErr(p);
    setBusy(true); setErr(null);
    try { setDone(await authApi.forgot(email.trim())); } catch (e2) { setErr(toApiError(e2).message); }
    setBusy(false);
  };
  return (
    <AuthShell title="Reset your password" subtitle="We’ll send a reset link if the email is registered.">
      {done ? (
        <div className="space-y-4">
          <Banner tone="ok">{done.message}</Banner>
          {done.devResetToken && (
            <Banner tone="warn">Development mode: no mail server is configured, so use <Link className="font-semibold underline" to={`/reset-password?token=${done.devResetToken}`}>this reset link</Link>.</Banner>
          )}
          <Link to="/login" className="btn btn-secondary w-full">Back to sign in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {err && <Banner tone="bad">{err}</Banner>}
          <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          <button className="btn btn-primary h-10 w-full" disabled={busy}>{busy ? <Spinner /> : 'Send reset link'}</button>
          <Link to="/login" className="block text-center text-[13px] text-muted hover:text-ink">← Back to sign in</Link>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const nav = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const p = passwordProblem(pw); if (p) errs.password = p;
    if (pw !== confirm) errs.confirm = 'Passwords do not match';
    setFe(errs);
    if (Object.keys(errs).length) return;
    setBusy(true); setErr(null);
    try { await authApi.reset(token, pw); toast.success('Password updated', 'Sign in with your new password.'); nav('/login', { replace: true }); }
    catch (e2) { setErr(toApiError(e2).message); setBusy(false); }
  };
  if (!token) return <AuthShell title="Reset link missing"><Banner tone="bad">This page needs a reset link. <Link className="underline" to="/forgot-password">Request a new one</Link>.</Banner></AuthShell>;
  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {err && <Banner tone="bad">{err} <Link to="/forgot-password" className="underline">Request a new link</Link></Banner>}
        <TextField label="New password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} error={fe.password} autoComplete="new-password" hint="10+ characters with upper-case, lower-case and a number." autoFocus />
        <TextField label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={fe.confirm} autoComplete="new-password" />
        <button className="btn btn-primary h-10 w-full" disabled={busy}>{busy ? <Spinner /> : 'Update password'}</button>
      </form>
    </AuthShell>
  );
}
