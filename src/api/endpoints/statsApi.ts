import type { HistoryBucket, SummaryStats, TopClientItem, TopDomainItem } from '../../types/models';
import { operation } from '../baseQuery';
import { serverApi } from '../serverApi';

export const statsApi = serverApi.injectEndpoints({
  endpoints: (build) => ({
    getSummary: build.query<SummaryStats, void>({
      query: () => operation('getSummary'),
      providesTags: ['Summary'],
    }),

    getHistory: build.query<HistoryBucket[], void>({
      query: () => operation('getHistory'),
      providesTags: ['History'],
    }),

    getTopDomains: build.query<TopDomainItem[], { blocked: boolean; count: number }>({
      query: (args) => operation('getTopDomains', args),
      providesTags: ['TopDomains'],
    }),

    getTopClients: build.query<TopClientItem[], { count: number }>({
      query: (args) => operation('getTopClients', args),
      providesTags: ['TopClients'],
    }),
  }),
});

export const { useGetSummaryQuery, useGetHistoryQuery, useGetTopDomainsQuery, useGetTopClientsQuery } = statsApi;
