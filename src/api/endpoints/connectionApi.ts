import type { ConnectionProfile, SummaryStats } from '../../types/pihole';
import { piholeApi } from '../piholeApi';
import { toSummaryStats } from './statsApi';

export const connectionApi = piholeApi.injectEndpoints({
  endpoints: (build) => ({
    /**
     * Checks that a (possibly unsaved) server is reachable and the password
     * works, by reading its summary. Doesn't touch the active server's cache.
     */
    testConnection: build.mutation<SummaryStats, ConnectionProfile>({
      query: (target) => ({ url: '/stats/summary', target }),
      transformResponse: toSummaryStats,
    }),
  }),
});

export const { useTestConnectionMutation } = connectionApi;
