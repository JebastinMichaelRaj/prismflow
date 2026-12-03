import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Banner, Spinner } from '../../components/ui/Feedback';
import { TextField } from '../../components/ui/Form';
import { useAuth } from '../../context/AuthContext';
import { toApiError } from '../../services/api';
import { emailProblem, homeFor } from '../../utils/format';
import { AuthShell } from './AuthShell';
import { PORTALS, portalBySlug } from './portals';

export function PortalChooser() {
  return (
    <AuthShell title="Sign in to PrismFlow" subtitle="Choose the workspace that matches your role.">
      <ul className="space-y-2.5">
        {PORTALS.map((p) => (
          <li key={p.slug}>
            <Link to={`/login/${p.slug}`} className="group flex items-center gap-3.5 rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-brand/50 hover:bg-surface-2">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg" style={{ background: `rgb(${p.hue} / .14)`, color: `rgb(${p.hue})` }}><p.icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{p.title}</span><span className="block truncate text-xs text-muted">{p.tagline}</span></span>
              <ArrowRight className="h-4 w-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-center text-[13px] text-muted">New requester? <Link to="/register" className="font-medium text-brand hover:underline">Create an account</Link></p>
    </AuthShell>
  );
}

export function Login() {
  const { portal: slug } = useParams();
  const portal = portalBySlug(slug);
  const { login, user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<{ email?: string; password?: string }>({});

  if (!portal) return <Navigate to="/login" replace />;
  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fe = { email: emailProblem(email) ?? undefined, password: password ? undefined : 'Enter your password' };
    setFieldErr(fe);
    if (fe.email || fe.password) return;
    setBusy(true);
    setErr(null);
    try {
      const u = await login(email.trim(), password, portal.role);
      nav(loc.state?.from && loc.state.from !== '/' ? loc.state.from : homeFor(u.role), { replace: true });
    } catch (e2) {
      const a = toApiError(e2);
      setErr(a.status === 403 ? `This account isn’t a ${portal.title.toLowerCase()} account. Use the portal for your role.` : a.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell portal={portal} title={portal.title} subtitle="Sign in with your work email.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {err && <Banner tone="bad">{err}</Banner>}
        <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={fieldErr.email} autoFocus placeholder="you@company.com" />
        <div>
          <TextField label="Password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={fieldErr.password} />
          <div className="mt-1.5 flex items-center justify-between">
            <button type="button" className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink" onClick={() => setShow((s) => !s)}>{show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{show ? 'Hide' : 'Show'} password</button>
            <Link to="/forgot-password" className="text-xs font-medium text-brand hover:underline">Forgot password?</Link>
          </div>
        </div>
        <button className="btn btn-primary h-10 w-full" disabled={busy}>{busy ? <Spinner /> : 'Sign in'}</button>
        {import.meta.env.DEV && (
          <button type="button" className="w-full rounded-lg border border-dashed border-line px-3 py-2 text-xs text-muted hover:border-brand/50 hover:text-ink" onClick={() => { setEmail(portal.demo); setPassword('PrismFlow#2026'); }}>
            Dev only: fill demo {portal.role.toLowerCase()} credentials
          </button>
        )}
      </form>
      <div className="mt-6 flex items-center justify-between text-[13px] text-muted">
        <Link to="/login" className="hover:text-ink">← Other portals</Link>
        {portal.role === 'USER' && <Link to="/register" className="font-medium text-brand hover:underline">Create account</Link>}
      </div>
    </AuthShell>
  );
}
