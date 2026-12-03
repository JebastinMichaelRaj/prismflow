import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import type { ApiErrorShape, Page, PageMeta } from '../types';

export const API_BASE = import.meta.env?.VITE_API_URL ?? '/api';

let accessToken: string | null = null;
let onAuthLost: (() => void) | null = null;
let refreshing: Promise<string | null> | null = null;

export const setAccessToken = (t: string | null) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setAuthLostHandler = (fn: (() => void) | null) => { onAuthLost = fn; };

export const http = axios.create({ baseURL: API_BASE, withCredentials: true, timeout: 30_000 });

http.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

/** Exchanges the httpOnly refresh cookie for a new access token (single flight). */
export function refreshSession(): Promise<string | null> {
  if (!refreshing) {
    refreshing = axios
      .post(`${API_BASE}/auth/refresh`, {}, { withCredentials: true })
      .then((r) => {
        accessToken = r.data.data.accessToken;
        return accessToken;
      })
      .catch(() => null)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

http.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const cfg = error.config as (AxiosRequestConfig & { _retried?: boolean }) | undefined;
    const isAuthCall = cfg?.url?.startsWith('/auth/');
    if (error.response?.status === 401 && cfg && !cfg._retried && !isAuthCall) {
      cfg._retried = true;
      const t = await refreshSession();
      if (t) return http(cfg);
      accessToken = null;
      onAuthLost?.();
    }
    return Promise.reject(error);
  },
);

export function toApiError(e: unknown): ApiErrorShape {
  const err = e as AxiosError<{ error?: { code: string; message: string; details?: Record<string, string> } }>;
  if (err?.response) {
    const body = err.response.data?.error;
    return { status: err.response.status, code: body?.code ?? 'ERROR', message: body?.message ?? 'Something went wrong', details: body?.details as Record<string, string> | undefined };
  }
  if (err?.code === 'ECONNABORTED') return { status: 0, code: 'TIMEOUT', message: 'The server took too long to respond.' };
  return { status: 0, code: 'NETWORK', message: 'Cannot reach the server. Check your connection and try again.' };
}

export const unwrap = <T,>(r: { data: { data: T } }) => r.data.data;
export const unwrapPage = <T,>(r: { data: { data: T[]; meta: PageMeta } }): Page<T> => ({ items: r.data.data, meta: r.data.meta });
