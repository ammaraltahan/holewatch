import { createApi } from '@reduxjs/toolkit/query/react';
import { serverBaseQuery } from './baseQuery';

/**
 * The single RTK Query API slice for every supported DNS service.
 *
 * Endpoints are defined per resource in `src/api/endpoints/*` and added with
 * `serverApi.injectEndpoints`. Each endpoint names an operation; the base
 * query runs it through the active server's adapter (`src/servers`), so the
 * endpoints, hooks and cache tags are the same for Pi-hole and AdGuard Home.
 * The cache is reset when the active server changes (see
 * `src/store/listeners.ts`).
 */
export const serverApi = createApi({
  reducerPath: 'serverApi',
  baseQuery: serverBaseQuery,
  tagTypes: ['Summary', 'History', 'TopDomains', 'TopClients', 'Queries', 'Blocking', 'Domain'],
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
