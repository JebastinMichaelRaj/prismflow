import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Banner, Spinner } from '../../components/ui/Feedback';
import { TextField } from '../../components/ui/Form';
import { useAuth } from '../../context/AuthContext';
import { toApiError } from '../../services/api';
import { emailProblem, homeFor, passwordProblem } from '../../utils/format';
import { AuthShell } from './AuthShell';
import { PORTALS } from './portals';

export default function Register() {
  const { register, user } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', department: '', password: '', confirm: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (f.name.trim().length < 2) fe.name = 'Enter your full name';
    const em = emailProblem(f.email); if (em) fe.email = em;
    const pw = passwordProblem(f.password); if (pw) fe.password = pw;
    if (f.confirm !== f.password) fe.confirm = 'Passwords do not match';
    setErrs(fe);
    if (Object.keys(fe).length) return;
    setBusy(true); setErr(null);
    try {
      const u = await register({ name: f.name.trim(), email: f.email.trim(), password: f.password, department: f.department.trim() || undefined });
      nav(homeFor(u.role), { replace: true });
    } catch (e2) {
      const a = toApiError(e2);
      if (a.details) setErrs(a.details);
      setErr(a.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell portal={PORTALS[0]} title="Create your account" subtitle="For people who need to raise tickets. Team accounts are created by an admin.">
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        {err && <Banner tone="bad">{err}</Banner>}
        <TextField label="Full name" value={f.name} onChange={set('name')} error={errs.name} autoComplete="name" autoFocus />
        <TextField label="Work email" type="email" value={f.email} onChange={set('email')} error={errs.email} autoComplete="email" />
        <TextField label="Department (optional)" value={f.department} onChange={set('department')} error={errs.department} />
        <TextField label="Password" type="password" value={f.password} onChange={set('password')} error={errs.password} autoComplete="new-password" hint="10+ characters with upper-case, lower-case and a number." />
        <TextField label="Confirm password" type="password" value={f.confirm} onChange={set('confirm')} error={errs.confirm} autoComplete="new-password" />
        <button className="btn btn-primary h-10 w-full" disabled={busy}>{busy ? <Spinner /> : 'Create account'}</button>
      </form>
      <p className="mt-6 text-center text-[13px] text-muted">Already registered? <Link to="/login/user" className="font-medium text-brand hover:underline">Sign in</Link></p>
    </AuthShell>
  );
}
