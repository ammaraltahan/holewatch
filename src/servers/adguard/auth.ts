import type { ServerAuth, ServerTarget } from '../types';

/** `user:password` as a Basic auth value, UTF-8 safe (btoa alone only takes Latin-1). */
function basicCredentials(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

function hasCredentials(server: ServerTarget): boolean {
  return Boolean(server.username || server.tokenOrPassword);
}

/**
 * AdGuard Home accepts HTTP Basic auth on every `/control` request, so there
 * is no session to keep: each request carries the username and password.
 */
export const adguardAuth: ServerAuth = {
  async getHeaders(server): Promise<Record<string, string>> {
    if (!hasCredentials(server)) return {};
    return { Authorization: `Basic ${basicCredentials(server.username, server.tokenOrPassword)}` };
  },
  // Nothing cached to renew: a rejection means the credentials are wrong.
};
