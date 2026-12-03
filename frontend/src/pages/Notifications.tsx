import { Bell, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import { PageHeader, Pagination, Section, Tabs } from '../components/ui/Misc';
import { useLive } from '../context/LiveContext';
import { useAsync } from '../hooks/useAsync';
import { notificationApi } from '../services/endpoints';
import { cx, fmtDateTime, timeAgo } from '../utils/format';

export default function Notifications() {
  const { markRead, markAllRead, unread, liveTick } = useLive();
  const nav = useNavigate();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload, setData } = useAsync(() => notificationApi.list({ unread: tab === 'unread' ? 'true' : undefined, page, limit: 20 }), [tab, page, liveTick, unread]);
  return (
    <div>
      <PageHeader title="Notifications" subtitle={unread ? `${unread} unread` : 'You’re all caught up'} actions={<button className="btn btn-secondary" disabled={!unread} onClick={async () => { await markAllRead(); reload(); }}><CheckCheck className="h-4 w-4" />Mark all read</button>} />
      <Section flush>
        <Tabs value={tab} onChange={(t) => { setTab(t); setPage(1); }} tabs={[{ id: 'all', label: 'All' }, { id: 'unread', label: 'Unread', count: unread }]} className="px-3 sm:px-4" />
        {loading && !data ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div> : error ? <ErrorState error={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState icon={<Bell className="h-5 w-5" />} title={tab === 'unread' ? 'No unread notifications' : 'No notifications yet'} message="Assignments, status changes, QA results and comments will show up here." />
          : (<>
            <ul className="divide-y divide-line">
              {data.items.map((n) => (
                <li key={n.id}><button className={cx('flex w-full gap-3 px-4 py-3.5 text-left hover:bg-surface-2/70 sm:px-5', !n.read && 'bg-brand-soft/50')}
                  onClick={async () => { if (!n.read) { await markRead(n.id); setData(data && { ...data, items: data.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) }); } if (n.ticketId) nav(`/tickets/${n.ticketId}`); }}>
                  <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-transparent' : 'bg-brand')} />
                  <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold">{n.title}{n.ticketId && <span className="ml-2 text-xs font-normal text-brand-ink">{n.ticketId}</span>}</span><span className="block text-[13px] text-muted">{n.message}</span></span>
                  <time className="shrink-0 text-[11px] text-faint" title={fmtDateTime(n.createdAt)}>{timeAgo(n.createdAt)}</time>
                </button></li>
              ))}
            </ul>
            <Pagination meta={data.meta} onPage={setPage} />
          </>)}
      </Section>
    </div>
  );
}
