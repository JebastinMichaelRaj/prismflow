import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner, ErrorState, PageLoader, Spinner } from '../../components/ui/Feedback';
import { SelectField, TextArea, TextField } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';
import { PageHeader, Section, SkillChips, Tabs } from '../../components/ui/Misc';
import { useLive } from '../../context/LiveContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { toApiError } from '../../services/api';
import { adminApi } from '../../services/endpoints';
import type { Priority, Role, Skill } from '../../types';
import { PRIORITIES } from '../../types';
import { PRIORITY_LABEL, ROLE_LABEL, cx } from '../../utils/format';
import { PriorityBadge } from '../../components/ui/Badges';

type Cat = { _id: string; name: string; description?: string; defaultSkills: Skill[]; isActive: boolean };

function CategoryDialog({ open, onClose, cat, onSaved }: { open: boolean; onClose: () => void; cat: Cat | null; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [active, setActive] = useState(true);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [sn, setSn] = useState('');
  const [sl, setSl] = useState(70);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setName(cat?.name ?? ''); setDesc(cat?.description ?? ''); setActive(cat?.isActive ?? true); setSkills(cat?.defaultSkills ?? []); setErr(null); setSn(''); } }, [open, cat]);
  const save = async () => {
    if (name.trim().length < 2) return setErr('Name needs at least 2 characters');
    setBusy(true); setErr(null);
    try {
      const body = { name: name.trim(), description: desc.trim() || undefined, defaultSkills: skills, isActive: active };
      if (cat) await adminApi.updateCategory(cat._id, body); else await adminApi.createCategory(body);
      toast.success(cat ? 'Category updated' : 'Category created'); onSaved(); onClose();
    } catch (e) { setErr(toApiError(e).message); }
    setBusy(false);
  };
  return (
    <Modal open={open} onClose={onClose} title={cat ? 'Edit category' : 'New category'} description="Default skills seed the ticket’s required skills, which drive assignment scoring."
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner /> : 'Save'}</button></>}>
      <div className="space-y-4">
        {err && <Banner tone="bad">{err}</Banner>}
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <TextArea label="Description" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <div>
          <p className="label">Default required skills (level needed)</p>
          <ul className="mb-2 flex flex-wrap gap-1.5">{skills.map((s) => <li key={s.name} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-1 text-xs">{s.name} <b>{s.level}</b><button onClick={() => setSkills(skills.filter((x) => x.name !== s.name))} aria-label={`Remove ${s.name}`}><Trash2 className="h-3 w-3 text-muted" /></button></li>)}</ul>
          <div className="flex gap-2">
            <input className="input" placeholder="Skill name" value={sn} onChange={(e) => setSn(e.target.value)} aria-label="Skill name" />
            <input className="input w-20" type="number" min={1} max={100} value={sl} onChange={(e) => setSl(Number(e.target.value))} aria-label="Level" />
            <button className="btn btn-secondary" type="button" onClick={() => { const n = sn.trim(); if (n && !skills.some((s) => s.name.toLowerCase() === n.toLowerCase())) { setSkills([...skills, { name: n, level: Math.min(100, Math.max(1, sl)) }]); setSn(''); } }}><Plus className="h-4 w-4" />Add</button>
          </div>
        </div>
        {cat && <label className="flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Active (inactive categories can’t be chosen on new tickets)</label>}
      </div>
    </Modal>
  );
}

function Categories() {
  const { reloadMeta } = useLive();
  const { data, loading, error, reload } = useAsync(() => adminApi.categories(), []);
  const [dlg, setDlg] = useState<{ cat: Cat | null } | null>(null);
  if (loading && !data) return <PageLoader rows={2} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  return (
    <Section title="Ticket categories" flush actions={<button className="btn btn-primary btn-sm" onClick={() => setDlg({ cat: null })}><Plus className="h-3.5 w-3.5" />New category</button>}>
      <ul className="divide-y divide-line">
        {data?.map((c) => (
          <li key={c._id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 basis-48"><p className="text-[13px] font-semibold">{c.name}{!c.isActive && <span className="badge ml-2" data-tone="muted">Inactive</span>}</p>{c.description && <p className="text-xs text-muted">{c.description}</p>}</div>
            <div className="min-w-[160px]">{c.defaultSkills.length ? <SkillChips skills={c.defaultSkills} max={5} /> : <span className="text-xs text-faint">No default skills</span>}</div>
            <button className="btn btn-secondary btn-sm" onClick={() => setDlg({ cat: c })}><Pencil className="h-3.5 w-3.5" />Edit</button>
          </li>
        ))}
      </ul>
      <CategoryDialog open={!!dlg} onClose={() => setDlg(null)} cat={dlg?.cat ?? null} onSaved={() => { reload(); reloadMeta(); }} />
    </Section>
  );
}

function Sla() {
  const toast = useToast();
  const { meta, reloadMeta } = useLive();
  const [edit, setEdit] = useState<Record<string, { r: string; s: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [nw, setNw] = useState({ priority: 'HIGH' as Priority, category: '', responseHours: '2', resolutionHours: '12' });
  const [err, setErr] = useState<string | null>(null);
  if (!meta) return <PageLoader rows={2} />;
  const rules = meta.sla ?? [];
  const key = (p: string, c: string) => `${p}|${c}`;
  const save = async (p: Priority, c: string, r: number, s: number) => {
    setBusy(key(p, c)); setErr(null);
    try { await adminApi.upsertSla({ priority: p, category: c, responseHours: r, resolutionHours: s }); toast.success('SLA rule saved', 'Applies to new tickets and re-prioritised tickets.'); await reloadMeta(); setEdit((e) => { const n = { ...e }; delete n[key(p, c)]; return n; }); }
    catch (e) { const a = toApiError(e); setErr(a.details ? Object.values(a.details).join(' ') : a.message); }
    setBusy(null);
  };
  return (
    <div className="space-y-5">
      <Banner tone="info">The resolution target sets each ticket’s SLA deadline from its creation time. A category-specific rule overrides the default for that priority.</Banner>
      {err && <Banner tone="bad">{err}</Banner>}
      <Section title="SLA rules" flush>
        <div className="scroll-x"><table className="w-full min-w-[640px] text-[13px]">
          <thead><tr><th className="th">Priority</th><th className="th">Category</th><th className="th">First response (h)</th><th className="th">Resolution (h)</th><th className="th" /></tr></thead>
          <tbody className="divide-y divide-line">
            {[...rules].sort((a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || a.category.localeCompare(b.category)).map((r) => {
              const k = key(r.priority, r.category); const e = edit[k];
              return (
                <tr key={r._id}>
                  <td className="td"><PriorityBadge priority={r.priority} /></td>
                  <td className="td">{r.category === '*' ? <span className="text-muted">All categories (default)</span> : r.category}</td>
                  <td className="td"><input className="input h-8 w-24" type="number" min={0.25} step={0.25} value={e?.r ?? r.responseHours} onChange={(ev) => setEdit({ ...edit, [k]: { r: ev.target.value, s: e?.s ?? String(r.resolutionHours) } })} aria-label={`${r.priority} response hours`} /></td>
                  <td className="td"><input className="input h-8 w-24" type="number" min={0.5} step={0.5} value={e?.s ?? r.resolutionHours} onChange={(ev) => setEdit({ ...edit, [k]: { r: e?.r ?? String(r.responseHours), s: ev.target.value } })} aria-label={`${r.priority} resolution hours`} /></td>
                  <td className="td text-right whitespace-nowrap">
                    {e && <button className="btn btn-primary btn-sm" disabled={busy === k} onClick={() => save(r.priority, r.category, Number(e.r), Number(e.s))}>{busy === k ? <Spinner /> : <Check className="h-3.5 w-3.5" />}Save</button>}
                    {r.category !== '*' && <button className="btn btn-ghost btn-sm ml-1" onClick={async () => { try { await adminApi.deleteSla(r._id); await reloadMeta(); toast.success('Override removed'); } catch (x) { toast.fail(x); } }} aria-label="Delete override"><Trash2 className="h-3.5 w-3.5" /></button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </Section>
      <Section title="Add a category-specific rule">
        <div className="grid gap-3 sm:grid-cols-5">
          <SelectField label="Priority" value={nw.priority} onChange={(e) => setNw({ ...nw, priority: e.target.value as Priority })}>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</SelectField>
          <SelectField label="Category" value={nw.category} onChange={(e) => setNw({ ...nw, category: e.target.value })}><option value="">Choose…</option>{meta.categories.map((c) => <option key={c.id}>{c.name}</option>)}</SelectField>
          <TextField label="Response (h)" type="number" min={0.25} step={0.25} value={nw.responseHours} onChange={(e) => setNw({ ...nw, responseHours: e.target.value })} />
          <TextField label="Resolution (h)" type="number" min={0.5} step={0.5} value={nw.resolutionHours} onChange={(e) => setNw({ ...nw, resolutionHours: e.target.value })} />
          <div className="flex items-end"><button className="btn btn-primary w-full" disabled={!nw.category || busy === 'new'} onClick={async () => { await save(nw.priority, nw.category, Number(nw.responseHours), Number(nw.resolutionHours)); }}><Plus className="h-4 w-4" />Add rule</button></div>
        </div>
      </Section>
    </div>
  );
}

const ADMIN_ONLY = new Set(['user:manage', 'staff:manage', 'role:manage', 'config:manage', 'ticket:assign', 'audit:view', 'report:view', 'ticket:read:all', 'ticket:update']);

function Roles() {
  const toast = useToast();
  const { data, loading, error, reload } = useAsync(() => adminApi.roles(), []);
  const [draft, setDraft] = useState<Partial<Record<Role, string[]>>>({});
  const [busy, setBusy] = useState<Role | null>(null);
  if (loading && !data) return <PageLoader rows={3} />;
  if (error || !data) return <ErrorState error={error ?? { message: 'Failed' }} onRetry={reload} />;
  const roles = data.roles.filter((r) => r.name !== 'ADMIN');
  const groups = [...new Set(data.permissions.map((p) => p.group))];
  const cur = (r: Role, base: string[]) => draft[r] ?? base;
  return (
    <div className="space-y-5">
      <Banner tone="warn">Permissions are enforced by the API on every request and take effect immediately. Management permissions are reserved for admins and cannot be delegated. The Admin role always holds every permission.</Banner>
      <Section flush>
        <div className="scroll-x"><table className="w-full min-w-[560px] text-[13px]">
          <thead><tr><th className="th">Permission</th>{roles.map((r) => <th key={r.name} className="th text-center">{ROLE_LABEL[r.name]}</th>)}</tr></thead>
          <tbody>
            {groups.map((g) => (
              <>
                <tr key={`g-${g}`}><td colSpan={roles.length + 1} className="bg-surface-2/60 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-faint">{g}</td></tr>
                {data.permissions.filter((p) => p.group === g).map((p) => (
                  <tr key={p.key} className="border-t border-line/60">
                    <td className="td font-mono text-xs">{p.key}</td>
                    {roles.map((r) => {
                      const on = cur(r.name, r.permissions).includes(p.key);
                      const locked = ADMIN_ONLY.has(p.key);
                      return <td key={r.name} className="td text-center"><input type="checkbox" checked={on} disabled={locked} aria-label={`${ROLE_LABEL[r.name]}: ${p.key}`} onChange={() => setDraft({ ...draft, [r.name]: on ? cur(r.name, r.permissions).filter((x) => x !== p.key) : [...cur(r.name, r.permissions), p.key] })} /></td>;
                    })}
                  </tr>
                ))}
              </>
            ))}
          </tbody>
        </table></div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-line p-3">
          {roles.map((r) => {
            const dirty = draft[r.name] && JSON.stringify([...draft[r.name]!].sort()) !== JSON.stringify([...r.permissions].sort());
            return <button key={r.name} className={cx('btn btn-sm', dirty ? 'btn-primary' : 'btn-secondary')} disabled={!dirty || busy === r.name} onClick={async () => { setBusy(r.name); try { await adminApi.setPermissions(r.name, draft[r.name]!); toast.success(`${ROLE_LABEL[r.name]} permissions saved`); setDraft((d) => { const n = { ...d }; delete n[r.name]; return n; }); await reload(); } catch (e) { toast.fail(e, 'Could not save'); } setBusy(null); }}>{busy === r.name ? <Spinner /> : null}Save {ROLE_LABEL[r.name]}</button>;
          })}
        </div>
      </Section>
    </div>
  );
}

export default function Settings() {
  const [tab, setTab] = useState<'categories' | 'sla' | 'roles'>('categories');
  return (
    <div>
      <PageHeader title="Settings" subtitle="Categories, SLA targets and role permissions." />
      <Tabs value={tab} onChange={setTab} className="mb-5" tabs={[{ id: 'categories', label: 'Categories' }, { id: 'sla', label: 'SLA configuration' }, { id: 'roles', label: 'Roles & permissions' }]} />
      {tab === 'categories' && <Categories />}
      {tab === 'sla' && <Sla />}
      {tab === 'roles' && <Roles />}
    </div>
  );
}
