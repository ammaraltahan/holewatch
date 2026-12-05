import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppPalette } from '../theme/colors';
import type { HistoryBucket } from '../types/models';
import { formatNumber } from '../utils/piholeRules';

interface TrafficChartProps {
  history: HistoryBucket[];
  palette: AppPalette;
}

export function TrafficChart({ history, palette }: TrafficChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const visible = useMemo(() => history.slice(-18), [history]);
  const maxTotal = useMemo(() => {
    const peak = visible.reduce((acc, b) => Math.max(acc, b.total), 0);
    return Math.max(peak, 1);
  }, [visible]);

  const activeBucket =
    selectedIndex !== null && visible[selectedIndex]
      ? visible[selectedIndex]
      : visible[visible.length - 1] ?? null;

  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: palette.text }]}>DNS Traffic Over Time</Text>
          <Text style={[styles.subtitle, { color: palette.textSubtle }]}>
            {activeBucket
              ? `${activeBucket.label} • ${formatNumber(activeBucket.total)} total • ${formatNumber(
                  activeBucket.blocked
                )} blocked`
              : 'Tap any interval bar to inspect'}
          </Text>
        </View>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: palette.emerald }]} />
            <Text style={[styles.legendText, { color: palette.textMuted }]}>Permitted</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: palette.crimson }]} />
            <Text style={[styles.legendText, { color: palette.textMuted }]}>Blocked</Text>
          </View>
        </View>
      </View>

      <View style={styles.chartArea}>
        {visible.map((bucket, index) => {
          const permittedHeight = Math.max(2, Math.round((bucket.permitted / maxTotal) * 110));
          const blockedHeight = Math.max(bucket.blocked > 0 ? 2 : 0, Math.round((bucket.blocked / maxTotal) * 110));
          const isSelected = selectedIndex === index;

          return (
            <Pressable
              key={`${bucket.timestamp}-${index}`}
              onPress={() => setSelectedIndex(index)}
              style={styles.barColumn}
              accessibilityLabel={`Interval ${bucket.label}, ${bucket.total} queries, ${bucket.blocked} blocked`}
            >
              <View
                style={[
                  styles.barStack,
                  isSelected && { backgroundColor: palette.surfaceAlt, borderRadius: 4 },
                ]}
              >
                <View style={[styles.barSegment, { height: blockedHeight, backgroundColor: palette.crimson }]} />
                <View style={[styles.barSegment, { height: permittedHeight, backgroundColor: palette.emerald }]} />
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.axisRow, { borderTopColor: palette.border }]}>
        <Text style={[styles.axisText, { color: palette.textSubtle }]}>
          {visible[0]?.label ?? '--:--'}
        </Text>
        <Text style={[styles.axisText, { color: palette.textSubtle }]}>
          {visible[Math.floor(visible.length / 2)]?.label ?? '--:--'}
        </Text>
        <Text style={[styles.axisText, { color: palette.textSubtle }]}>
          {visible[visible.length - 1]?.label ?? '--:--'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  legendRow: {
    flexDirection: 'row',
    gap: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
  chartArea: {
    height: 126,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 4,
    paddingTop: 8,
  },
  barColumn: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barStack: {
    width: '100%',
    maxWidth: 14,
    justifyContent: 'flex-end',
    alignItems: 'stretch',
    paddingHorizontal: 1,
    paddingVertical: 1,
    gap: 1,
  },
  barSegment: {
    width: '100%',
    borderRadius: 2,
  },
  axisRow: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  axisText: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
});
