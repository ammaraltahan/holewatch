import {
  fetchBaseQuery,
  type BaseQueryApi,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import type { RootState } from '../store';
import { selectActiveProfile } from '../store/piholeSlice';
import type { ConnectionProfile } from '../types/models';

/**
 * Request args of a server's base query. `url` is relative to the server's API
 * root (e.g. `/stats/summary`).
 */
export interface ServerRequest extends FetchArgs {
  /**
   * Send this request to an unsaved server instead of the active profile
   * (used by "Test connection"). Nothing is cached for it.
   */
  target?: ConnectionProfile;
}

export type ServerArgs = string | ServerRequest;

/** The server a request goes to: a saved profile (has `id`) or an unsaved one being tested. */
export type ServerTarget = ConnectionProfile & { id?: string };

export const REQUEST_TIMEOUT_MS = 6500;

/** Plain `fetch` with a timeout. The server base queries add their URL root and auth. */
export const rawBaseQuery = fetchBaseQuery({ timeout: REQUEST_TIMEOUT_MS });

export const noServerError: FetchBaseQueryError = {
  status: 'CUSTOM_ERROR',
  error: 'No server configured.',
};

export function splitArgs(args: ServerArgs): ServerRequest {
  return typeof args === 'string' ? { url: args } : args;
}

/** The target server: `target` if given, else the active profile. */
export function resolveServer(api: BaseQueryApi, target?: ConnectionProfile): ServerTarget | null {
  return target ?? selectActiveProfile(api.getState() as RootState);
}

export function toApiUrl(server: ConnectionProfile, apiRoot: string, url: string): string {
  return `${server.baseUrl}${apiRoot}${url.startsWith('/') ? url : `/${url}`}`;
}

export function withHeaders(request: FetchArgs, url: string, headers: Record<string, string>): FetchArgs {
  const merged = new Headers(request.headers as HeadersInit | undefined);
  Object.entries(headers).forEach(([name, value]) => merged.set(name, value));
  return { ...request, url, headers: merged };
}

/**
 * An HTTP error whose body isn't JSON (AdGuard Home answers errors in plain
 * text) comes back as PARSING_ERROR; report it by its HTTP status instead.
 */
export function normalizeError(error: FetchBaseQueryError | undefined): FetchBaseQueryError | undefined {
  if (error?.status === 'PARSING_ERROR' && error.originalStatus >= 400) {
    return { status: error.originalStatus, data: error.data };
  }
  return error;
}
