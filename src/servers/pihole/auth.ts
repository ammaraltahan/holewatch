import type { RootState } from '../../store';
import { selectSession, sessionCleared, sessionStarted, type ServerSession } from '../../store/sessionSlice';
import { ServerRequestError, type AuthContext, type ServerAuth, type ServerTarget } from '../types';
import type { AuthResponseDto } from './dtos';

/** Renew a session this long before Pi-hole would expire it. */
const SESSION_RENEW_MARGIN_MS = 15_000;

/** In-flight logins, so parallel requests share one `POST /api/auth`. */
const pendingLogins = new Map<string, Promise<ServerSession>>();

/** Sessions opened for unsaved servers (Test connection), keyed by base URL. */
const temporarySessions = new Map<string, string>();

async function login(server: ServerTarget, ctx: AuthContext): Promise<ServerSession> {
  const result = await ctx.rawFetch({
    url: `${server.baseUrl}/api/auth`,
    method: 'POST',
    body: { password: server.tokenOrPassword },
  });
  if (result.error) throw new ServerRequestError(result.error);

  const { session } = result.data as AuthResponseDto;
  if (!session.valid) {
    throw new ServerRequestError({ status: 401, data: { error: { key: 'unauthorized', message: 'Wrong password.' } } });
  }
  return { token: session.sid, expiresAt: Date.now() + session.validity * 1000 };
}

function sidHeader(sid: string | null): Record<string, string> {
  return sid ? { 'X-FTL-SID': sid } : {};
}

/**
 * Pi-hole v6 session auth: `POST /api/auth` with the password returns a
 * session id, sent as `X-FTL-SID`. Sessions of saved servers are kept in the
 * `session` slice and renewed when they expire or are rejected.
 */
export const piholeAuth: ServerAuth = {
  async getHeaders(server, ctx) {
    if (!server.tokenOrPassword) return {}; // password-less server

    if (!ctx.persist || !server.id) {
      const open = temporarySessions.get(server.baseUrl);
      if (open) return sidHeader(open);
      const session = await login(server, ctx);
      if (session.token) temporarySessions.set(server.baseUrl, session.token);
      return sidHeader(session.token);
    }

    const profileId = server.id;
    const cached = selectSession(ctx.api.getState() as RootState, profileId);
    if (cached && cached.expiresAt - SESSION_RENEW_MARGIN_MS > Date.now()) {
      return sidHeader(cached.token);
    }

    let pending = pendingLogins.get(profileId);
    if (!pending) {
      pending = login(server, ctx).finally(() => pendingLogins.delete(profileId));
      pendingLogins.set(profileId, pending);
    }
    const session = await pending;
    ctx.api.dispatch(sessionStarted({ profileId, session }));
    return sidHeader(session.token);
  },

  onUnauthorized(server, ctx) {
    if (!server.tokenOrPassword || !server.id || !ctx.persist) return false;
    ctx.api.dispatch(sessionCleared(server.id));
    return true;
  },

  async release(server, ctx) {
    const sid = temporarySessions.get(server.baseUrl);
    if (!sid) return;
    temporarySessions.delete(server.baseUrl);
    // Pi-hole limits concurrent sessions; close the one we opened.
    await ctx.rawFetch({ url: `${server.baseUrl}/api/auth`, method: 'DELETE', headers: sidHeader(sid) });
  },
};
