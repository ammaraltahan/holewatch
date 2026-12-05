import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { RuleModal } from './src/components/RuleModal';
import { ConnectionScreen } from './src/screens/ConnectionScreen';
import { OverviewScreen } from './src/screens/OverviewScreen';
import { QueryLogScreen } from './src/screens/QueryLogScreen';
import { RulesScreen } from './src/screens/RulesScreen';
import { deleteProfileSecret, getProfileSecret, setProfileSecret } from './src/services/secretStore';
import { store, useAppDispatch, useAppSelector } from './src/store';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useGetSnapshotQuery, useSetBlockingMutation } from './src/store/piholeApi';
import {
  hydrateState,
  LEGACY_PROFILE_STORAGE_KEY,
  MobileTab,
  newProfileId,
  type PersistedProfiles,
  PROFILES_STORAGE_KEY,
  setActionBanner,
  setActiveTab,
  THEME_STORAGE_KEY,
} from './src/store/piholeSlice';
import { DARK_PALETTE, LIGHT_PALETTE } from './src/theme/colors';
import type { ConnectionProfile, SavedProfile } from './src/types/pihole';

const TABS: Array<{
  key: MobileTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'overview', label: 'Overview', icon: 'pulse-outline', activeIcon: 'pulse' },
  { key: 'queries', label: 'Queries', icon: 'list-outline', activeIcon: 'list' },
  { key: 'rules', label: 'Rules', icon: 'shield-half-outline', activeIcon: 'shield-half' },
  { key: 'connection', label: 'Connect', icon: 'settings-outline', activeIcon: 'settings' },
];

