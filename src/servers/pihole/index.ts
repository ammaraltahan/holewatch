import type {
  BlockingState,
  DomainRule,
  HistoryBucket,
  QueryLogEntry,
  QueryOutcome,
  SummaryStats,
} from '../../types/models';
import { ServerRequestError, type ServerAdapter } from '../types';
import { piholeAuth } from './auth';
import type {
  BlockingDto,
  DomainDto,
  DomainsDto,
  HistoryDto,
  QueriesDto,
  QueryDto,
  SummaryDto,
  TopClientsDto,
  TopDomainsDto,
} from './dtos';

const HISTORY_BUCKETS = 24;

/** Pi-hole v6 query statuses that mean the query was blocked. */
const BLOCKED_STATUSES = new Set([
  'GRAVITY',
  'GRAVITY_CNAME',
  'REGEX',
  'REGEX_CNAME',
  'DENYLIST',
  'DENYLIST_CNAME',
  'EXTERNAL_BLOCKED_IP',
  'EXTERNAL_BLOCKED_NULL',
  'EXTERNAL_BLOCKED_NXRA',
  'EXTERNAL_BLOCKED_EDE15',
  'SPECIAL_DOMAIN',
]);

const CACHED_STATUSES = new Set(['CACHE', 'CACHE_STALE']);

function toSummaryStats(dto: SummaryDto): SummaryStats {
  return {
    totalQueries: dto.queries.total,
    blockedQueries: dto.queries.blocked,
    percentBlocked: Number(dto.queries.percent_blocked.toFixed(1)),
    domainsOnBlocklist: dto.gravity.domains_being_blocked,
    activeClients: dto.clients.active,
    queriesCached: dto.queries.cached,
    queriesForwarded: dto.queries.forwarded,
  };
}

function hourLabel(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function toHistoryBucket(item: HistoryDto['history'][number]): HistoryBucket {
  const timestamp = item.timestamp * 1000;
  return {
    timestamp,
    label: hourLabel(timestamp),
    total: item.total,
    blocked: item.blocked,
    cached: item.cached,
    permitted: Math.max(0, item.total - item.blocked),
  };
}

function toOutcome(status: string | null): { outcome: QueryOutcome; detail: string } {
  const s = (status ?? 'UNKNOWN').toUpperCase();
  if (BLOCKED_STATUSES.has(s)) return { outcome: 'blocked', detail: `Blocked (${s})` };
  if (CACHED_STATUSES.has(s)) return { outcome: 'cached', detail: 'Answered from DNS cache' };
  return { outcome: 'permitted', detail: 'Forwarded upstream' };
}

function toQueryLogEntry(dto: QueryDto): QueryLogEntry {
  const { outcome, detail } = toOutcome(dto.status);
  return {
    id: String(dto.id),
    timestamp: dto.time * 1000,
    domain: dto.domain,
    queryType: (dto.type ?? 'A').toUpperCase(),
    clientIp: dto.client.ip,
    clientName: dto.client.name || dto.client.ip,
    status: outcome,
    statusDetail: detail,
    replyTimeMs: Number(((dto.reply.time ?? 0) * 1000).toFixed(1)),
    upstream: dto.upstream ?? (outcome === 'blocked' ? 'blocked' : 'cache'),
  };
}

function toBlockingState(dto: BlockingDto): BlockingState {
  return { enabled: dto.blocking === 'enabled', timerSeconds: dto.timer };
}

function toDomainRule(dto: DomainDto): DomainRule {
  return {
    id: String(dto.id),
    domain: dto.domain,
    type: dto.type,
    kind: dto.kind,
    enabled: dto.enabled,
    comment: dto.comment ?? '',
    createdAt: dto.date_added * 1000,
  };
}

/** Pi-hole v6, via its REST API at `/api`. */
export const piholeAdapter: ServerAdapter = {
  type: 'pihole',
  displayName: 'Pi-hole',
  apiRoot: '/api',
  requiresUsername: false,
  auth: piholeAuth,
  features: {
    ruleKinds: ['exact', 'regex'],
  },
  operations: {
    async getSummary(_args, fetch) {
      return toSummaryStats(await fetch<SummaryDto>('/stats/summary'));
    },

    async getHistory(_args, fetch) {
      const dto = await fetch<HistoryDto>('/history');
      return dto.history.slice(-HISTORY_BUCKETS).map(toHistoryBucket);
    },

    async getTopDomains({ blocked, count }, fetch) {
      const dto = await fetch<TopDomainsDto>({ url: '/stats/top_domains', params: { blocked, count } });
      return dto.domains.map(({ domain, count: hits }) => ({ domain, count: hits }));
    },

    async getTopClients({ count }, fetch) {
      const dto = await fetch<TopClientsDto>({ url: '/stats/top_clients', params: { count } });
      return dto.clients.map(({ ip, name, count: hits }) => ({ ip, name: name || ip, count: hits }));
    },

    async getQueries({ length }, fetch) {
      const dto = await fetch<QueriesDto>({ url: '/queries', params: { length } });
      return dto.queries.map(toQueryLogEntry);
    },

    async getBlocking(_args, fetch) {
      return toBlockingState(await fetch<BlockingDto>('/dns/blocking'));
    },

    async setBlocking({ enabled, timerSeconds }, fetch) {
      const dto = await fetch<BlockingDto>({
        url: '/dns/blocking',
        method: 'POST',
        body: { blocking: enabled, timer: timerSeconds },
      });
      return toBlockingState(dto);
    },

    async getDomainRules(_args, fetch) {
      const dto = await fetch<DomainsDto>('/domains');
      return dto.domains.map(toDomainRule);
    },

    async addDomainRule({ domain, type, kind, comment = '' }, fetch) {
      if (kind === 'subdomains') {
        throw new ServerRequestError({ status: 'CUSTOM_ERROR', error: 'Pi-hole has no subdomain rules; use a regex.' });
      }
      await fetch({ url: `/domains/${type}/${kind}`, method: 'POST', body: { domain, comment, enabled: true } });
      return null;
    },

    async deleteDomainRule({ domain, type, kind }, fetch) {
      await fetch({ url: `/domains/${type}/${kind}/${encodeURIComponent(domain)}`, method: 'DELETE' });
      return null;
    },
  },
};
