import type {
  BlockingState,
  HistoryBucket,
  QueryLogEntry,
  QueryOutcome,
  SummaryStats,
  TopDomainItem,
} from '../../types/models';
import type { ServerAdapter, ServerFetch } from '../types';
import { adguardAuth } from './auth';
import type { FilterStatusDto, QueryLogDto, QueryLogItemDto, StatsDto, StatusDto, TopEntryDto } from './dtos';
import { addRuleLine, formatRule, parseRuleList, removeRuleLine } from './rules';

const HISTORY_BUCKETS = 24;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Queries AdGuard Home blocked: by filter lists/rules, Safe Browsing or parental control. */
function blockedCount(filtering: number, safeBrowsing: number, parental: number): number {
  return (filtering ?? 0) + (safeBrowsing ?? 0) + (parental ?? 0);
}

/** Top lists are arrays of single-key objects: `[{ "example.org": 12 }, ...]`. */
function topEntries(list: TopEntryDto[] | undefined, count: number): { key: string; count: number }[] {
  return (list ?? [])
    .flatMap((entry) => Object.entries(entry ?? {}))
    .filter(([, hits]) => typeof hits === 'number')
    .slice(0, count)
    .map(([key, hits]) => ({ key, count: hits }));
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function toHistory(stats: StatsDto): HistoryBucket[] {
  const unitMs = stats.time_units === 'days' ? DAY_MS : HOUR_MS;
  const queries = stats.dns_queries ?? [];
  const now = new Date();
  // The last value is the current (partial) time unit.
  const current =
    stats.time_units === 'days'
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      : new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours()).getTime();

  return queries
    .map((total, index): HistoryBucket => {
      const timestamp = current - (queries.length - 1 - index) * unitMs;
      const date = new Date(timestamp);
      const blocked = Math.min(
        total,
        blockedCount(
          stats.blocked_filtering?.[index] ?? 0,
          stats.replaced_safebrowsing?.[index] ?? 0,
          stats.replaced_parental?.[index] ?? 0
        )
      );
      return {
        timestamp,
        label:
          stats.time_units === 'days'
            ? `${date.getMonth() + 1}/${date.getDate()}`
            : `${pad(date.getHours())}:${pad(date.getMinutes())}`,
        total,
        blocked,
        cached: 0, // AdGuard Home doesn't report cache hits per time unit.
        permitted: Math.max(0, total - blocked),
      };
    })
    .slice(-HISTORY_BUCKETS);
}

function toSummaryStats(stats: StatsDto, filtering: FilterStatusDto): SummaryStats {
  const total = stats.num_dns_queries ?? 0;
  const blocked = blockedCount(
    stats.num_blocked_filtering,
    stats.num_replaced_safebrowsing,
    stats.num_replaced_parental
  );
  const listRules = (filtering.filters ?? [])
    .filter((filter) => filter.enabled)
    .reduce((sum, filter) => sum + (filter.rules_count ?? 0), 0);
  return {
    totalQueries: total,
    blockedQueries: blocked,
    percentBlocked: total > 0 ? Number(((blocked / total) * 100).toFixed(1)) : 0,
    domainsOnBlocklist: filtering.enabled ? listRules : 0,
    activeClients: null,
    queriesCached: null,
    queriesForwarded: null,
  };
}

const BLOCK_REASONS: Record<string, string> = {
  FilteredBlackList: 'Blocked by filter',
  FilteredSafeBrowsing: 'Blocked (Safe Browsing)',
  FilteredParental: 'Blocked (parental control)',
  FilteredInvalid: 'Blocked (invalid request)',
};

function toOutcome(item: QueryLogItemDto): { outcome: QueryOutcome; detail: string } {
  const reason = item.reason ?? '';
  if (reason === 'FilteredBlockedService') {
    return {
      outcome: 'blocked',
      detail: item.service_name ? `Blocked service (${item.service_name})` : 'Blocked service',
    };
  }
  if (BLOCK_REASONS[reason]) return { outcome: 'blocked', detail: BLOCK_REASONS[reason] };
  if (reason === 'FilteredSafeSearch') return { outcome: 'permitted', detail: 'Rewritten (Safe Search)' };
  if (reason.startsWith('Rewrite')) return { outcome: 'permitted', detail: 'Rewritten by DNS rewrite' };
  if (reason === 'NotFilteredWhiteList') return { outcome: 'permitted', detail: 'Allowed by rule' };
  if (item.cached) return { outcome: 'cached', detail: 'Answered from DNS cache' };
  return { outcome: 'permitted', detail: 'Forwarded upstream' };
}

