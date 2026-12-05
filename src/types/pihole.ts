export type PiHoleApiVersion = 'v6' | 'v5';
export type ConnectionMode = 'sandbox' | 'remote';

export interface ConnectionProfile {
  mode: ConnectionMode;
  label: string;
  baseUrl: string;
  apiVersion: PiHoleApiVersion;
  tokenOrPassword: string;
  pollIntervalMs: number;
}

/** A connection profile persisted in the app's list of saved servers. */
export interface SavedProfile extends ConnectionProfile {
  id: string;
}

export interface BlockingState {
  enabled: boolean;
  timerSeconds: number | null;
  statusText: 'enabled' | 'disabled';
}

export interface SummaryStats {
  totalQueries: number;
  blockedQueries: number;
  percentBlocked: number;
  domainsOnBlocklist: number;
  activeClients: number;
  queriesCached: number;
  queriesForwarded: number;
  avgLatencyMs: number;
  blocking: BlockingState;
  updatedAt: number;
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
  hitCount: number;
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

export interface TelemetrySnapshot {
  summary: SummaryStats;
  history: HistoryBucket[];
  topBlocked: TopDomainItem[];
  topPermitted: TopDomainItem[];
  topClients: TopClientItem[];
  recentQueries: QueryLogEntry[];
  rules: DomainRule[];
}
