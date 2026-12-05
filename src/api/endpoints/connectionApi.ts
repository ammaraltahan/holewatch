import type { ConnectionProfile, SummaryStats } from '../../types/models';
import { operation } from '../baseQuery';
import { serverApi } from '../serverApi';

export const connectionApi = serverApi.injectEndpoints({
  endpoints: (build) => ({
    /**
     * Checks that a (possibly unsaved) server is reachable and the credentials
     * work, by reading its summary. Doesn't touch the active server's cache.
     */
    testConnection: build.mutation<SummaryStats, ConnectionProfile>({
      query: (target) => operation('getSummary', undefined, target),
    }),
  }),
});

export const { useTestConnectionMutation } = connectionApi;