function toQueryLogEntry(item: QueryLogItemDto, index: number): QueryLogEntry {
  const { outcome, detail } = toOutcome(item);
  const replyTime = Number.parseFloat(item.elapsedMs);
  const client = item.client ?? '';
  return {
    id: `${item.time}-${index}`,
    timestamp: Date.parse(item.time),
    domain: item.question?.unicode_name || item.question?.name || '',
    queryType: (item.question?.type ?? 'A').toUpperCase(),
    clientIp: client,
    clientName: item.client_info?.name || client,
    status: outcome,
    statusDetail: detail,
    replyTimeMs: Number.isFinite(replyTime) ? Number(replyTime.toFixed(1)) : 0,
    upstream: item.upstream || (outcome === 'blocked' ? 'blocked' : 'cache'),
  };
}

function toBlockingState(dto: StatusDto): BlockingState {
  const remainingMs = dto.protection_disabled_duration ?? 0;
  return {
    enabled: dto.protection_enabled,
    timerSeconds: !dto.protection_enabled && remainingMs > 0 ? Math.ceil(remainingMs / 1000) : null,
  };
}

/** Rewrites the custom rules list; other lines in it are kept as they are. */
async function updateUserRules(fetch: ServerFetch, change: (rules: string[]) => string[]): Promise<null> {
  const status = await fetch<FilterStatusDto>('/filtering/status');
  const current = status.user_rules ?? [];
  const next = change(current);
  if (next !== current) {
    await fetch({
      url: '/filtering/set_rules',
      method: 'POST',
      body: { rules: next },
      responseHandler: 'content-type',
    });
  }
  return null;
}

/** AdGuard Home, via its HTTP API at `/control`. */
export const adguardAdapter: ServerAdapter = {
  type: 'adguard',
  displayName: 'AdGuard Home',
  apiRoot: '/control',
  requiresUsername: true,
  auth: adguardAuth,
  features: {
    ruleKinds: ['exact', 'subdomains', 'regex'],
  },
  operations: {
    async getSummary(_args, fetch) {
      const [stats, filtering] = await Promise.all([
        fetch<StatsDto>('/stats'),
        fetch<FilterStatusDto>('/filtering/status'),
      ]);
      return toSummaryStats(stats, filtering);
    },

    async getHistory(_args, fetch) {
      return toHistory(await fetch<StatsDto>('/stats'));
    },

    async getTopDomains({ blocked, count }, fetch) {
      const stats = await fetch<StatsDto>('/stats');
      const list = blocked ? stats.top_blocked_domains : stats.top_queried_domains;
      return topEntries(list, count).map(({ key, count: hits }): TopDomainItem => ({ domain: key, count: hits }));
    },

    async getTopClients({ count }, fetch) {
      const stats = await fetch<StatsDto>('/stats');
      return topEntries(stats.top_clients, count).map(({ key, count: hits }) => ({ ip: key, name: key, count: hits }));
    },

    async getQueries({ length }, fetch) {
      const dto = await fetch<QueryLogDto>({ url: '/querylog', params: { limit: length } });
      return (dto.data ?? []).map(toQueryLogEntry);
    },

    async getBlocking(_args, fetch) {
      return toBlockingState(await fetch<StatusDto>('/status'));
    },

    async setBlocking({ enabled, timerSeconds }, fetch) {
      await fetch({
        url: '/protection',
        method: 'POST',
        body: enabled || !timerSeconds ? { enabled } : { enabled, duration: timerSeconds * 1000 },
        responseHandler: 'content-type',
      });
      // The endpoint returns no state; read it back.
      return toBlockingState(await fetch<StatusDto>('/status'));
    },

    async getDomainRules(_args, fetch) {
      const status = await fetch<FilterStatusDto>('/filtering/status');
      return parseRuleList(status.user_rules ?? []);
    },

    async addDomainRule({ domain, type, kind, comment = '' }, fetch) {
      const rule = formatRule({ domain: kind === 'regex' ? domain : domain.toLowerCase(), type, kind });
      return updateUserRules(fetch, (rules) => addRuleLine(rules, rule, comment));
    },

    async deleteDomainRule(rule, fetch) {
      return updateUserRules(fetch, (rules) => removeRuleLine(rules, rule.id));
    },
  },
};
