import type { DomainRule, RuleKind, RuleType } from '../../types/pihole';
import { piholeApi } from '../piholeApi';
import type { DomainDto, DomainsDto } from '../piholeDtos';

function toDomainRule(dto: DomainDto): DomainRule {
  return {
    id: String(dto.id),
    domain: dto.domain,
    type: dto.type,
    kind: dto.kind,
    enabled: dto.enabled,
    comment: dto.comment ?? '',
    createdAt: dto.date_added * 1000,
  };
}

export interface AddDomainArgs {
  domain: string;
  type: RuleType;
  kind: RuleKind;
  comment?: string;
}

export type DeleteDomainArgs = Pick<DomainRule, 'domain' | 'type' | 'kind'>;

export const domainsApi = piholeApi.injectEndpoints({
  endpoints: (build) => ({
    /** All allow/deny rules (exact and regex) configured on the server. */
    getDomains: build.query<DomainRule[], void>({
      query: () => '/domains',
      transformResponse: (dto: DomainsDto) => dto.domains.map(toDomainRule),
      providesTags: (rules = []) => [
        { type: 'Domain' as const, id: 'LIST' },
        ...rules.map((rule) => ({ type: 'Domain' as const, id: rule.id })),
      ],
    }),

    addDomain: build.mutation<void, AddDomainArgs>({
      query: ({ domain, type, kind, comment = '' }) => ({
        url: `/domains/${type}/${kind}`,
        method: 'POST',
        body: { domain, comment, enabled: true },
      }),
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),

    deleteDomain: build.mutation<void, DeleteDomainArgs>({
      query: ({ domain, type, kind }) => ({
        url: `/domains/${type}/${kind}/${encodeURIComponent(domain)}`,
        method: 'DELETE',
      }),
      invalidatesTags: [{ type: 'Domain', id: 'LIST' }],
    }),
  }),
});

export const { useGetDomainsQuery, useAddDomainMutation, useDeleteDomainMutation } = domainsApi;
