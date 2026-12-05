import type { AddDomainRuleArgs } from '../../servers/types';
import type { DomainRule } from '../../types/models';
import { operation } from '../baseQuery';
import { serverApi } from '../serverApi';

export const domainsApi = serverApi.injectEndpoints({
  endpoints: (build) => ({
    /** The allow/deny rules configured on the server. */
    getDomains: build.query<DomainRule[], void>({
      query: () => operation('getDomainRules'),
      providesTags: (rules = []) => [
        { type: 'Domain' as const, id: 'LIST' },
        ...rules.map((rule) => ({ type: 'Domain' as const, id: rule.id })),
      ],
    }),

    addDomain: build.mutation<null, AddDomainRuleArgs>({
      query: (args) => operation('addDomainRule', args),
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),

    deleteDomain: build.mutation<null, DomainRule>({
      query: (rule) => operation('deleteDomainRule', rule),
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),
  }),
});

export const { useGetDomainsQuery, useAddDomainMutation, useDeleteDomainMutation } = domainsApi;
