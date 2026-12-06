import { useAppSelector } from '../store';
import type { ServerType } from '../types/models';
import { adguardApi } from './adguard/api';
import { getServerInfo, type ServerInfo } from './info';
import { piholeApi } from './pihole/api';
import type { ServerHooks, SharedEndpointName } from './types';

export { RECENT_QUERIES_LENGTH } from './types';
export { SERVER_INFO, SERVER_TYPES, getServerInfo } from './info';

/**
 * Table 1, for code outside React components (store listeners, background
 * tasks): each server's endpoints. Use them with `initiate`, `select` and
 * `util`, e.g. `store.dispatch(serverEndpoints[type].getSummary.initiate())`.
 *
 * `satisfies` makes TypeScript fail if a server is missing a shared endpoint.
 */
export const serverEndpoints = {
  pihole: {
    getSummary: piholeApi.endpoints.getSummary,
    getHistory: piholeApi.endpoints.getHistory,
    getTopDomains: piholeApi.endpoints.getTopDomains,
    getTopClients: piholeApi.endpoints.getTopClients,
    getQueries: piholeApi.endpoints.getQueries,
    getBlocking: piholeApi.endpoints.getBlocking,
    setBlocking: piholeApi.endpoints.setBlocking,
    getDomains: piholeApi.endpoints.getDomains,
    addDomain: piholeApi.endpoints.addDomain,
    deleteDomain: piholeApi.endpoints.deleteDomain,
    testConnection: piholeApi.endpoints.testConnection,
  },
  adguard: {
    getSummary: adguardApi.endpoints.getSummary,
    getHistory: adguardApi.endpoints.getHistory,
    getTopDomains: adguardApi.endpoints.getTopDomains,
    getTopClients: adguardApi.endpoints.getTopClients,
    getQueries: adguardApi.endpoints.getQueries,
    getBlocking: adguardApi.endpoints.getBlocking,
    setBlocking: adguardApi.endpoints.setBlocking,
    getDomains: adguardApi.endpoints.getDomains,
    addDomain: adguardApi.endpoints.addDomain,
    deleteDomain: adguardApi.endpoints.deleteDomain,
    testConnection: adguardApi.endpoints.testConnection,
  },
} satisfies Record<ServerType, Record<SharedEndpointName, unknown>>;

/**
 * Table 2, for screens: each server's hooks, under the same names. The type
 * annotation makes TypeScript check that both servers' hooks fit the shared
 * contract.
 */
export const serverHooks: Record<ServerType, ServerHooks> = {
  pihole: {
    useGetSummaryQuery: piholeApi.useGetSummaryQuery,
    useGetHistoryQuery: piholeApi.useGetHistoryQuery,
    useGetTopDomainsQuery: piholeApi.useGetTopDomainsQuery,
    useGetTopClientsQuery: piholeApi.useGetTopClientsQuery,
    useGetQueriesQuery: piholeApi.useGetQueriesQuery,
    useGetBlockingQuery: piholeApi.useGetBlockingQuery,
    useSetBlockingMutation: piholeApi.useSetBlockingMutation,
    useGetDomainsQuery: piholeApi.useGetDomainsQuery,
    useAddDomainMutation: piholeApi.useAddDomainMutation,
    useDeleteDomainMutation: piholeApi.useDeleteDomainMutation,
    useTestConnectionMutation: piholeApi.useTestConnectionMutation,
  },
  adguard: {
    useGetSummaryQuery: adguardApi.useGetSummaryQuery,
    useGetHistoryQuery: adguardApi.useGetHistoryQuery,
    useGetTopDomainsQuery: adguardApi.useGetTopDomainsQuery,
    useGetTopClientsQuery: adguardApi.useGetTopClientsQuery,
    useGetQueriesQuery: adguardApi.useGetQueriesQuery,
    useGetBlockingQuery: adguardApi.useGetBlockingQuery,
    useSetBlockingMutation: adguardApi.useSetBlockingMutation,
    useGetDomainsQuery: adguardApi.useGetDomainsQuery,
    useAddDomainMutation: adguardApi.useAddDomainMutation,
    useDeleteDomainMutation: adguardApi.useDeleteDomainMutation,
    useTestConnectionMutation: adguardApi.useTestConnectionMutation,
  },
};

/** The server type of the active profile (Pi-hole until one is saved). */
function useActiveServerType(): ServerType {
  return useAppSelector((state) => state.piholeUi.profile?.serverType ?? 'pihole');
}

/**
 * The active server's hooks. Every entry is a plain RTK Query hook with the
 * same call order, so switching servers keeps React's hook order stable.
 *
 *   const { useGetSummaryQuery } = useServerHooks();
 */
export function useServerHooks(): ServerHooks {
  return serverHooks[useActiveServerType()];
}

/**
 * Test Connection for a server that may not be the active one, such as a new server
 * being added. It uses the API of the type chosen in the form, not the active server's.
 * Both hooks are always called, so the hook order never changes.
 */
export function useTestConnection(serverType: ServerType): ReturnType<ServerHooks['useTestConnectionMutation']> {
  const forPihole = serverHooks.pihole.useTestConnectionMutation();
  const forAdguard = serverHooks.adguard.useTestConnectionMutation();
  return serverType === 'adguard' ? forAdguard : forPihole;
}

/** Display name, login fields and rule kinds of the active server's service. */
export function useServerInfo(): ServerInfo {
  return getServerInfo(useActiveServerType());
}
