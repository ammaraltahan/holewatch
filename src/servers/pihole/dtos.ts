/**
 * Raw response shapes of the Pi-hole v6 REST API (`/api/...`), limited to the
 * fields this app reads. See https://docs.pi-hole.net/api/ for the full spec.
 * Only the Pi-hole adapter (src/servers/pihole) uses these types.
 */

export interface AuthResponseDto {
  session: {
    valid: boolean;
    /** Null when the server has no password configured. */
    sid: string | null;
    /** Session lifetime in seconds. */
    validity: number;
    message?: string | null;
  };
}

export interface ApiErrorDto {
  error: {
    key: string;
    message: string;
    hint?: string | null;
  };
}

export interface SummaryDto {
  queries: {
    total: number;
    blocked: number;
    percent_blocked: number;
    forwarded: number;
    cached: number;
  };
  clients: {
    active: number;
    total: number;
  };
  gravity: {
    domains_being_blocked: number;
  };
}

export interface HistoryDto {
  history: Array<{
    timestamp: number;
    total: number;
    cached: number;
    blocked: number;
    forwarded: number;
  }>;
}

export interface TopDomainsDto {
  domains: Array<{ domain: string; count: number }>;
}

export interface TopClientsDto {
  clients: Array<{ ip: string; name: string | null; count: number }>;
}

export interface QueryDto {
  id: number;
  /** Unix time in seconds (fractional). */
  time: number;
  type: string | null;
  domain: string;
  status: string | null;
  client: { ip: string; name: string | null };
  /** Reply time in seconds, or null while pending. */
  reply: { type: string | null; time: number | null };
  upstream: string | null;
}

export interface QueriesDto {
  queries: QueryDto[];
  /** Send back with `start` so newer queries don't shift the pages. */
  cursor: number;
  /** How many queries match the filters, across all pages. */
  recordsFiltered: number;
}

/** `GET /api/config/misc/privacylevel`. Only level 0 shows both domains and clients. */
export interface PrivacyLevelDto {
  config: { misc: { privacylevel: number } };
}

export type BlockingStatusDto = 'enabled' | 'disabled' | 'failed' | 'unknown';

export interface BlockingDto {
  blocking: BlockingStatusDto;
  timer: number | null;
}

export interface DomainDto {
  id: number;
  domain: string;
  type: 'allow' | 'deny';
  kind: 'exact' | 'regex';
  comment: string | null;
  /** Ids of the groups the rule applies to; 0 is the default group. */
  groups: number[];
  enabled: boolean;
  /** Unix time in seconds. */
  date_added: number;
}

export interface DomainsDto {
  domains: DomainDto[];
}
