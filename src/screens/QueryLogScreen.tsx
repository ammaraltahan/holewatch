import React, { useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { QueryStatus } from '../components/QueryStatus';
import { useServerQueryOptions } from '../hooks/useServerQueryOptions';
import { RECENT_QUERIES_LENGTH, useServerHooks } from '../servers';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { useAppDispatch, useAppSelector } from '../store';
import { selectIsLivePolling, setSheetDomain, toggleLivePolling } from '../store/piholeSlice';
import type { AppPalette } from '../theme/colors';
import type { QueryLogEntry, QueryOutcome } from '../types/models';
import { filterQueries, formatRelativeTime } from '../utils/piholeRules';

interface QueryLogScreenProps {
  palette: AppPalette;
}

const STATUS_TABS: Array<{ key: 'all' | QueryOutcome; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'permitted', label: 'Allowed' },
  { key: 'cached', label: 'Cached' },
];

export function QueryLogScreen({ palette }: QueryLogScreenProps) {
  const dispatch = useAppDispatch();
  const isLivePolling = useAppSelector(selectIsLivePolling);
  const { useGetQueriesQuery } = useServerHooks();
  const queriesQuery = useGetQueriesQuery({ length: RECENT_QUERIES_LENGTH }, useServerQueryOptions());
  const { refreshing, onRefresh } = usePullToRefresh([queriesQuery.refetch]);
  const queries = queriesQuery.data;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | QueryOutcome>('all');

  const filtered = useMemo(
    () => filterQueries(queries ?? [], { search, status: statusFilter }),
    [queries, search, statusFilter]
  );

  if (!queries) {
    return (
      <QueryStatus
        palette={palette}
        isLoading={queriesQuery.isLoading}
        error={queriesQuery.error}
        onRetry={queriesQuery.refetch}
      />
    );
  }

  const renderItem = ({ item }: { item: QueryLogEntry }) => {
    const statusColor =
      item.status === 'blocked'
        ? palette.crimson
        : item.status === 'cached'
        ? palette.amber
        : palette.emerald;
    const statusBg =
      item.status === 'blocked'
        ? palette.crimsonBg
        : item.status === 'cached'
        ? palette.amberBg
        : palette.emeraldBg;

    return (
      <View style={[styles.rowCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.rowMain}>
          <View style={styles.rowTop}>
            <Text style={[styles.domainText, { color: palette.text }]} numberOfLines={1}>
              {item.domain}
            </Text>
            <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
              <Text style={[styles.statusText, { color: statusColor }]}>{item.status.toUpperCase()}</Text>
            </View>
          </View>

          <Text style={[styles.metaText, { color: palette.textSubtle }]} numberOfLines={1}>
            {item.clientName} ({item.clientIp}) • {item.queryType} • {item.replyTimeMs}ms •{' '}
            {formatRelativeTime(item.timestamp)}
          </Text>
          <Text style={[styles.detailText, { color: palette.textMuted }]} numberOfLines={1}>
            {item.statusDetail}
          </Text>
        </View>

        <Pressable
          onPress={() => dispatch(setSheetDomain(item.domain))}
          style={[styles.ruleBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
          accessibilityLabel={`Create rule for ${item.domain}`}
        >
          <Ionicons name="shield-outline" size={16} color={palette.text} />
          <Text style={[styles.ruleBtnText, { color: palette.text }]}>Rule</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={styles.wrapper}>
      <View style={[styles.toolbar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
            <Ionicons name="search" size={16} color={palette.textSubtle} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search domain or client IP..."
              placeholderTextColor={palette.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.searchInput, { color: palette.text }]}
            />
          </View>
          <Pressable
            onPress={() => dispatch(toggleLivePolling())}
            style={[
              styles.pollBtn,
              {
                borderColor: isLivePolling ? palette.emeraldBorder : palette.border,
                backgroundColor: isLivePolling ? palette.emeraldBg : palette.surfaceAlt,
              },
            ]}
          >
            <Ionicons
              name={isLivePolling ? 'pause' : 'play'}
              size={15}
              color={isLivePolling ? palette.emerald : palette.textMuted}
            />
            <Text style={[styles.pollText, { color: isLivePolling ? palette.emerald : palette.textMuted }]}>
              {isLivePolling ? 'Live' : 'Paused'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setStatusFilter(tab.key)}
                style={[
                  styles.filterTab,
                  {
                    backgroundColor: active ? palette.primaryBtn : palette.surfaceAlt,
                    borderColor: active ? palette.primaryBtn : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterTabText,
                    { color: active ? palette.primaryBtnText : palette.textMuted },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>No matching DNS queries</Text>
            <Text style={[styles.emptySub, { color: palette.textSubtle }]}>
              Adjust your search text or status filter.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
  },
  toolbar: {
    padding: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  pollBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pollText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterTab: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 24,
  },
  rowCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowMain: {
    flex: 1,
    gap: 3,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  domainText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  metaText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  detailText: {
    fontSize: 11,
  },
  ruleBtn: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ruleBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyWrap: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 13,
  },
});
