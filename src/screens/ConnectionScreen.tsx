import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useAppDispatch, useAppSelector } from '../store';
import { useTestConnectionMutation } from '../store/piholeApi';
import {
  DEFAULT_PROFILE,
  deleteProfile,
  newProfileId,
  saveProfile,
  selectProfile,
  setActionBanner,
  THEME_STORAGE_KEY,
  toggleTheme,
} from '../store/piholeSlice';
import type { AppPalette } from '../theme/colors';
import type { ConnectionMode, PiHoleApiVersion, SavedProfile } from '../types/pihole';
import { validateConnectionUrl } from '../utils/piholeRules';

interface ConnectionScreenProps {
  palette: AppPalette;
}

const POLL_OPTIONS = [2000, 3000, 5000, 10000];

export function ConnectionScreen({ palette }: ConnectionScreenProps) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector((s) => s.piholeUi.profile);
  const profiles = useAppSelector((s) => s.piholeUi.profiles);
  const activeProfileId = useAppSelector((s) => s.piholeUi.activeProfileId);
  const theme = useAppSelector((s) => s.piholeUi.theme);
  const [testConnection, { isLoading: isTesting }] = useTestConnectionMutation();

  const [mode, setMode] = useState<ConnectionMode>(profile.mode);
  const [label, setLabel] = useState(profile.label);
  const [baseUrl, setBaseUrl] = useState(profile.baseUrl);
  const [apiVersion, setApiVersion] = useState<PiHoleApiVersion>(profile.apiVersion);
  const [tokenOrPassword, setTokenOrPassword] = useState(profile.tokenOrPassword);
  const [pollIntervalMs, setPollIntervalMs] = useState(profile.pollIntervalMs);
  // Id of the saved profile being edited; null means "new server".
  const [editingId, setEditingId] = useState<string | null>(profile.id);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadIntoForm = (p: SavedProfile) => {
    setEditingId(p.id);
    setMode(p.mode);
    setLabel(p.label);
    setBaseUrl(p.baseUrl);
    setApiVersion(p.apiVersion);
    setTokenOrPassword(p.tokenOrPassword);
    setPollIntervalMs(p.pollIntervalMs);
  };

  // Follow the active profile whenever it changes (switch, save, delete).
  useEffect(() => {
    loadIntoForm(profile);
  }, [profile]);

  const handleNewServer = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setEditingId(null);
    setMode('remote');
    setLabel('');
    setBaseUrl('');
    setApiVersion('v6');
    setTokenOrPassword('');
    setPollIntervalMs(DEFAULT_PROFILE.pollIntervalMs);
  };

  const handleSelect = (p: SavedProfile) => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (p.id === activeProfileId) {
      loadIntoForm(p);
      return;
    }
    dispatch(selectProfile(p.id));
    dispatch(setActionBanner(`Switched to ${p.mode === 'sandbox' ? 'Local Sandbox' : p.label}`));
  };

  const handleDelete = (p: SavedProfile) => {
    if (profiles.length <= 1) {
      setErrorMsg('At least one server profile is required.');
      return;
    }
    Alert.alert('Delete server?', `Remove "${p.label}" from saved servers?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          dispatch(deleteProfile(p.id));
          setStatusMsg(`Deleted "${p.label}".`);
        },
      },
    ]);
  };

  const buildCandidateProfile = (): SavedProfile | null => {
    const id = editingId ?? newProfileId();
    if (mode === 'remote') {
      const checked = validateConnectionUrl(baseUrl);
      if (!checked.valid) {
        setErrorMsg(checked.error ?? 'Enter a valid Pi-hole URL.');
        return null;
      }
      return {
        id,
        mode,
        label: label.trim() || 'Remote Pi-hole',
        baseUrl: checked.normalized,
        apiVersion,
        tokenOrPassword,
        pollIntervalMs,
      };
    }

    return {
      id,
      mode: 'sandbox',
      label: label.trim() || DEFAULT_PROFILE.label,
      baseUrl: '',
      apiVersion,
      tokenOrPassword: '',
      pollIntervalMs,
    };
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const candidate = buildCandidateProfile();
    if (!candidate) return;

    const isNew = editingId === null;
    dispatch(saveProfile(candidate));
    dispatch(setActionBanner(`Active target: ${candidate.mode === 'sandbox' ? 'Local Sandbox' : candidate.baseUrl}`));
    setStatusMsg(isNew ? 'Server added.' : 'Connection profile saved.');
  };

  const handleTest = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const candidate = buildCandidateProfile();
    if (!candidate) return;

    try {
      const snap = await testConnection(candidate).unwrap();
      setStatusMsg(
        `Connected (${snap.summary.totalQueries} queries, ${snap.summary.percentBlocked}% blocked)`
      );
    } catch (err) {
      setErrorMsg(typeof err === 'string' ? err : 'Unable to reach Pi-hole server.');
    }
  };

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    dispatch(toggleTheme());
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage failures
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardTitle, { color: palette.text }]}>Saved Servers</Text>
          <Pressable
            onPress={handleNewServer}
            hitSlop={8}
            style={[styles.addBtn, { borderColor: palette.emeraldBorder, backgroundColor: palette.emeraldBg }]}
          >
            <Ionicons name="add" size={16} color={palette.emerald} />
            <Text style={[styles.addBtnText, { color: palette.emerald }]}>Add server</Text>
          </Pressable>
        </View>
        {profiles.map((p) => {
          const isActive = p.id === activeProfileId;
          const isEditing = p.id === editingId;
          return (
            <View
              key={p.id}
              style={[
                styles.serverRow,
                {
                  borderColor: isEditing ? palette.emeraldBorder : palette.border,
                  backgroundColor: isActive ? palette.emeraldBg : palette.surfaceAlt,
                },
              ]}
            >
              <Pressable onPress={() => handleSelect(p)} style={styles.serverMain}>
                <Ionicons
                  name={isActive ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={isActive ? palette.emerald : palette.textSubtle}
                />
                <View style={styles.serverText}>
                  <Text style={[styles.serverLabel, { color: palette.text }]} numberOfLines={1}>
                    {p.label}
                  </Text>
                  <Text style={[styles.serverSub, { color: palette.textSubtle }]} numberOfLines={1}>
                    {p.mode === 'sandbox' ? 'Local Sandbox' : `${p.baseUrl} · ${p.apiVersion}`}
                  </Text>
                </View>
              </Pressable>
              <Pressable onPress={() => handleDelete(p)} hitSlop={8} style={styles.iconBtn}>
                <Ionicons name="trash-outline" size={18} color={palette.crimson} />
              </Pressable>
            </View>
          );
        })}
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.text }]}>
          {editingId === null ? 'New Server' : 'Edit Server'}
        </Text>
        <Text style={[styles.cardSub, { color: palette.textSubtle }]}>
          Connect directly from your phone over LAN / Tailscale HTTP(S), or test in Sandbox mode.
        </Text>

        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => {
              setMode('sandbox');
              setErrorMsg(null);
            }}
            style={[
              styles.segmentBtn,
              {
                borderColor: mode === 'sandbox' ? palette.emeraldBorder : palette.border,
                backgroundColor: mode === 'sandbox' ? palette.emeraldBg : palette.surfaceAlt,
              },
            ]}
          >
            <Text style={[styles.segmentText, { color: mode === 'sandbox' ? palette.emerald : palette.textMuted }]}>
              Local Sandbox
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setMode('remote');
              setErrorMsg(null);
            }}
            style={[
              styles.segmentBtn,
              {
                borderColor: mode === 'remote' ? palette.emeraldBorder : palette.border,
                backgroundColor: mode === 'remote' ? palette.emeraldBg : palette.surfaceAlt,
              },
            ]}
          >
            <Text style={[styles.segmentText, { color: mode === 'remote' ? palette.emerald : palette.textMuted }]}>
              Remote Pi-hole
            </Text>
          </Pressable>
        </View>

        <Text style={[styles.label, { color: palette.textMuted }]}>Display Label</Text>
        <TextInput
          value={label}
          onChangeText={setLabel}
          placeholder="Home Network Pi-hole"
          placeholderTextColor={palette.textSubtle}
          style={[
            styles.input,
            { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
          ]}
        />

        {mode === 'remote' && (
          <>
            <Text style={[styles.label, { color: palette.textMuted }]}>Pi-hole API Version</Text>
            <View style={styles.segmentRow}>
              {(['v6', 'v5'] as PiHoleApiVersion[]).map((ver) => (
                <Pressable
                  key={ver}
                  onPress={() => setApiVersion(ver)}
                  style={[
                    styles.segmentBtn,
                    {
                      borderColor: apiVersion === ver ? palette.text : palette.border,
                      backgroundColor: apiVersion === ver ? palette.surface : palette.surfaceAlt,
                    },
                  ]}
                >
                  <Text style={[styles.segmentText, { color: apiVersion === ver ? palette.text : palette.textMuted }]}>
                    {ver === 'v6' ? 'Pi-hole v6 (/api)' : 'Pi-hole v5 (/admin/api.php)'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { color: palette.textMuted }]}>Server Base URL</Text>
            <TextInput
              value={baseUrl}
              onChangeText={setBaseUrl}
              placeholder="http://192.168.1.10 or http://pi.hole"
              placeholderTextColor={palette.textSubtle}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[
                styles.input,
                { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
              ]}
            />

            <Text style={[styles.label, { color: palette.textMuted }]}>
              {apiVersion === 'v6' ? 'App Password / Web Password' : 'API Token'}
            </Text>
            <TextInput
              value={tokenOrPassword}
              onChangeText={setTokenOrPassword}
              placeholder={apiVersion === 'v6' ? 'Pi-hole v6 password' : 'Pi-hole v5 API token'}
              placeholderTextColor={palette.textSubtle}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.input,
                { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
              ]}
            />
          </>
        )}

        <Text style={[styles.label, { color: palette.textMuted }]}>Live Polling Interval</Text>
        <View style={styles.pollRow}>
          {POLL_OPTIONS.map((ms) => {
            const active = pollIntervalMs === ms;
            return (
              <Pressable
                key={ms}
                onPress={() => setPollIntervalMs(ms)}
                style={[
                  styles.pollBtn,
                  {
                    backgroundColor: active ? palette.primaryBtn : palette.surfaceAlt,
                    borderColor: active ? palette.primaryBtn : palette.border,
                  },
                ]}
              >
                <Text style={[styles.pollText, { color: active ? palette.primaryBtnText : palette.textMuted }]}>
                  {ms / 1000}s
                </Text>
              </Pressable>
            );
          })}
        </View>

        {errorMsg && <Text style={[styles.errorText, { color: palette.crimson }]}>{errorMsg}</Text>}
        {statusMsg && <Text style={[styles.successText, { color: palette.emerald }]}>{statusMsg}</Text>}

        <View style={styles.actionRow}>
          <Pressable
            onPress={handleTest}
            disabled={isTesting}
            style={[styles.secondaryBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
          >
            <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
              {isTesting ? 'Testing...' : 'Test Connection'}
            </Text>
          </Pressable>
          <Pressable onPress={handleSave} style={[styles.primaryBtn, { backgroundColor: palette.emerald }]}>
            <Text style={styles.primaryBtnText}>{editingId === null ? 'Add & Connect' : 'Save Profile'}</Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.text }]}>Appearance</Text>
        <Pressable
          onPress={handleToggleTheme}
          style={[styles.themeRow, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
        >
          <View style={styles.themeLeft}>
            <Ionicons name={theme === 'dark' ? 'moon' : 'sunny'} size={18} color={palette.text} />
            <Text style={[styles.themeLabel, { color: palette.text }]}>
              {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
            </Text>
          </View>
          <Text style={[styles.themeSwitch, { color: palette.emerald }]}>Switch</Text>
        </Pressable>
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
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addBtn: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  serverRow: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  serverMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  serverText: {
    flex: 1,
  },
  serverLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  serverSub: {
    fontSize: 11,
  },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 12,
    lineHeight: 17,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '700',
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  pollRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pollBtn: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pollText: {
    fontSize: 13,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  successText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  themeRow: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  themeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  themeLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  themeSwitch: {
    fontSize: 13,
    fontWeight: '700',
  },
});
