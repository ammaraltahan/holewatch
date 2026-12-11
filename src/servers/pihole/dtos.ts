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
  /**
   * What blocked it, or null. A blocklist is `-(list id + 2)`, so list 1 is -3;
   * a deny rule is its own id. Only one is named, even if several match.
   */
  list_id: number | null;
  /** For a CNAME block, the domain that actually matched. */
  cname: string | null;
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

/**
 * `GET /api/search/{domain}`: every rule and blocklist matching a domain. For a
 * CNAME block, search for the query's `cname`.
 */
export interface SearchDto {
  search: {
    domains: DomainDto[];
    gravity: Array<{ domain: string; type: 'allow' | 'block'; id: number; address: string; comment: string | null }>;
  };
}

/** `GET /api/network/devices`: devices that have asked this Pi-hole something. */
export interface NetworkDevicesDto {
  devices: Array<{
    id: number;
    hwaddr: string;
    /** Unix seconds. */
    firstSeen: number;
    /** Unix seconds of the last DNS request. Use this to tell whether a device is silent. */
    lastQuery: number;
    numQueries: number;
    /** `lastSeen` keeps moving after a device stops asking, so it doesn't mean it's active. */
    ips: Array<{ ip: string; name: string | null; lastSeen: number }>;
  }>;
}
