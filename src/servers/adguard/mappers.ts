import type {
  BlockingState,
  HistoryBucket,
  QueryLogEntry,
  QueryOutcome,
  SummaryStats,
  TopDomainItem,
} from '../../types/models';
import type { FilterStatusDto, QueryLogItemDto, StatsDto, StatusDto, TopEntryDto } from './dtos';

const HISTORY_BUCKETS = 24;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Queries AdGuard Home blocked: by filter lists/rules, Safe Browsing or parental control. */
function blockedCount(filtering: number, safeBrowsing: number, parental: number): number {
  return (filtering ?? 0) + (safeBrowsing ?? 0) + (parental ?? 0);
}

/** Top lists are arrays of single-key objects: `[{ "example.org": 12 }, ...]`. */
export function topEntries(list: TopEntryDto[] | undefined, count: number): { key: string; count: number }[] {
  return (list ?? [])
    .flatMap((entry) => Object.entries(entry ?? {}))
    .filter(([, hits]) => typeof hits === 'number')
    .slice(0, count)
    .map(([key, hits]) => ({ key, count: hits }));
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toHistory(stats: StatsDto): HistoryBucket[] {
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

export function toSummaryStats(stats: StatsDto, filtering: FilterStatusDto): SummaryStats {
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

export function toQueryLogEntry(item: QueryLogItemDto, index: number): QueryLogEntry {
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

export function toBlockingState(dto: StatusDto): BlockingState {
  const remainingMs = dto.protection_disabled_duration ?? 0;
  return {
    enabled: dto.protection_enabled,
    timerSeconds: !dto.protection_enabled && remainingMs > 0 ? Math.ceil(remainingMs / 1000) : null,
  };
}
