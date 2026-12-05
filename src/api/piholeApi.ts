import { createApi } from '@reduxjs/toolkit/query/react';
import { piholeBaseQuery } from './baseQuery';

/**
 * The single RTK Query API slice for the Pi-hole v6 REST API.
 *
 * Endpoints are defined per resource in `src/api/endpoints/*` and added with
 * `piholeApi.injectEndpoints`, so each file owns its requests, response
 * mapping and cache tags. Requests always target the active server profile;
 * the cache is reset when that changes (see `src/store/listeners.ts`).
 */
export const piholeApi = createApi({
  reducerPath: 'piholeApi',
  baseQuery: piholeBaseQuery,
  tagTypes: ['Summary', 'History', 'TopDomains', 'TopClients', 'Queries', 'Blocking', 'Domain'],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
