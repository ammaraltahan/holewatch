import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getErrorMessage } from '../api/errors';
import { useAppDispatch } from '../store';
import { setActiveTab } from '../store/piholeSlice';
import type { AppPalette } from '../theme/colors';

interface QueryStatusProps {
  palette: AppPalette;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  loadingText?: string;
}

/** Full-screen loading or error state for a screen whose main query has no data yet. */
export function QueryStatus({ palette, isLoading, error, onRetry, loadingText }: QueryStatusProps) {
  const dispatch = useAppDispatch();

  if (isLoading || !error) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={palette.emerald} />
        <Text style={[styles.sub, { color: palette.textSubtle }]}>{loadingText ?? 'Connecting to Pi-hole...'}</Text>
      </View>
    );
  }

  return (
    <View style={styles.center}>
      <Ionicons name="alert-circle-outline" size={34} color={palette.crimson} />
      <Text style={[styles.title, { color: palette.text }]}>Unable to load data</Text>
      <Text style={[styles.sub, { color: palette.textSubtle }]}>{getErrorMessage(error)}</Text>
      <View style={styles.actions}>
        <Pressable onPress={onRetry} style={[styles.primaryBtn, { backgroundColor: palette.emerald }]}>
          <Text style={styles.primaryText}>Retry</Text>
        </Pressable>
        <Pressable
          onPress={() => dispatch(setActiveTab('connection'))}
          style={[styles.secondaryBtn, { borderColor: palette.border, backgroundColor: palette.surface }]}
        >
          <Text style={[styles.secondaryText, { color: palette.text }]}>Connection</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  sub: {
    fontSize: 13,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    justifyContent: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  secondaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  secondaryText: {
    fontWeight: '700',
  },
});
