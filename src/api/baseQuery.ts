import { fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { getServerAdapter } from '../servers/registry';
import {
  ServerRequestError,
  type AuthContext,
  type OperationArgs,
  type OperationHandler,
  type OperationName,
  type ServerAdapter,
  type ServerFetch,
  type ServerTarget,
} from '../servers/types';
import type { RootState } from '../store';
import { selectActiveProfile } from '../store/piholeSlice';
import type { ConnectionProfile } from '../types/models';

/** What every endpoint asks the base query for: an operation of the active server. */
export interface OperationRequest {
  operation: OperationName;
  args: unknown;
  /**
   * Run against this unsaved server instead of the active profile (used by
   * "Test connection"). Nothing is cached for it.
   */
  target?: ConnectionProfile;
}

/** Builds an endpoint's request: `query: () => operation('getSummary')`. */
export function operation<K extends OperationName>(
  name: K,
  ...[args, target]: OperationArgs<K> extends void
    ? [args?: undefined, target?: ConnectionProfile]
    : [args: OperationArgs<K>, target?: ConnectionProfile]
): OperationRequest {
  return { operation: name, args, target };
}

const REQUEST_TIMEOUT_MS = 6500;

const rawBaseQuery = fetchBaseQuery({ timeout: REQUEST_TIMEOUT_MS });

/**
 * An HTTP error whose body isn't JSON (AdGuard Home answers errors in plain
 * text) comes back as PARSING_ERROR; report it by its HTTP status instead.
 */
function normalizeError(error: FetchBaseQueryError | undefined): FetchBaseQueryError | undefined {
  if (error?.status === 'PARSING_ERROR' && error.originalStatus >= 400) {
    return { status: error.originalStatus, data: error.data };
  }
  return error;
}

function isUnauthorized(error: FetchBaseQueryError | undefined): boolean {
  return error?.status === 401 || error?.status === 403;
}

function customError(message: string): FetchBaseQueryError {
  return { status: 'CUSTOM_ERROR', error: message };
}

/** An authenticated fetch against one server's API, as adapters use it. */
function createServerFetch(adapter: ServerAdapter, server: ServerTarget, ctx: AuthContext): ServerFetch {
  const root = `${server.baseUrl}${adapter.apiRoot}`;

  const send = async (request: FetchArgs) => {
    const authHeaders = await adapter.auth.getHeaders(server, ctx);
    const path = request.url.startsWith('/') ? request.url : `/${request.url}`;
    const result = await ctx.rawFetch({
      ...request,
      url: `${root}${path}`,
      headers: { ...(request.headers as Record<string, string> | undefined), ...authHeaders },
    });
    return { ...result, error: normalizeError(result.error) };
  };

  return async <T,>(input: string | FetchArgs): Promise<T> => {
    const request = typeof input === 'string' ? { url: input } : input;
    let result = await send(request);
    // A cached login may have expired or been revoked: let the adapter renew it once.
    if (isUnauthorized(result.error) && adapter.auth.onUnauthorized?.(server, ctx)) {
      result = await send(request);
    }
    if (result.error) throw new ServerRequestError(result.error);
    return result.data as T;
  };
}

/**
 * Base query for every supported DNS service.
 *
 * Endpoints name an operation (see `src/servers/types.ts`). This resolves the
 * active server profile (or `target`), picks the adapter for its service and
 * runs that adapter's handler, which maps the service's API to app models.
 * Authentication is up to the adapter. An operation the adapter doesn't have
 * fails with "Not supported".
 */
export const serverBaseQuery: BaseQueryFn<OperationRequest, unknown, FetchBaseQueryError> = async (
  { operation: name, args, target },
  api,
  extraOptions
) => {
  const server: ServerTarget | null = target ?? selectActiveProfile(api.getState() as RootState);
  if (!server) return { error: customError('No server configured.') };

  const adapter = getServerAdapter(server.serverType);
  const handler = adapter.operations[name] as OperationHandler<OperationName> | undefined;
  if (!handler) return { error: customError(`Not supported by ${adapter.displayName}.`) };

  const ctx: AuthContext = {
    api,
    extraOptions,
    persist: !target,
    rawFetch: async (request) => rawBaseQuery(request, api, extraOptions),
  };

  try {
    const data = await handler(args as never, createServerFetch(adapter, server, ctx));
    return { data: data ?? null };
  } catch (error) {
    if (error instanceof ServerRequestError) return { error: error.error };
    return { error: customError(error instanceof Error ? error.message : String(error)) };
  } finally {
    if (target) await adapter.auth.release?.(server, ctx).catch(() => undefined);
  }
};
