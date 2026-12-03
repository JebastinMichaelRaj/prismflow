import { LogOut, Moon, Sun } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Spinner } from '../components/ui/Feedback';
import { TextField } from '../components/ui/Form';
import { Avatar, PageHeader, Section, SkillChips } from '../components/ui/Misc';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { toApiError, setAccessToken } from '../services/api';
import { authApi } from '../services/endpoints';
import { ROLE_LABEL, cx, passwordProblem } from '../utils/format';

export default function Account() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const nav = useNavigate();
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [conf, setConf] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const change = async (e: FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (!cur) x.cur = 'Enter your current password';
    const p = passwordProblem(pw); if (p) x.pw = p;
    if (pw !== conf) x.conf = 'Passwords do not match';
    setFe(x);
    if (Object.keys(x).length) return;
    setBusy(true); setErr(null);
    try { await authApi.changePassword(cur, pw); setAccessToken(null); toast.success('Password changed', 'Please sign in again.'); await logout(); nav('/login'); }
    catch (e2) { const a = toApiError(e2); setErr(a.message); if (a.details?.currentPassword) setFe({ cur: a.details.currentPassword }); setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Account & security" />
      <Section>
        <div className="flex items-center gap-4"><Avatar name={user.name} color={user.avatarColor} size={56} />
          <div className="min-w-0"><p className="text-lg font-semibold">{user.name}</p><p className="text-[13px] text-muted">{user.email}</p><p className="mt-1 flex flex-wrap items-center gap-2"><span className="badge" data-tone="info">{ROLE_LABEL[user.role]}</span>{user.title && <span className="text-xs text-muted">{user.title}</span>}{user.department && <span className="text-xs text-muted">· {user.department}</span>}</p></div></div>
        {user.profile && <div className="mt-5 border-t border-line pt-4"><p className="mb-2 text-xs font-medium text-muted">Skills · capacity {user.profile.maxCapacity}</p><SkillChips skills={user.profile.skills} max={12} /></div>}
      </Section>
      <Section title="Appearance">
        <div className="grid max-w-sm grid-cols-2 gap-2" role="radiogroup" aria-label="Theme">
          {([['light', 'Light', Sun], ['dark', 'Dark', Moon]] as const).map(([t, label, Icon]) => (
            <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)} className={cx('flex items-center justify-center gap-2 rounded-lg border px-3 py-3 text-[13px] font-medium', theme === t ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line text-muted hover:text-ink')}><Icon className="h-4 w-4" />{label}</button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Saved on this device and restored on every visit.</p>
      </Section>
      <Section title="Change password">
        <form onSubmit={change} className="max-w-sm space-y-4" noValidate>
          {err && <Banner tone="bad">{err}</Banner>}
          <TextField label="Current password" type="password" value={cur} onChange={(e) => setCur(e.target.value)} error={fe.cur} autoComplete="current-password" />
          <TextField label="New password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} error={fe.pw} autoComplete="new-password" hint="10+ characters with upper-case, lower-case and a number." />
          <TextField label="Confirm new password" type="password" value={conf} onChange={(e) => setConf(e.target.value)} error={fe.conf} autoComplete="new-password" />
          <button className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Update password'}</button>
          <p className="text-xs text-muted">You’ll be signed out on every device.</p>
        </form>
      </Section>
      <Section title="Sessions">
        <button className="btn btn-secondary" onClick={async () => { try { await authApi.logoutAll(); setAccessToken(null); await logout(); nav('/login'); } catch (e) { toast.fail(e); } }}><LogOut className="h-4 w-4" />Sign out of all devices</button>
      </Section>
    </div>
  );
}