function HoleWatchShell() {
  
  const dispatch = useAppDispatch();
  const activeTab = useAppSelector((s) => s.piholeUi.activeTab);
  const profile = useAppSelector((s) => s.piholeUi.profile);
  const theme = useAppSelector((s) => s.piholeUi.theme);
  const isLivePolling = useAppSelector((s) => s.piholeUi.isLivePolling);
  const actionBanner = useAppSelector((s) => s.piholeUi.actionBanner);
  const hydrated = useAppSelector((s) => s.piholeUi.hydrated);

  const palette = theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;

  const profiles = useAppSelector((s) => s.piholeUi.profiles);
  const activeProfileId = useAppSelector((s) => s.piholeUi.activeProfileId);
  // Secrets as last written to secure storage, keyed by profile id.
  const persistedSecrets = useRef<Map<string, string> | null>(null);
  const hadLegacyProfile = useRef(false);
  // Serializes storage writes so an older save can never land after a newer one.
  const persistQueue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let mounted = true;
    Promise.all([
      AsyncStorage.getItem(PROFILES_STORAGE_KEY).catch(() => null),
      AsyncStorage.getItem(LEGACY_PROFILE_STORAGE_KEY).catch(() => null),
      AsyncStorage.getItem(THEME_STORAGE_KEY).catch(() => null),
    ]).then(async ([rawProfiles, rawLegacy, rawTheme]) => {
      if (!mounted) return;
      hadLegacyProfile.current = rawLegacy !== null;
      let saved: SavedProfile[] | undefined;
      let activeId: string | undefined;
      if (rawProfiles) {
        try {
          const parsed = JSON.parse(rawProfiles) as PersistedProfiles;
          if (Array.isArray(parsed.profiles)) {
            saved = parsed.profiles;
            activeId = parsed.activeProfileId ?? undefined;
          }
        } catch {
          saved = undefined;
        }
      } else if (rawLegacy) {
        // Migrate the old single-profile format into the saved list.
        try {
          const legacy = JSON.parse(rawLegacy) as ConnectionProfile;
          const migrated: SavedProfile = { ...legacy, id: newProfileId() };
          saved = [migrated];
          activeId = migrated.id;
        } catch {
          saved = undefined;
        }
      }

      // Passwords live in secure storage, not in the AsyncStorage JSON. A
      // profile that still carries a plaintext password (older app versions)
      // is left out of `known`, so the persist effect below moves it into
      // secure storage and rewrites the JSON without it.
      const known = new Map<string, string>();
      if (saved) {
        saved = await Promise.all(
          saved.map(async (p) => {
            if (p.tokenOrPassword) return p;
            const secret = await getProfileSecret(p.id);
            known.set(p.id, secret);
            return { ...p, tokenOrPassword: secret };
          })
        );
      }
      if (!mounted) return;
      persistedSecrets.current = known;

      dispatch(
        hydrateState({
          profiles: saved,
          activeProfileId: activeId,
          theme: rawTheme === 'dark' || rawTheme === 'light' ? rawTheme : undefined,
        })
      );
    });
    return () => {
      mounted = false;
    };
  }, [dispatch]);

  // Persist the saved servers whenever the list or the active one changes.
  // Passwords go to secure storage; the AsyncStorage JSON never holds them.
  useEffect(() => {
    if (!hydrated || !persistedSecrets.current) return;
    const previous = persistedSecrets.current;
    const next = new Map(profiles.map((p) => [p.id, p.tokenOrPassword] as const));
    persistedSecrets.current = next;

    const persist = async () => {
      for (const [id, secret] of next) {
        if (previous.get(id) !== secret) {
          await setProfileSecret(id, secret).catch(() => {
            // ignore storage failures; the user can re-enter the password
          });
        }
      }
      for (const id of previous.keys()) {
        if (!next.has(id)) await deleteProfileSecret(id);
      }
      const payload: PersistedProfiles = {
        profiles: profiles.map((p) => ({ ...p, tokenOrPassword: '' })),
        activeProfileId,
      };
      await AsyncStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(payload));
      if (hadLegacyProfile.current) {
        // The v1 key stored the password in plain text; it has been migrated.
        await AsyncStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
        hadLegacyProfile.current = false;
      }
    };
    persistQueue.current = persistQueue.current.then(persist).catch(() => {
      // ignore storage failures
    });
  }, [hydrated, profiles, activeProfileId]);

  useEffect(() => {
    if (!actionBanner) return;
    const timer = setTimeout(() => dispatch(setActionBanner(null)), 3600);
    return () => clearTimeout(timer);
  }, [actionBanner, dispatch]);

  const {
    data: snapshot,
    error: queryError,
    isLoading,
    isFetching,
    refetch,
  } = useGetSnapshotQuery(hydrated && profile ? profile : skipToken, {
    pollingInterval: isLivePolling && profile ? profile.pollIntervalMs : 0,
    refetchOnFocus: true,
    refetchOnReconnect: true,
  });

  const [setBlocking, { isLoading: isTogglingBlocking }] = useSetBlockingMutation();
  const isBlockingEnabled = snapshot?.summary.blocking.enabled ?? true;

  const handleQuickToggleBlocking = async () => {
    if (!profile) return;
    try {
      await setBlocking({
        profile,
        enabled: !isBlockingEnabled,
        timerSeconds: null,
      }).unwrap();
      dispatch(setActionBanner(!isBlockingEnabled ? 'DNS blocking enabled' : 'DNS blocking paused'));
    } catch (err) {
      dispatch(setActionBanner(typeof err === 'string' ? err : 'Failed to toggle blocking'));
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.bg }]} edges={['top', 'bottom']}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />

      {/* Top Header */}
      <View style={[styles.header, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}>
        <View style={styles.brandRow}>
          <View style={[styles.logoBox, { backgroundColor: palette.emerald }]}>
            <Ionicons name="shield-checkmark" size={18} color="#FFFFFF" />
          </View>
          <View>
            <Text style={[styles.brandTitle, { color: palette.text }]}>HoleWatch</Text>
            <Text style={[styles.brandSub, { color: palette.textSubtle }]} numberOfLines={1}>
              {profile ? profile.label : 'No server configured'}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={handleQuickToggleBlocking}
          disabled={isTogglingBlocking || !snapshot}
          style={[
            styles.shieldChip,
            {
              backgroundColor: isBlockingEnabled ? palette.emeraldBg : palette.crimsonBg,
              borderColor: isBlockingEnabled ? palette.emeraldBorder : palette.crimsonBorder,
            },
          ]}
        >
          <View
            style={[
              styles.dot,
              { backgroundColor: isBlockingEnabled ? palette.emerald : palette.crimson },
            ]}
          />
          <Text
            style={[
              styles.shieldText,
              { color: isBlockingEnabled ? palette.emerald : palette.crimson },
            ]}
          >
            {isBlockingEnabled ? 'Active' : 'Paused'}
          </Text>
        </Pressable>
      </View>

      {/* Main Content */}
      <View style={styles.content}>
        {activeTab === 'connection' ? (
          <ConnectionScreen palette={palette} />
        ) : !profile ? (
          <View style={styles.centerBox}>
            <Ionicons name="server-outline" size={34} color={palette.textSubtle} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>No Pi-hole server yet</Text>
            <Text style={[styles.errorSub, { color: palette.textSubtle }]}>
              Add your Pi-hole's address and password on the Connect tab to start monitoring.
            </Text>
            <View style={styles.errorActions}>
              <Pressable
                onPress={() => dispatch(setActiveTab('connection'))}
                style={[styles.retryBtn, { backgroundColor: palette.emerald }]}
              >
                <Text style={styles.retryText}>Add server</Text>
              </Pressable>
            </View>
          </View>
        ) : !snapshot && isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={palette.emerald} />
            <Text style={[styles.loadingText, { color: palette.textSubtle }]}>Connecting to Pi-hole...</Text>
          </View>
        ) : !snapshot ? (
          <View style={styles.centerBox}>
            <Ionicons name="alert-circle-outline" size={34} color={palette.crimson} />
            <Text style={[styles.errorTitle, { color: palette.text }]}>Unable to load telemetry</Text>
            <Text style={[styles.errorSub, { color: palette.textSubtle }]}>
              {typeof queryError === 'string' ? queryError : 'Verify your Pi-hole server URL and token.'}
            </Text>
            <View style={styles.errorActions}>
              <Pressable onPress={() => refetch()} style={[styles.retryBtn, { backgroundColor: palette.emerald }]}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
              <Pressable
                onPress={() => dispatch(setActiveTab('connection'))}
                style={[styles.settingsBtn, { borderColor: palette.border, backgroundColor: palette.surface }]}
              >
                <Text style={[styles.settingsBtnText, { color: palette.text }]}>Connection</Text>
              </Pressable>
            </View>
          </View>
        ) : activeTab === 'overview' ? (
          <OverviewScreen
            snapshot={snapshot}
            palette={palette}
            refreshing={isFetching && !isLoading}
            onRefresh={refetch}
          />
        ) : activeTab === 'queries' ? (
          <QueryLogScreen
            queries={snapshot.recentQueries}
            palette={palette}
            refreshing={isFetching && !isLoading}
            onRefresh={refetch}
          />
        ) : (
          <RulesScreen rules={snapshot.rules} palette={palette} />
        )}

        {actionBanner && (
          <View style={[styles.toast, { backgroundColor: palette.primaryBtn }]}>
            <Text style={[styles.toastText, { color: palette.primaryBtnText }]} numberOfLines={2}>
              {actionBanner}
            </Text>
          </View>
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={[styles.tabBar, { backgroundColor: palette.tabBarBg, borderTopColor: palette.border }]}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => dispatch(setActiveTab(tab.key))}
              style={styles.tabBtn}
            >
              <Ionicons
                name={active ? tab.activeIcon : tab.icon}
                size={21}
                color={active ? palette.emerald : palette.textSubtle}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: active ? palette.emerald : palette.textSubtle, fontWeight: active ? '700' : '500' },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <RuleModal palette={palette} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <HoleWatchShell />
      </SafeAreaProvider>
    </Provider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    minHeight: 58,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  logoBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  brandSub: {
    fontSize: 11,
  },
  shieldChip: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  shieldText: {
    fontSize: 12,
    fontWeight: '700',
  },
  content: {
    flex: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  loadingText: {
    fontSize: 14,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  errorSub: {
    fontSize: 13,
    textAlign: 'center',
  },
  errorActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  retryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    justifyContent: 'center',
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  settingsBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
  },
  settingsBtnText: {
    fontWeight: '700',
  },
  toast: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 12,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  tabBar: {
    minHeight: 62,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabBtn: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 11,
  },
});
