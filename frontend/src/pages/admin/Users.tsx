import { Plus, Search, Trash2, UserCog } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AvailabilityBadge } from '../../components/ui/Badges';
import { Banner, EmptyState, ErrorState, Skeleton, Spinner } from '../../components/ui/Feedback';
import { SelectField, TextField } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';
import { Avatar, PageHeader, Pagination, ProgressBar, Section, SkillChips } from '../../components/ui/Misc';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { WorkloadList } from '../../features/tickets/Workload';
import { useAsync } from '../../hooks/useAsync';
import { toApiError } from '../../services/api';
import { adminApi } from '../../services/endpoints';
import type { Availability, ManagedUser, Role, Skill } from '../../types';
import { passwordProblem, emailProblem, ROLE_LABEL, timeAgo, cx } from '../../utils/format';

const ROLES: Role[] = ['ADMIN', 'STAFF', 'TESTER', 'USER'];

function SkillEditor({ value, onChange }: { value: Skill[]; onChange: (s: Skill[]) => void }) {
  const [name, setName] = useState('');
  const [level, setLevel] = useState(70);
  const add = () => {
    const n = name.trim();
    if (!n || value.some((s) => s.name.toLowerCase() === n.toLowerCase())) return;
    onChange([...value, { name: n, level }]);
    setName('');
  };
  return (
    <div>
      <p className="label">Skills & proficiency (1–100)</p>
      <ul className="mb-2 space-y-1.5">
        {value.map((s, i) => (
          <li key={s.name} className="flex items-center gap-2">
            <span className="w-32 truncate text-[13px]">{s.name}</span>
            <input type="range" min={1} max={100} value={s.level} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, level: Number(e.target.value) } : x)))} className="flex-1 accent-[rgb(var(--c-brand))]" aria-label={`${s.name} level`} />
            <span className="w-8 text-right text-xs tabular-nums">{s.level}</span>
            <button className="btn btn-ghost btn-icon h-7 w-7" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
          </li>
        ))}
        {!value.length && <li className="text-xs text-muted">No skills yet.</li>}
      </ul>
      <div className="flex gap-2">
        <input className="input" placeholder="Add a skill, e.g. React" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} aria-label="New skill name" />
        <input className="input w-20" type="number" min={1} max={100} value={level} onChange={(e) => setLevel(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} aria-label="New skill level" />
        <button className="btn btn-secondary" onClick={add} type="button"><Plus className="h-4 w-4" />Add</button>
      </div>
    </div>
  );
}

function UserDialog({ open, onClose, user, onSaved }: { open: boolean; onClose: () => void; user: ManagedUser | null; onSaved: () => void }) {
  const toast = useToast();
  const { user: me } = useAuth();
  const edit = !!user;
  const blank = { name: '', email: '', password: '', role: 'STAFF' as Role, title: '', department: '', isActive: true, maxCapacity: 4, availability: 'AVAILABLE' as Availability, skills: [] as Skill[], specialties: '' };
  const [f, setF] = useState(blank);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErr(null); setFe({});
    setF(user ? { name: user.name, email: user.email, password: '', role: user.role, title: user.title ?? '', department: user.department ?? '', isActive: user.isActive, maxCapacity: user.profile?.maxCapacity ?? 4, availability: user.profile?.availability ?? 'AVAILABLE', skills: user.profile?.skills ?? [], specialties: (user.profile?.specialties ?? []).join(', ') } : blank);
  }, [open, user]); // eslint-disable-line react-hooks/exhaustive-deps
  const team = f.role === 'STAFF' || f.role === 'TESTER';
  const self = user?.id === me?.id;

  const save = async () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 2) e.name = 'Enter a name';
    if (!edit) { const m = emailProblem(f.email); if (m) e.email = m; const p = passwordProblem(f.password); if (p) e.password = p; }
    if (edit && f.password) { const p = passwordProblem(f.password); if (p) e.password = p; }
    setFe(e);
    if (Object.keys(e).length) return;
    setBusy(true); setErr(null);
    const specialties = f.specialties.split(',').map((s) => s.trim()).filter(Boolean);
    try {
      if (!edit) {
        await adminApi.createUser({ name: f.name.trim(), email: f.email.trim(), password: f.password, role: f.role, title: f.title.trim() || undefined, department: f.department.trim() || undefined, ...(team ? { skills: f.skills, maxCapacity: f.maxCapacity, specialties } : {}) });
        toast.success('User created', `${f.name} can now sign in.`);
      } else {
        await adminApi.updateUser(user!.id, { name: f.name.trim(), title: f.title.trim(), department: f.department.trim(), ...(f.role !== user!.role ? { role: f.role } : {}), ...(f.isActive !== user!.isActive ? { isActive: f.isActive } : {}), ...(f.password ? { password: f.password } : {}) });
        if (team && (user!.role === 'STAFF' || user!.role === 'TESTER') && f.role === user!.role) await adminApi.updateProfile(user!.id, { skills: f.skills, maxCapacity: f.maxCapacity, availability: f.availability, specialties });
        toast.success('Changes saved');
      }
      onSaved(); onClose();
    } catch (e2) { const a = toApiError(e2); setErr(a.message); if (a.details) setFe(a.details); }
    setBusy(false);
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title={edit ? `Edit ${user!.name}` : 'Add a user'} description={edit ? user!.email : 'Create a team member or requester account.'}
      footer={<><button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : edit ? 'Save changes' : 'Create user'}</button></>}>
      <div className="space-y-4">
        {err && <Banner tone="bad">{err}</Banner>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} error={fe.name} required />
          <TextField label="Email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} error={fe.email} disabled={edit} required />
          <SelectField label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} disabled={self} hint={edit && f.role !== user!.role ? 'Reassign active tickets first.' : undefined}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</SelectField>
          <TextField label="Job title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={fe.title} />
          <TextField label="Department" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} />
          <TextField label={edit ? 'New password (optional)' : 'Initial password'} type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} error={fe.password} autoComplete="new-password" hint="10+ characters, upper & lower case, and a number." required={!edit} />
        </div>
        {team && (
          <div className="space-y-4 rounded-xl border border-line p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{f.role === 'STAFF' ? 'Developer' : 'Tester'} profile — drives assignment scoring</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label="Max concurrent tickets" type="number" min={1} max={50} value={f.maxCapacity} onChange={(e) => setF({ ...f, maxCapacity: Number(e.target.value) })} error={fe.maxCapacity} />
              {edit && <SelectField label="Availability" value={f.availability} onChange={(e) => setF({ ...f, availability: e.target.value as Availability })}>{(['AVAILABLE', 'BUSY', 'AWAY', 'ON_LEAVE'] as Availability[]).map((a) => <option key={a} value={a}>{a.replace('_', ' ').toLowerCase()}</option>)}</SelectField>}
              <TextField className={edit ? '' : 'sm:col-span-2'} label="Category specialties" value={f.specialties} onChange={(e) => setF({ ...f, specialties: e.target.value })} hint="Comma separated, e.g. Backend, Performance" />
            </div>
            <SkillEditor value={f.skills} onChange={(skills) => setF({ ...f, skills })} />
          </div>
        )}
        {edit && !self && (
          <label className="flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />Account is active <span className="text-xs text-muted">(deactivating signs the person out immediately)</span></label>
        )}
      </div>
    </Modal>
  );
}

