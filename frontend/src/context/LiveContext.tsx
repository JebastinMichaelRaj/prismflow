import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getAccessToken } from '../services/api';
import { notificationApi, metaApi } from '../services/endpoints';
import { connectSocket, disconnectSocket } from '../services/socket';
import type { AppNotification, Meta } from '../types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface Ctx {
  notifications: AppNotification[];
  unread: number;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  reload: () => Promise<void>;
  /** increments whenever the server pushes a ticket change; pages watch it to refetch */
  liveTick: number;
  meta: Meta | null;
  reloadMeta: () => Promise<void>;
}
const LiveCtx = createContext<Ctx | null>(null);

/** Owns the Socket.IO connection, the notification list and the shared reference data (categories, priorities). */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [liveTick, setLiveTick] = useState(0);
  const [meta, setMeta] = useState<Meta | null>(null);
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const reload = useCallback(async () => {
    try {
      const page = await notificationApi.list({ limit: 15 });
      setNotifications(page.items);
      setUnread(page.meta.unread ?? 0);
    } catch { /* non-fatal */ }
  }, []);
  const reloadMeta = useCallback(async () => { try { setMeta(await metaApi.get()); } catch { /* non-fatal */ } }, []);

  useEffect(() => {
    if (!user) { setNotifications([]); setUnread(0); setMeta(null); disconnectSocket(); return; }
    reload();
    reloadMeta();
    const token = getAccessToken();
    if (!token) return;
    const s = connectSocket(token);
    s.on('notification', (n: AppNotification) => {
      setNotifications((list) => [n, ...list.filter((x) => x.id !== n.id)].slice(0, 15));
      setUnread((u) => u + 1);
      toastRef.current.info(n.title, n.message);
    });
    s.on('ticket:updated', () => setLiveTick((t) => t + 1));
    return () => { s.off('notification'); s.off('ticket:updated'); disconnectSocket(); };
  }, [user?.id, reload, reloadMeta]);

  const markRead = useCallback(async (id: string) => {
    setNotifications((l) => l.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try { await notificationApi.read(id); } catch { reload(); }
  }, [reload]);
  const markAllRead = useCallback(async () => {
    setNotifications((l) => l.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try { await notificationApi.readAll(); } catch { reload(); }
  }, [reload]);

  const value = useMemo(() => ({ notifications, unread, markRead, markAllRead, reload, liveTick, meta, reloadMeta }), [notifications, unread, markRead, markAllRead, reload, liveTick, meta, reloadMeta]);
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

export function useLive() {
  const c = useContext(LiveCtx);
  if (!c) throw new Error('useLive must be used inside LiveProvider');
  return c;
}
