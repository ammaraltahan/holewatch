import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppDispatch, useAppSelector } from '../store';
import { useSetBlockingMutation } from '../store/piholeApi';
import { setActionBanner, setSheetDomain } from '../store/piholeSlice';
import type { AppPalette } from '../theme/colors';
import type { TelemetrySnapshot } from '../types/pihole';
import { formatNumber } from '../utils/piholeRules';
import { TrafficChart } from '../components/TrafficChart';

interface OverviewScreenProps {
  snapshot: TelemetrySnapshot;
  palette: AppPalette;
  refreshing: boolean;
  onRefresh: () => void;
}

export function OverviewScreen({ snapshot, palette, refreshing, onRefresh }: OverviewScreenProps) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector((s) => s.piholeUi.profile);
  const [setBlocking, { isLoading: isTogglingBlocking }] = useSetBlockingMutation();
  const { summary } = snapshot;

  const handleBlockingAction = async (enabled: boolean, timerSeconds: number | null = null) => {
    if (!profile) return;
    try {
      await setBlocking({ profile, enabled, timerSeconds }).unwrap();
      if (enabled) {
        dispatch(setActionBanner('DNS blocking resumed'));
      } else if (timerSeconds) {
        dispatch(setActionBanner(`Blocking paused for ${Math.round(timerSeconds / 60)}m`));
      } else {
        dispatch(setActionBanner('Blocking disabled until resumed'));
      }
    } catch (err) {
      dispatch(setActionBanner(typeof err === 'string' ? err : 'Failed to update blocking state'));
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.emerald} />}
    >
      {/* Blocking Controls */}
      <View
        style={[
          styles.controlCard,
          {
            backgroundColor: summary.blocking.enabled ? palette.surface : palette.crimsonBg,
            borderColor: summary.blocking.enabled ? palette.border : palette.crimsonBorder,
          },
        ]}
      >
        <View style={styles.controlHeader}>
          <View style={styles.controlTitleWrap}>
            <Ionicons
              name={summary.blocking.enabled ? 'shield-checkmark' : 'shield-outline'}
              size={20}
              color={summary.blocking.enabled ? palette.emerald : palette.crimson}
            />
            <View>
              <Text style={[styles.controlTitle, { color: palette.text }]}>
                {summary.blocking.enabled ? 'DNS Filtering Active' : 'DNS Filtering Paused'}
              </Text>
              <Text style={[styles.controlSubtitle, { color: palette.textSubtle }]}>
                {summary.blocking.enabled
                  ? `${formatNumber(summary.domainsOnBlocklist)} gravity + custom rules`
                  : summary.blocking.timerSeconds
                  ? `Resumes in ${summary.blocking.timerSeconds}s`
                  : 'Disabled manually'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.controlActions}>
          {summary.blocking.enabled ? (
            <>
              <Pressable
                onPress={() => handleBlockingAction(false, 300)}
                disabled={isTogglingBlocking}
                style={[styles.pauseBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
              >
                <Text style={[styles.pauseBtnText, { color: palette.text }]}>Pause 5m</Text>
              </Pressable>
              <Pressable
                onPress={() => handleBlockingAction(false, 900)}
                disabled={isTogglingBlocking}
                style={[styles.pauseBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
              >
                <Text style={[styles.pauseBtnText, { color: palette.text }]}>Pause 15m</Text>
              </Pressable>
              <Pressable
                onPress={() => handleBlockingAction(false, null)}
                disabled={isTogglingBlocking}
                style={[styles.pauseBtn, { borderColor: palette.crimsonBorder, backgroundColor: palette.crimsonBg }]}
              >
                <Text style={[styles.pauseBtnText, { color: palette.crimson }]}>Disable</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={() => handleBlockingAction(true, null)}
              disabled={isTogglingBlocking}
              style={[styles.resumeBtn, { backgroundColor: palette.emerald }]}
            >
              <Text style={styles.resumeBtnText}>Resume Blocking Now</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* 2x2 KPI Grid */}
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.kpiLabel, { color: palette.textSubtle }]}>Total Queries</Text>
          <Text style={[styles.kpiValue, { color: palette.text }]}>{formatNumber(summary.totalQueries)}</Text>
          <Text style={[styles.kpiMeta, { color: palette.textMuted }]}>
            {formatNumber(summary.queriesCached)} cached • {summary.avgLatencyMs}ms avg
          </Text>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.kpiLabel, { color: palette.textSubtle }]}>Queries Blocked</Text>
          <Text style={[styles.kpiValue, { color: palette.crimson }]}>{formatNumber(summary.blockedQueries)}</Text>
          <Text style={[styles.kpiMeta, { color: palette.textMuted }]}>
            {formatNumber(summary.queriesForwarded)} forwarded
          </Text>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.kpiLabel, { color: palette.textSubtle }]}>Percent Blocked</Text>
          <Text style={[styles.kpiValue, { color: palette.text }]}>{summary.percentBlocked}%</Text>
          <View style={[styles.progressTrack, { backgroundColor: palette.surfaceAlt }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(100, Math.max(0, summary.percentBlocked))}%`,
                  backgroundColor: palette.crimson,
                },
              ]}
            />
          </View>
        </View>

        <View style={[styles.kpiCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <Text style={[styles.kpiLabel, { color: palette.textSubtle }]}>Active Clients</Text>
          <Text style={[styles.kpiValue, { color: palette.emerald }]}>{formatNumber(summary.activeClients)}</Text>
          <Text style={[styles.kpiMeta, { color: palette.textMuted }]}>
            {snapshot.rules.filter((r) => r.enabled).length} custom rules
          </Text>
        </View>
      </View>

      {/* Traffic Timeline */}
      <TrafficChart history={snapshot.history} palette={palette} />

      {/* Top Blocked Domains */}
      <View style={[styles.listCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.listTitle, { color: palette.text }]}>Top Blocked Domains</Text>
        {snapshot.topBlocked.length === 0 ? (
          <Text style={[styles.emptyText, { color: palette.textSubtle }]}>No blocked queries recorded yet.</Text>
        ) : (
          snapshot.topBlocked.map((item) => (
            <Pressable
              key={item.domain}
              onPress={() => dispatch(setSheetDomain(item.domain))}
              style={[styles.listRow, { borderTopColor: palette.border }]}
            >
              <Text style={[styles.domainText, { color: palette.text }]} numberOfLines={1}>
                {item.domain}
              </Text>
              <Text style={[styles.countText, { color: palette.crimson }]}>{formatNumber(item.count)}</Text>
            </Pressable>
          ))
        )}
      </View>

      {/* Top Permitted Domains */}
      <View style={[styles.listCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.listHeaderRow}>
          <Text style={[styles.listTitle, { color: palette.text }]}>Top Permitted Domains</Text>
          <Text style={[styles.hintText, { color: palette.textSubtle }]}>Tap to block</Text>
        </View>
        {snapshot.topPermitted.length === 0 ? (
          <Text style={[styles.emptyText, { color: palette.textSubtle }]}>No permitted queries recorded yet.</Text>
        ) : (
          snapshot.topPermitted.map((item) => (
            <Pressable
              key={item.domain}
              onPress={() => dispatch(setSheetDomain(item.domain))}
              style={[styles.listRow, { borderTopColor: palette.border }]}
            >
              <Text style={[styles.domainText, { color: palette.text }]} numberOfLines={1}>
                {item.domain}
              </Text>
              <View style={styles.rowRight}>
                <Text style={[styles.countText, { color: palette.emerald }]}>{formatNumber(item.count)}</Text>
                <Ionicons name="add-circle-outline" size={16} color={palette.textSubtle} />
              </View>
            </Pressable>
          ))
        )}
      </View>

      {/* Top Clients */}
      <View style={[styles.listCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.listTitle, { color: palette.text }]}>Top Network Clients</Text>
        {snapshot.topClients.length === 0 ? (
          <Text style={[styles.emptyText, { color: palette.textSubtle }]}>No client breakdown returned.</Text>
        ) : (
          snapshot.topClients.map((client) => (
            <View key={client.ip} style={[styles.listRow, { borderTopColor: palette.border }]}>
              <View style={styles.clientWrap}>
                <Text style={[styles.clientName, { color: palette.text }]} numberOfLines={1}>
                  {client.name}
                </Text>
                <Text style={[styles.clientIp, { color: palette.textSubtle }]}>{client.ip}</Text>
              </View>
              <Text style={[styles.countText, { color: palette.textMuted }]}>{formatNumber(client.count)}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 14,
    paddingBottom: 28,
  },
  controlCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  controlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  controlTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  controlTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  controlSubtitle: {
    fontSize: 12,
    marginTop: 1,
  },
  controlActions: {
    flexDirection: 'row',
    gap: 8,
  },
  pauseBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  resumeBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiCard: {
    flexBasis: '47%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  kpiMeta: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    marginTop: 6,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  listCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  listHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 8,
  },
  hintText: {
    fontSize: 11,
    marginBottom: 8,
  },
  listRow: {
    minHeight: 44,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
  },
  domainText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  countText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  clientWrap: {
    flex: 1,
  },
  clientName: {
    fontSize: 13,
    fontWeight: '600',
  },
  clientIp: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  emptyText: {
    fontSize: 13,
    paddingVertical: 8,
  },
});
