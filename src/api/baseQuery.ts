import {
  fetchBaseQuery,
  type BaseQueryApi,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import type { RootState } from '../store';
import { selectActiveProfile } from '../store/piholeSlice';
import { selectSession, sessionCleared, sessionStarted, type PiholeSession } from '../store/sessionSlice';
import type { ConnectionProfile, SavedProfile } from '../types/pihole';
import type { AuthResponseDto } from './piholeDtos';

/**
 * Request args accepted by the Pi-hole base query. `url` is relative to the
 * server's `/api` root, e.g. `/stats/summary`.
 */
export interface PiholeRequest extends FetchArgs {
  /**
   * Send this request to an unsaved server instead of the active profile
   * (used by "Test connection"). Its session is not cached and is logged out
   * right after the request.
   */
  target?: ConnectionProfile;
}

export type PiholeArgs = string | PiholeRequest;

const REQUEST_TIMEOUT_MS = 6500;
/** Renew a session this long before the server would expire it. */
const SESSION_RENEW_MARGIN_MS = 15_000;

const rawBaseQuery = fetchBaseQuery({ timeout: REQUEST_TIMEOUT_MS });

/** In-flight logins, so parallel requests share one `POST /api/auth`. */
const pendingLogins = new Map<string, Promise<LoginResult>>();

type LoginResult = { session: PiholeSession } | { error: FetchBaseQueryError };

const noServerError: FetchBaseQueryError = {
  status: 'CUSTOM_ERROR',
  error: 'No Pi-hole server configured.',
};

function toApiUrl(server: ConnectionProfile, url: string): string {
  return `${server.baseUrl}/api${url.startsWith('/') ? url : `/${url}`}`;
}

function withSession(request: FetchArgs, server: ConnectionProfile, sid: string | null): FetchArgs {
  const headers = new Headers(request.headers as HeadersInit | undefined);
  if (sid) headers.set('X-FTL-SID', sid);
  return { ...request, url: toApiUrl(server, request.url), headers };
}

async function login(
  server: ConnectionProfile,
  api: BaseQueryApi,
  extraOptions: object
): Promise<LoginResult> {
  const result = await rawBaseQuery(
    { url: toApiUrl(server, '/auth'), method: 'POST', body: { password: server.tokenOrPassword } },
    api,
    extraOptions
  );
  if (result.error) return { error: result.error };

  const { session } = result.data as AuthResponseDto;
  if (!session.valid) {
    return { error: { status: 401, data: { error: { key: 'unauthorized', message: 'Wrong password.' } } } };
  }
  return { session: { sid: session.sid, expiresAt: Date.now() + session.validity * 1000 } };
}

/** Logs in once per key, even if many requests need a session at the same time. */
function loginOnce(key: string, run: () => Promise<LoginResult>): Promise<LoginResult> {
  const pending = pendingLogins.get(key);
  if (pending) return pending;
  const promise = run().finally(() => pendingLogins.delete(key));
  pendingLogins.set(key, promise);
  return promise;
}

/** Returns a usable session for a saved profile, logging in if needed. */
async function ensureSession(
  server: SavedProfile,
  api: BaseQueryApi,
  extraOptions: object
): Promise<LoginResult> {
  const cached = selectSession(api.getState() as RootState, server.id);
  if (cached && cached.expiresAt - SESSION_RENEW_MARGIN_MS > Date.now()) {
    return { session: cached };
  }
  if (!server.tokenOrPassword) {
    // Password-less server: no login needed.
    return { session: { sid: null, expiresAt: Number.POSITIVE_INFINITY } };
  }
  const result = await loginOnce(server.id, () => login(server, api, extraOptions));
  if ('session' in result) {
    api.dispatch(sessionStarted({ profileId: server.id, session: result.session }));
  }
  return result;
}

/** One request to an unsaved server: log in, call, log out. */
async function requestOnce(
  request: FetchArgs,
  server: ConnectionProfile,
  api: BaseQueryApi,
  extraOptions: object
) {
  let sid: string | null = null;
  if (server.tokenOrPassword) {
    const auth = await login(server, api, extraOptions);
    if ('error' in auth) return { error: auth.error };
    sid = auth.session.sid;
  }
  const result = await rawBaseQuery(withSession(request, server, sid), api, extraOptions);
  if (sid) {
    // Pi-hole limits concurrent sessions; release the one we opened.
    await rawBaseQuery({ ...withSession({ url: '/auth' }, server, sid), method: 'DELETE' }, api, extraOptions);
  }
  return result;
}

/**
 * Base query for the Pi-hole v6 REST API.
 *
 * - Resolves the server from the active profile in Redux (or `args.target`).
 * - Logs in with the profile's password and keeps the session in the
 *   `session` slice; parallel requests share a single login.
 * - On 401 (expired/revoked session) logs in again and retries once.
 */
export const piholeBaseQuery: BaseQueryFn<PiholeArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extraOptions
) => {
  const { target, ...request }: PiholeRequest = typeof args === 'string' ? { url: args } : args;

  if (target) {
    return requestOnce(request, target, api, extraOptions);
  }

  const server = selectActiveProfile(api.getState() as RootState);
  if (!server) return { error: noServerError };

  const auth = await ensureSession(server, api, extraOptions);
  if ('error' in auth) return { error: auth.error };

  let result = await rawBaseQuery(withSession(request, server, auth.session.sid), api, extraOptions);

  if (result.error?.status === 401 && server.tokenOrPassword) {
    api.dispatch(sessionCleared(server.id));
    const retryAuth = await ensureSession(server, api, extraOptions);
    if ('error' in retryAuth) return { error: retryAuth.error };
    result = await rawBaseQuery(withSession(request, server, retryAuth.session.sid), api, extraOptions);
  }

  return result;
};
