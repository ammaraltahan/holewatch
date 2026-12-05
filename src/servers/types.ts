import type { BaseQueryApi, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import type {
  BlockingState,
  ConnectionProfile,
  DomainRule,
  HistoryBucket,
  QueryLogEntry,
  RuleKind,
  RuleType,
  ServerType,
  SummaryStats,
  TopClientItem,
  TopDomainItem,
} from '../types/models';

/**
 * Service adapters: one per DNS service (Pi-hole, AdGuard Home), all running
 * inside the app. Each adapter says how to talk to its service's HTTP API and
 * which features that service has. RTK Query endpoints name an *operation*
 * (e.g. `getSummary`); the base query runs the active server's handler for it.
 */

export interface AddDomainRuleArgs {
  domain: string;
  type: RuleType;
  kind: RuleKind;
  comment?: string;
}

/** Every operation the app can request, with its arguments and result. */
export interface ServerOperations {
  getSummary: { args: void; result: SummaryStats };
  getHistory: { args: void; result: HistoryBucket[] };
  getTopDomains: { args: { blocked: boolean; count: number }; result: TopDomainItem[] };
  getTopClients: { args: { count: number }; result: TopClientItem[] };
  getQueries: { args: { length: number }; result: QueryLogEntry[] };
  getBlocking: { args: void; result: BlockingState };
  setBlocking: { args: { enabled: boolean; timerSeconds: number | null }; result: BlockingState };
  getDomainRules: { args: void; result: DomainRule[] };
  addDomainRule: { args: AddDomainRuleArgs; result: null };
  deleteDomainRule: { args: DomainRule; result: null };
}

export type OperationName = keyof ServerOperations;
export type OperationArgs<K extends OperationName> = ServerOperations[K]['args'];
export type OperationResult<K extends OperationName> = ServerOperations[K]['result'];

/**
 * Sends one authenticated request to the server. `url` is relative to the
 * service's API root. Resolves with the parsed body; rejects with
 * {@link ServerRequestError}.
 */
export type ServerFetch = <T = unknown>(request: string | FetchArgs) => Promise<T>;

export type OperationHandler<K extends OperationName> = (
  args: OperationArgs<K>,
  fetch: ServerFetch
) => Promise<OperationResult<K>>;

/** A failed request, carrying the RTK Query error to report. */
export class ServerRequestError extends Error {
  readonly error: FetchBaseQueryError;

  constructor(error: FetchBaseQueryError) {
    super(typeof error.status === 'number' ? `HTTP ${error.status}` : String(error.status));
    this.error = error;
  }
}

/** The server a request goes to: a saved profile (has `id`) or an unsaved one being tested. */
export type ServerTarget = ConnectionProfile & { id?: string };

export interface AuthContext {
  api: BaseQueryApi;
  extraOptions: object;
  /** False when testing an unsaved server: nothing may be cached for it. */
  persist: boolean;
  /** Unauthenticated request helper (absolute URL). */
  rawFetch: (request: FetchArgs) => Promise<{ data?: unknown; error?: FetchBaseQueryError }>;
}

/** How a service authenticates its API requests. */
export interface ServerAuth {
  /** Headers that authenticate a request, logging in first if needed. */
  getHeaders(server: ServerTarget, ctx: AuthContext): Promise<Record<string, string>>;
  /**
   * Called when a request is rejected as unauthorized. Forget cached
   * credentials and return true if retrying once may succeed.
   */
  onUnauthorized?(server: ServerTarget, ctx: AuthContext): boolean;
  /** Called after requests to an unsaved server, e.g. to log out. */
  release?(server: ServerTarget, ctx: AuthContext): Promise<void>;
}

/** Feature differences that change what the UI offers. */
export interface ServerFeatures {
  /** Rule kinds the service can create and list, in display order. */
  ruleKinds: RuleKind[];
}

export interface ServerAdapter {
  type: ServerType;
  displayName: string;
  /** Path prefix of the HTTP API, e.g. `/api`. */
  apiRoot: string;
  /** Whether the login form needs a username. */
  requiresUsername: boolean;
  auth: ServerAuth;
  features: ServerFeatures;
  /** Supported operations. A missing operation means the feature isn't available. */
  operations: { [K in OperationName]?: OperationHandler<K> };
}
