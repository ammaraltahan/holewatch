import type {
  BlockingState,
  ConnectionProfile,
  DomainRule,
  HistoryBucket,
  QueryLogEntry,
  RuleKind,
  RuleType,
  SummaryStats,
  TopClientItem,
  TopDomainItem,
} from '../types/models';

/**
 * What every supported server must provide. Each server (src/servers/pihole,
 * src/servers/adguard) has its own RTK Query slice with these operations, and
 * `src/servers/index.ts` picks the active server's.
 */

export interface AddDomainRuleArgs {
  domain: string;
  type: RuleType;
  kind: RuleKind;
  comment?: string;
}

export interface QueryOptions {
  skip?: boolean;
  pollingInterval?: number;
  skipPollingIfUnfocused?: boolean;
}

/** The part of an RTK Query result the screens use. */
export interface QueryResult<T> {
  data?: T;
  error?: unknown;
  isLoading: boolean;
  isFetching: boolean;
  refetch: () => unknown;
}

export type QueryHook<Arg, T> = (arg: Arg, options?: QueryOptions) => QueryResult<T>;

export type MutationHook<Arg, T> = () => readonly [
  (arg: Arg) => { unwrap: () => Promise<T> },
  { isLoading: boolean },
];

/** The hooks a server's slice must offer, under the same names for every server. */
export interface ServerHooks {
  useGetSummaryQuery: QueryHook<void, SummaryStats>;
  useGetHistoryQuery: QueryHook<void, HistoryBucket[]>;
  useGetTopDomainsQuery: QueryHook<{ blocked: boolean; count: number }, TopDomainItem[]>;
  useGetTopClientsQuery: QueryHook<{ count: number }, TopClientItem[]>;
  useGetQueriesQuery: QueryHook<{ length: number }, QueryLogEntry[]>;
  useGetBlockingQuery: QueryHook<void, BlockingState>;
  useSetBlockingMutation: MutationHook<{ enabled: boolean; timerSeconds: number | null }, BlockingState>;
  useGetDomainsQuery: QueryHook<void, DomainRule[]>;
  useAddDomainMutation: MutationHook<AddDomainRuleArgs, unknown>;
  useDeleteDomainMutation: MutationHook<DomainRule, unknown>;
  useTestConnectionMutation: MutationHook<ConnectionProfile, SummaryStats>;
}

/** Names of the shared endpoints every server's slice has. */
export type SharedEndpointName =
  | 'getSummary'
  | 'getHistory'
  | 'getTopDomains'
  | 'getTopClients'
  | 'getQueries'
  | 'getBlocking'
  | 'setBlocking'
  | 'getDomains'
  | 'addDomain'
  | 'deleteDomain'
  | 'testConnection';

/** How many recent queries the app loads (shared so screens reuse one cache entry). */
export const RECENT_QUERIES_LENGTH = 100;
