/**
 * App-level domain models. These are what screens and components consume;
 * raw Pi-hole API response shapes live in `src/api/piholeDtos.ts` and are
 * mapped to these models by each endpoint's `transformResponse`.
 */

export interface ConnectionProfile {
  label: string;
  /** Normalized server origin, e.g. `http://192.168.1.10` (no trailing slash, no `/api`). */
  baseUrl: string;
  /** Pi-hole web / app password. Empty when the server has no password. */
  tokenOrPassword: string;
  pollIntervalMs: number;
}

/** A connection profile persisted in the app's list of saved servers. */
export interface SavedProfile extends ConnectionProfile {
  id: string;
}

export interface BlockingState {
  enabled: boolean;
  /** Seconds until blocking flips back, or null when no timer is running. */
  timerSeconds: number | null;
}

export interface SummaryStats {
  totalQueries: number;
  blockedQueries: number;
  percentBlocked: number;
  domainsOnBlocklist: number;
  activeClients: number;
  queriesCached: number;
  queriesForwarded: number;
}

export interface HistoryBucket {
  timestamp: number;
  label: string;
  total: number;
  permitted: number;
  blocked: number;
  cached: number;
}

export type QueryOutcome = 'blocked' | 'permitted' | 'cached';

export interface QueryLogEntry {
  id: string;
  timestamp: number;
  domain: string;
  queryType: string;
  clientIp: string;
  clientName: string;
  status: QueryOutcome;
  statusDetail: string;
  replyTimeMs: number;
  upstream: string;
}

export type RuleType = 'deny' | 'allow';
export type RuleKind = 'exact' | 'regex';

export interface DomainRule {
  id: string;
  domain: string;
  type: RuleType;
  kind: RuleKind;
  enabled: boolean;
  comment: string;
  createdAt: number;
}

export interface TopDomainItem {
  domain: string;
  count: number;
}

export interface TopClientItem {
  ip: string;
  name: string;
  count: number;
}
