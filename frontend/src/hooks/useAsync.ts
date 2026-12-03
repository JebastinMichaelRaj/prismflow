import { DependencyList, useCallback, useEffect, useRef, useState } from 'react';
import { toApiError } from '../services/api';
import type { ApiErrorShape } from '../types';
import { useLive } from '../context/LiveContext';

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: ApiErrorShape | null;
  reload: () => Promise<void>;
  setData: (d: T | null) => void;
}

/** Runs `fn` on mount / when `deps` change. Ignores stale responses. With `live`, also refetches when the server pushes a ticket change. */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList, opts: { live?: boolean } = {}): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiErrorShape | null>(null);
  const run = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const { liveTick } = useLive();

  const load = useCallback(async (silent = false) => {
    const id = ++run.current;
    if (!silent) setLoading(true);
    try {
      const d = await fnRef.current();
      if (id === run.current) { setData(d); setError(null); }
    } catch (e) {
      if (id === run.current) setError(toApiError(e));
    } finally {
      if (id === run.current) setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (opts.live && liveTick > 0) load(true); }, [liveTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = useCallback(() => load(true), [load]);
  return { data, loading, error, reload, setData };
}