export default function Users() {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [dlg, setDlg] = useState<{ user: ManagedUser | null } | null>(null);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const users = useAsync(() => adminApi.users({ q: dq, role, page, limit: 15 }), [dq, role, page]);
  const dev = useAsync(() => adminApi.workload('DEV'), [], { live: true });
  const qa = useAsync(() => adminApi.workload('TEST'), [], { live: true });

  return (
    <div>
      <PageHeader title="Users & staff" subtitle="Manage accounts, skills and capacity. Skills and limits feed the assignment engine." actions={<button className="btn btn-primary" onClick={() => setDlg({ user: null })}><Plus className="h-4 w-4" />Add user</button>} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Section flush>
          <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
            <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" /><input className="input pl-9" placeholder="Search name or email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" /></div>
            <select className="input w-auto" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} aria-label="Filter by role"><option value="">All roles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
          </div>
          {users.loading && !users.data ? <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
            : users.error ? <ErrorState error={users.error} onRetry={users.reload} />
            : !users.data?.items.length ? <EmptyState title="No users found" />
            : (<>
              <ul className="divide-y divide-line">
                {users.data.items.map((u) => (
                  <li key={u.id} className={cx('flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5', !u.isActive && 'opacity-60')}>
                    <Avatar name={u.name} color={u.avatarColor} size={36} />
                    <div className="min-w-0 flex-1 basis-48"><p className="truncate text-[13px] font-semibold">{u.name}</p><p className="truncate text-xs text-muted">{u.email}{u.title ? ` · ${u.title}` : ''}</p>
                      {u.profile && <div className="mt-1.5"><SkillChips skills={u.profile.skills} max={4} /></div>}</div>
                    <span className="badge" data-tone={u.role === 'ADMIN' ? 'info' : u.role === 'USER' ? 'muted' : 'ok'}>{ROLE_LABEL[u.role]}</span>
                    {u.profile && <AvailabilityBadge value={u.profile.availability} />}
                    {!u.isActive && <span className="badge" data-tone="bad">Inactive</span>}
                    <span className="hidden text-[11px] text-faint lg:block">{u.lastLoginAt ? `Seen ${timeAgo(u.lastLoginAt)}` : 'Never signed in'}</span>
                    <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ user: u })}><UserCog className="h-3.5 w-3.5" />Edit</button>
                  </li>
                ))}
              </ul>
              <Pagination meta={users.data.meta} onPage={setPage} />
            </>)}
        </Section>
        <div className="space-y-5">
          <Section title="Developer capacity"><WorkloadList rows={dev.data ?? []} /></Section>
          <Section title="Tester capacity"><WorkloadList rows={qa.data ?? []} /></Section>
        </div>
      </div>
      <UserDialog open={!!dlg} onClose={() => setDlg(null)} user={dlg?.user ?? null} onSaved={() => { users.reload(); dev.reload(); qa.reload(); }} />
      {void ProgressBar}
    </div>
  );
}
