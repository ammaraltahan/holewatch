import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import {
  addRemoteRule,
  deleteRemoteRule,
  fetchRemoteSnapshot,
  setRemoteBlocking,
} from '../services/piholeDirectApi';
import type {
  BlockingState,
  ConnectionProfile,
  DomainRule,
  RuleKind,
  RuleType,
  TelemetrySnapshot,
} from '../types/pihole';

function toErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export const piholeApi = createApi({
  reducerPath: 'piholeApi',
  baseQuery: fakeBaseQuery<string>(),
  tagTypes: ['Telemetry', 'Rules', 'Blocking'],
  endpoints: (builder) => ({
    getSnapshot: builder.query<TelemetrySnapshot, ConnectionProfile>({
      async queryFn(profile) {
        try {
          return { data: await fetchRemoteSnapshot(profile) };
        } catch (err) {
          return { error: toErrorMessage(err, 'Unable to reach Pi-hole API.') };
        }
      },
      providesTags: ['Telemetry', 'Rules', 'Blocking'],
    }),

    testConnection: builder.mutation<TelemetrySnapshot, ConnectionProfile>({
      async queryFn(profile) {
        try {
          return { data: await fetchRemoteSnapshot(profile) };
        } catch (err) {
          return { error: toErrorMessage(err, 'Unable to connect to Pi-hole server.') };
        }
      },
    }),

    setBlocking: builder.mutation<
      BlockingState,
      { profile: ConnectionProfile; enabled: boolean; timerSeconds?: number | null }
    >({
      async queryFn({ profile, enabled, timerSeconds = null }) {
        try {
          return { data: await setRemoteBlocking(profile, enabled, timerSeconds) };
        } catch (err) {
          return { error: toErrorMessage(err, 'Failed to update blocking state.') };
        }
      },
      async onQueryStarted({ profile, enabled, timerSeconds = null }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          piholeApi.util.updateQueryData('getSnapshot', profile, (draft) => {
            draft.summary.blocking = {
              enabled,
              timerSeconds,
              statusText: enabled ? 'enabled' : 'disabled',
            };
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
        }
      },
      invalidatesTags: ['Blocking', 'Telemetry'],
    }),

    addRule: builder.mutation<
      { ok: true },
      { profile: ConnectionProfile; domain: string; type: RuleType; kind: RuleKind; comment?: string }
    >({
      async queryFn({ profile, domain, type, kind, comment = '' }) {
        try {
          await addRemoteRule(profile, domain, type, kind, comment);
          return { data: { ok: true } };
        } catch (err) {
          return { error: toErrorMessage(err, 'Failed to add domain rule.') };
        }
      },
      invalidatesTags: ['Rules', 'Telemetry'],
    }),

    deleteRule: builder.mutation<
      { ok: boolean },
      { profile: ConnectionProfile; rule: Pick<DomainRule, 'id' | 'domain' | 'type' | 'kind'> }
    >({
      async queryFn({ profile, rule }) {
        try {
          await deleteRemoteRule(profile, rule.domain, rule.type, rule.kind);
          return { data: { ok: true } };
        } catch (err) {
          return { error: toErrorMessage(err, 'Failed to delete domain rule.') };
        }
      },
      invalidatesTags: ['Rules', 'Telemetry'],
    }),

  }),
});

export const {
  useGetSnapshotQuery,
  useTestConnectionMutation,
  useSetBlockingMutation,
  useAddRuleMutation,
  useDeleteRuleMutation,
} = piholeApi;
