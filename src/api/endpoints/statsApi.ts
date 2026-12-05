import type { HistoryBucket, SummaryStats, TopClientItem, TopDomainItem } from '../../types/pihole';
import { piholeApi } from '../piholeApi';
import type { HistoryDto, SummaryDto, TopClientsDto, TopDomainsDto } from '../piholeDtos';

const HISTORY_BUCKETS = 24;

export function toSummaryStats(dto: SummaryDto): SummaryStats {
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

function toHistoryBucket(item: HistoryDto['history'][number]): HistoryBucket {
  const timestamp = item.timestamp * 1000;
  const date = new Date(timestamp);
  return {
    timestamp,
    label: `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
    total: item.total,
    blocked: item.blocked,
    cached: item.cached,
    permitted: Math.max(0, item.total - item.blocked),
  };
}

export const statsApi = piholeApi.injectEndpoints({
  endpoints: (build) => ({
    getSummary: build.query<SummaryStats, void>({
      query: () => '/stats/summary',
      transformResponse: toSummaryStats,
      providesTags: ['Summary'],
    }),

    getHistory: build.query<HistoryBucket[], void>({
      query: () => '/history',
      transformResponse: (dto: HistoryDto) => dto.history.slice(-HISTORY_BUCKETS).map(toHistoryBucket),
      providesTags: ['History'],
    }),

    getTopDomains: build.query<TopDomainItem[], { blocked: boolean; count: number }>({
      query: ({ blocked, count }) => ({ url: '/stats/top_domains', params: { blocked, count } }),
      transformResponse: (dto: TopDomainsDto) => dto.domains.map(({ domain, count }) => ({ domain, count })),
      providesTags: ['TopDomains'],
    }),

    getTopClients: build.query<TopClientItem[], { count: number }>({
      query: ({ count }) => ({ url: '/stats/top_clients', params: { count } }),
      transformResponse: (dto: TopClientsDto) =>
        dto.clients.map(({ ip, name, count }) => ({ ip, name: name || ip, count })),
      providesTags: ['TopClients'],
    }),
  }),
});

export const { useGetSummaryQuery, useGetHistoryQuery, useGetTopDomainsQuery, useGetTopClientsQuery } = statsApi;
