import { createApi, fakeBaseQuery } from '@reduxjs/toolkit/query/react';
import {
  addRemoteRule,
  deleteRemoteRule,
  fetchRemoteSnapshot,
  setRemoteBlocking,
} from '../services/piholeDirectApi';
import { piholeSandbox } from '../services/piholeSandbox';
import type {
  BlockingState,
  ConnectionProfile,
  DomainRule,
  QueryLogEntry,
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
          if (profile.mode === 'remote') {
            return { data: await fetchRemoteSnapshot(profile) };
          }
          return { data: piholeSandbox.getSnapshot() };
        } catch (err) {
          return { error: toErrorMessage(err, 'Unable to reach Pi-hole API.') };
        }
      },
      providesTags: ['Telemetry', 'Rules', 'Blocking'],
    }),

    testConnection: builder.mutation<TelemetrySnapshot, ConnectionProfile>({
      async queryFn(profile) {
        try {
          if (profile.mode === 'remote') {
            return { data: await fetchRemoteSnapshot(profile) };
          }
          return { data: piholeSandbox.getSnapshot() };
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
          if (profile.mode === 'remote') {
            return { data: await setRemoteBlocking(profile, enabled, timerSeconds) };
          }
          return { data: piholeSandbox.setBlocking(enabled, timerSeconds) };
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
      DomainRule | { ok: true },
      { profile: ConnectionProfile; domain: string; type: RuleType; kind: RuleKind; comment?: string }
    >({
      async queryFn({ profile, domain, type, kind, comment = '' }) {
        try {
          if (profile.mode === 'remote') {
            await addRemoteRule(profile, domain, type, kind, comment);
            return { data: { ok: true } };
          }
          return { data: piholeSandbox.addRule(domain, type, kind, comment) };
        } catch (err) {
          return { error: toErrorMessage(err, 'Failed to add domain rule.') };
        }
      },
      invalidatesTags: ['Rules', 'Telemetry'],
    }),

    toggleRule: builder.mutation<DomainRule, { profile: ConnectionProfile; id: string; enabled: boolean }>({
      async queryFn({ profile, id, enabled }) {
        try {
          if (profile.mode === 'remote') {
            return { error: 'Toggling rules in-place is only supported in Sandbox mode. Delete and re-add on remote Pi-hole.' };
          }
          return { data: piholeSandbox.toggleRule(id, enabled) };
        } catch (err) {
          return { error: toErrorMessage(err, 'Failed to toggle rule.') };
        }
      },
      async onQueryStarted({ profile, id, enabled }, { dispatch, queryFulfilled }) {
        const patchResult = dispatch(
          piholeApi.util.updateQueryData('getSnapshot', profile, (draft) => {
            const rule = draft.rules.find((r) => r.id === id);
            if (rule) {
              rule.enabled = enabled;
            }
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patchResult.undo();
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
          if (profile.mode === 'remote') {
            await deleteRemoteRule(profile, rule.domain, rule.type, rule.kind);
            return { data: { ok: true } };
          }
          piholeSandbox.deleteRule(rule.id);
          return { data: { ok: true } };
        } catch (err) {
          return { error: toErrorMessage(err, 'Failed to delete domain rule.') };
        }
      },
      invalidatesTags: ['Rules', 'Telemetry'],
    }),

    simulateLookup: builder.mutation<QueryLogEntry, { domain: string; clientIp?: string }>({
      async queryFn({ domain, clientIp }) {
        try {
          return { data: piholeSandbox.simulateQuery(domain, clientIp) };
        } catch (err) {
          return { error: toErrorMessage(err, 'Unable to simulate DNS lookup.') };
        }
      },
      invalidatesTags: ['Telemetry'],
    }),
  }),
});

export const {
  useGetSnapshotQuery,
  useTestConnectionMutation,
  useSetBlockingMutation,
  useAddRuleMutation,
  useToggleRuleMutation,
  useDeleteRuleMutation,
  useSimulateLookupMutation,
} = piholeApi;
