import { createApi } from '@reduxjs/toolkit/query/react';
import type { FetchBaseQueryError, QueryReturnValue } from '@reduxjs/toolkit/query/react';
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
import type { ServerArgs } from '../baseQuery';
import type { AddDomainRuleArgs } from '../types';
import { adguardBaseQuery } from './baseQuery';
import type { FilterStatusDto, QueryLogDto, StatsDto, StatusDto } from './dtos';
import {
  toBlockingState,
  toHistory,
  toQueryLogEntry,
  toSummaryStats,
  topEntries,
} from './mappers';
import { addRuleLine, formatRule, parseRuleList, removeRuleLine } from './rules';

type FetchWithBQ = (
  args: ServerArgs
) => QueryReturnValue<unknown, FetchBaseQueryError, {}> | PromiseLike<QueryReturnValue<unknown, FetchBaseQueryError, {}>>;
type Result<T> = { data: T } | { error: FetchBaseQueryError };

/** The summary reads two endpoints: the statistics and the filter lists. */
async function fetchSummary(fetchWithBQ: FetchWithBQ, target?: ConnectionProfile): Promise<Result<SummaryStats>> {
  const [stats, filtering] = await Promise.all([
    fetchWithBQ({ url: '/stats', target }),
    fetchWithBQ({ url: '/filtering/status', target }),
  ]);
  if (stats.error) return { error: stats.error };
  if (filtering.error) return { error: filtering.error };
  return { data: toSummaryStats(stats.data as StatsDto, filtering.data as FilterStatusDto) };
}

/**
 * AdGuard Home has no "add one rule" call: the custom rules are one list that
 * is read, changed and written back. Lines the app doesn't show are kept.
 */
async function changeUserRules(
  fetchWithBQ: FetchWithBQ,
  change: (rules: string[]) => string[]
): Promise<Result<null>> {
  const status = await fetchWithBQ('/filtering/status');
  if (status.error) return { error: status.error };

  const current = (status.data as FilterStatusDto).user_rules ?? [];
  const next = change(current);
  if (next === current) return { data: null };

  const saved = await fetchWithBQ({
    url: '/filtering/set_rules',
    method: 'POST',
    body: { rules: next },
    responseHandler: 'content-type',
  });
  return saved.error ? { error: saved.error } : { data: null };
}

/**
 * RTK Query slice for the AdGuard Home HTTP API. Most endpoints are one
 * request (`query` + `transformResponse`); the few that need several requests
 * use `queryFn` with `fetchWithBQ`. Requests go to the active server profile;
 * the cache is reset when that changes (see `src/store/listeners.ts`).
 */
export const adguardApi = createApi({
  reducerPath: 'adguardApi',
  baseQuery: adguardBaseQuery,
  tagTypes: ['Summary', 'History', 'TopDomains', 'TopClients', 'Queries', 'Blocking', 'Domain'],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getSummary: build.query<SummaryStats, void>({
      queryFn: (_arg, _api, _extra, fetchWithBQ) => fetchSummary(fetchWithBQ),
      providesTags: ['Summary'],
    }),

    getHistory: build.query<HistoryBucket[], void>({
      query: () => '/stats',
      transformResponse: (dto: StatsDto) => toHistory(dto),
      providesTags: ['History'],
    }),

    getTopDomains: build.query<TopDomainItem[], { blocked: boolean; count: number }>({
      query: () => '/stats',
      transformResponse: (dto: StatsDto, _meta, { blocked, count }) =>
        topEntries(blocked ? dto.top_blocked_domains : dto.top_queried_domains, count).map(
          ({ key, count: hits }) => ({ domain: key, count: hits })
        ),
      providesTags: ['TopDomains'],
    }),

    getTopClients: build.query<TopClientItem[], { count: number }>({
      query: () => '/stats',
      transformResponse: (dto: StatsDto, _meta, { count }) =>
        topEntries(dto.top_clients, count).map(({ key, count: hits }) => ({ ip: key, name: key, count: hits })),
      providesTags: ['TopClients'],
    }),

    /** Most recent DNS queries, newest first. */
    getQueries: build.query<QueryLogEntry[], { length: number }>({
      query: ({ length }) => ({ url: '/querylog', params: { limit: length } }),
      transformResponse: (dto: QueryLogDto) => (dto.data ?? []).map(toQueryLogEntry),
      providesTags: ['Queries'],
    }),

    /** AdGuard Home calls this "protection". */
    getBlocking: build.query<BlockingState, void>({
      query: () => '/status',
      transformResponse: (dto: StatusDto) => toBlockingState(dto),
      providesTags: ['Blocking'],
    }),

    /** Pauses or resumes protection; `timerSeconds` resumes it after that long. */
    setBlocking: build.mutation<BlockingState, { enabled: boolean; timerSeconds: number | null }>({
      query: ({ enabled, timerSeconds }) => ({
        url: '/protection',
        method: 'POST',
        // The duration is in milliseconds.
        body: enabled || !timerSeconds ? { enabled } : { enabled, duration: timerSeconds * 1000 },
        responseHandler: 'content-type',
      }),
      // The call returns no state: describe what was asked, then re-read the status.
      transformResponse: (_response, _meta, { enabled, timerSeconds }) => ({
        enabled,
        timerSeconds: enabled ? null : timerSeconds,
      }),
      invalidatesTags: ['Blocking'],
      async onQueryStarted(request, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          adguardApi.util.updateQueryData('getBlocking', undefined, () => ({
            enabled: request.enabled,
            timerSeconds: request.enabled ? null : request.timerSeconds,
          }))
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
    }),

    /** The custom filtering rules the app can represent (see `rules.ts`). */
    getDomains: build.query<DomainRule[], void>({
      query: () => '/filtering/status',
      transformResponse: (dto: FilterStatusDto) => parseRuleList(dto.user_rules ?? []),
      providesTags: (rules = []) => [
        { type: 'Domain' as const, id: 'LIST' },
        ...rules.map((rule) => ({ type: 'Domain' as const, id: rule.id })),
      ],
    }),

    addDomain: build.mutation<null, AddDomainRuleArgs>({
      queryFn: ({ domain, type, kind, comment = '' }, _api, _extra, fetchWithBQ) => {
        const rule = formatRule({ domain: kind === 'regex' ? domain : domain.toLowerCase(), type, kind });
        return changeUserRules(fetchWithBQ, (rules) => addRuleLine(rules, rule, comment));
      },
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),

    deleteDomain: build.mutation<null, DomainRule>({
      queryFn: (rule, _api, _extra, fetchWithBQ) =>
        changeUserRules(fetchWithBQ, (rules) => removeRuleLine(rules, rule.id)),
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),

    /**
     * Checks that a (possibly unsaved) server is reachable and the credentials
     * work, by reading its summary. Doesn't touch the active server's cache.
     */
    testConnection: build.mutation<SummaryStats, ConnectionProfile>({
      queryFn: (target, _api, _extra, fetchWithBQ) => fetchSummary(fetchWithBQ, target),
    }),
  }),
});
