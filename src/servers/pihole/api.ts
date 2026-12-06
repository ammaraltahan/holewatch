import { createApi } from '@reduxjs/toolkit/query/react';
import type {
  BlockingState,
  ConnectionProfile,
  DomainRule,
  HistoryBucket,
  QueryLogEntry,
  SummaryStats,
  TopClientItem,
  TopDomainItem,
} from '../../types/models';
import type { AddDomainRuleArgs } from '../types';
import { piholeBaseQuery } from './baseQuery';
import type { BlockingDto, DomainsDto, HistoryDto, QueriesDto, SummaryDto, TopClientsDto, TopDomainsDto } from './dtos';
import {
  HISTORY_BUCKETS,
  toBlockingState,
  toDomainRule,
  toHistoryBucket,
  toQueryLogEntry,
  toSummaryStats,
} from './mappers';

/**
 * RTK Query slice for the Pi-hole v6 REST API. Each endpoint is one request
 * (`query` + `transformResponse` into the app's models). Requests go to the
 * active server profile; the cache is reset when that changes (see
 * `src/store/listeners.ts`).
 */
export const piholeApi = createApi({
  reducerPath: 'piholeApi',
  baseQuery: piholeBaseQuery,
  tagTypes: ['Summary', 'History', 'TopDomains', 'TopClients', 'Queries', 'Blocking', 'Domain'],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getSummary: build.query<SummaryStats, void>({
      query: () => '/stats/summary',
      transformResponse: (dto: SummaryDto) => toSummaryStats(dto),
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

    /** Most recent DNS queries, newest first. */
    getQueries: build.query<QueryLogEntry[], { length: number }>({
      query: ({ length }) => ({ url: '/queries', params: { length } }),
      transformResponse: (dto: QueriesDto) => dto.queries.map(toQueryLogEntry),
      providesTags: ['Queries'],
    }),

    getBlocking: build.query<BlockingState, void>({
      query: () => '/dns/blocking',
      transformResponse: (dto: BlockingDto) => toBlockingState(dto),
      providesTags: ['Blocking'],
    }),

    /** Enables or disables blocking; `timerSeconds` reverts it after that long. */
    setBlocking: build.mutation<BlockingState, { enabled: boolean; timerSeconds: number | null }>({
      query: ({ enabled, timerSeconds }) => ({
        url: '/dns/blocking',
        method: 'POST',
        body: { blocking: enabled, timer: timerSeconds },
      }),
      transformResponse: (dto: BlockingDto) => toBlockingState(dto),
      // Optimistic update, then replace with the server's answer (no refetch needed).
      async onQueryStarted(request, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          piholeApi.util.updateQueryData('getBlocking', undefined, () => ({
            enabled: request.enabled,
            timerSeconds: request.timerSeconds,
          }))
        );
        try {
          const { data } = await queryFulfilled;
          dispatch(piholeApi.util.upsertQueryData('getBlocking', undefined, data));
        } catch {
          patch.undo();
        }
      },
    }),

    /** All allow/deny rules (exact and regex) configured on the server. */
    getDomains: build.query<DomainRule[], void>({
      query: () => '/domains',
      transformResponse: (dto: DomainsDto) => dto.domains.map(toDomainRule),
      providesTags: (rules = []) => [
        { type: 'Domain' as const, id: 'LIST' },
        ...rules.map((rule) => ({ type: 'Domain' as const, id: rule.id })),
      ],
    }),

    addDomain: build.mutation<null, AddDomainRuleArgs>({
      query: ({ domain, type, kind, comment = '' }) => ({
        url: `/domains/${type}/${kind}`,
        method: 'POST',
        body: { domain, comment, enabled: true },
      }),
      transformResponse: () => null,
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),

    deleteDomain: build.mutation<null, DomainRule>({
      query: ({ domain, type, kind }) => ({
        url: `/domains/${type}/${kind}/${encodeURIComponent(domain)}`,
        method: 'DELETE',
      }),
      transformResponse: () => null,
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),

    /**
     * Checks that a (possibly unsaved) server is reachable and the password
     * works, by reading its summary. Doesn't touch the active server's cache.
     */
    testConnection: build.mutation<SummaryStats, ConnectionProfile>({
      query: (target) => ({ url: '/stats/summary', target }),
      transformResponse: (dto: SummaryDto) => toSummaryStats(dto),
    }),
  }),
});
