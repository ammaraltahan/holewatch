import type { QueryLogEntry } from '../../types/models';
import { operation } from '../baseQuery';
import { serverApi } from '../serverApi';

/** How many recent queries the app loads (shared so screens reuse one cache entry). */
export const RECENT_QUERIES_LENGTH = 100;

export const queriesApi = serverApi.injectEndpoints({
  endpoints: (build) => ({
    /** Most recent DNS queries, newest first. */
    getQueries: build.query<QueryLogEntry[], { length: number }>({
      query: (args) => operation('getQueries', args),
      providesTags: ['Queries'],
    }),
  }),
});

export const { useGetQueriesQuery } = queriesApi;
