import type { QueryLogEntry, QueryOutcome } from '../../types/pihole';
import { piholeApi } from '../piholeApi';
import type { QueriesDto, QueryDto } from '../piholeDtos';

/** How many recent queries the app loads (shared so screens reuse one cache entry). */
export const RECENT_QUERIES_LENGTH = 100;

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

export const queriesApi = piholeApi.injectEndpoints({
  endpoints: (build) => ({
    /** Most recent DNS queries, newest first. */
    getQueries: build.query<QueryLogEntry[], { length: number }>({
      query: ({ length }) => ({ url: '/queries', params: { length } }),
      transformResponse: (dto: QueriesDto) => dto.queries.map(toQueryLogEntry),
      providesTags: ['Queries'],
    }),
  }),
});

export const { useGetQueriesQuery } = queriesApi;
