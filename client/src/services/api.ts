import axios, { AxiosError, AxiosProgressEvent, AxiosResponse } from 'axios';
import type { PageMeta, Paged } from '../types/api';

/**
 * Where the API lives:
 *  - an absolute URL (https://api.example.edu.ph): the API is on its own domain
 *  - "/" : same-origin "proxy mode": the host (e.g. a Vercel rewrite) forwards /api/* to the backend,
 *          which keeps the session cookie first-party and works in Safari
 * The localhost default exists for development only; production builds must set VITE_API_URL (see vite.config.ts).
 */
export function resolveApiBase(value: string | undefined, isDev: boolean): string {
  const v = (value ?? '').trim();
  if (v === '/') return '';
  if (v) return v.replace(/\/$/, '');
  return isDev ? 'http://localhost:4000' : '';
}
const root = resolveApiBase(import.meta.env.VITE_API_URL as string | undefined, import.meta.env.DEV);
export const API_BASE_URL = `${root}/api/v1`;

/** Cookie-based session; the custom header satisfies the server's CSRF guard on state-changing requests. */
export const http = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 60_000,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

export class ApiClientError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
  }
  /** Zod "flatten()" field errors from the server, if any. */
  get fieldErrors(): Record<string, string> {
    const fe = (this.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors;
    return fe ? Object.fromEntries(Object.entries(fe).map(([k, v]) => [k, v?.[0] ?? ''])) : {};
  }
}

export function toApiError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) return err;
  const ax = err as AxiosError<{ error?: { code?: string; message?: string; details?: unknown } }>;
  if (ax?.isAxiosError) {
    if (!ax.response) {
      const timeout = ax.code === 'ECONNABORTED';
      return new ApiClientError(0, timeout ? 'TIMEOUT' : 'NETWORK', timeout ? 'The request took too long. Please try again.' : 'Cannot reach the server. Check your connection and try again.');
    }
    const e = ax.response.data?.error;
    return new ApiClientError(ax.response.status, e?.code ?? 'ERROR', e?.message ?? `Request failed (${ax.response.status})`, e?.details);
  }
  return new ApiClientError(0, 'UNKNOWN', (err as Error)?.message ?? 'Something went wrong');
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };

http.interceptors.response.use(
  (r) => r,
  (err: AxiosError) => {
    const apiErr = toApiError(err);
    const url = err.config?.url ?? '';
    // A 401 on an ordinary request means the session expired; auth bootstrap calls handle their own 401s
    if (apiErr.status === 401 && !url.startsWith('/auth/')) onUnauthorized?.();
    return Promise.reject(apiErr);
  },
);

export const data = async <T>(p: Promise<AxiosResponse<{ data: T }>>): Promise<T> => (await p).data.data;
export const paged = async <T>(p: Promise<AxiosResponse<{ data: T[]; meta: PageMeta }>>): Promise<Paged<T>> => {
  const r = (await p).data;
  return { items: r.data, meta: r.meta };
};

export type ProgressFn = (percent: number) => void;
export const progressConfig = (cb?: ProgressFn) =>
  cb ? { onUploadProgress: (e: AxiosProgressEvent) => cb(e.total ? Math.round((e.loaded / e.total) * 100) : 0) } : {};

/** Removes empty values so they do not appear as query params. */
export const clean = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
