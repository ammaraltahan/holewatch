import React, { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppDispatch, useAppSelector } from '../store';
import { useAddRuleMutation, useDeleteRuleMutation, useToggleRuleMutation } from '../store/piholeApi';
import { setActionBanner } from '../store/piholeSlice';
import type { AppPalette } from '../theme/colors';
import type { DomainRule, RuleKind, RuleType } from '../types/pihole';
import { evaluateDomainAgainstRules, validateDomainInput } from '../utils/piholeRules';

interface RulesScreenProps {
  rules: DomainRule[];
  palette: AppPalette;
}

const REGEX_PRESETS: Array<{ label: string; pattern: string; comment: string }> = [
  { label: 'Ad prefixes', pattern: '^ad[sx]?[0-9]*\\.', comment: 'Block ad/ads/adx subdomains' },
  { label: 'Telemetry', pattern: '(^|\\.)telemetry\\.', comment: 'Block telemetry subdomains' },
  { label: 'DoubleClick', pattern: 'doubleclick\\.net$', comment: 'Block doubleclick domain tree' },
];

type RuleFilter = 'all' | 'deny-exact' | 'deny-regex' | 'allow';

export function RulesScreen({ rules, palette }: RulesScreenProps) {
  const dispatch = useAppDispatch();
  const profile = useAppSelector((s) => s.piholeUi.profile);

  const [addRule, { isLoading: isAdding }] = useAddRuleMutation();
  const [toggleRule] = useToggleRuleMutation();
  const [deleteRule] = useDeleteRuleMutation();

  const [type, setType] = useState<RuleType>('deny');
  const [kind, setKind] = useState<RuleKind>('exact');
  const [domainInput, setDomainInput] = useState('');
  const [commentInput, setCommentInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [probeDomain, setProbeDomain] = useState('');
  const [filter, setFilter] = useState<RuleFilter>('all');

  const validation = useMemo(() => validateDomainInput(domainInput, kind), [domainInput, kind]);
  const evaluation = useMemo(() => {
    const clean = probeDomain.trim();
    if (!clean) return null;
    return evaluateDomainAgainstRules(clean, rules);
  }, [probeDomain, rules]);

  const filteredRules = useMemo(() => {
    return rules.filter((r) => {
      if (filter === 'deny-exact') return r.type === 'deny' && r.kind === 'exact';
      if (filter === 'deny-regex') return r.type === 'deny' && r.kind === 'regex';
      if (filter === 'allow') return r.type === 'allow';
      return true;
    });
  }, [rules, filter]);

  const handleAddRule = async () => {
    if (!validation.valid) {
      setFormError(validation.error ?? 'Check your domain or regex pattern.');
      return;
    }

    try {
      await addRule({
        profile,
        domain: validation.normalized,
        type,
        kind,
        comment: commentInput.trim(),
      }).unwrap();
      dispatch(
        setActionBanner(
          `Added ${type === 'deny' ? 'Deny' : 'Allow'} (${kind === 'regex' ? 'Regex' : 'Literal'}): ${
            validation.normalized
          }`
        )
      );
      setDomainInput('');
      setCommentInput('');
      setFormError(null);
    } catch (err) {
      setFormError(typeof err === 'string' ? err : 'Failed to create rule.');
    }
  };

  const handleToggle = async (rule: DomainRule, enabled: boolean) => {
    try {
      await toggleRule({ profile, id: rule.id, enabled }).unwrap();
    } catch (err) {
      dispatch(setActionBanner(typeof err === 'string' ? err : 'Could not toggle rule.'));
    }
  };

  const handleDelete = async (rule: DomainRule) => {
    try {
      await deleteRule({ profile, rule }).unwrap();
      dispatch(setActionBanner(`Removed rule: ${rule.domain}`));
    } catch (err) {
      dispatch(setActionBanner(typeof err === 'string' ? err : 'Could not delete rule.'));
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Create Rule Card */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.text }]}>Add Literal or Regex Rule</Text>

        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => setType('deny')}
            style={[
              styles.segmentBtn,
              {
                borderColor: type === 'deny' ? palette.crimsonBorder : palette.border,
                backgroundColor: type === 'deny' ? palette.crimsonBg : palette.surfaceAlt,
              },
            ]}
          >
            <Text style={[styles.segmentText, { color: type === 'deny' ? palette.crimson : palette.textMuted }]}>
              Block (Deny)
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setType('allow')}
            style={[
              styles.segmentBtn,
              {
                borderColor: type === 'allow' ? palette.emeraldBorder : palette.border,
                backgroundColor: type === 'allow' ? palette.emeraldBg : palette.surfaceAlt,
              },
            ]}
          >
            <Text style={[styles.segmentText, { color: type === 'allow' ? palette.emerald : palette.textMuted }]}>
              Allow (Whitelist)
            </Text>
          </Pressable>
        </View>

        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => {
              setKind('exact');
              setFormError(null);
            }}
            style={[
              styles.segmentBtn,
              {
                borderColor: kind === 'exact' ? palette.text : palette.border,
                backgroundColor: kind === 'exact' ? palette.surface : palette.surfaceAlt,
              },
            ]}
          >
            <Text style={[styles.segmentText, { color: kind === 'exact' ? palette.text : palette.textMuted }]}>
              Literal Domain
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setKind('regex');
              setFormError(null);
            }}
            style={[
              styles.segmentBtn,
              {
                borderColor: kind === 'regex' ? palette.text : palette.border,
                backgroundColor: kind === 'regex' ? palette.surface : palette.surfaceAlt,
              },
            ]}
          >
            <Text style={[styles.segmentText, { color: kind === 'regex' ? palette.text : palette.textMuted }]}>
              Regex Pattern
            </Text>
          </Pressable>
        </View>

        {kind === 'regex' && (
          <View style={styles.presetRow}>
            {REGEX_PRESETS.map((preset) => (
              <Pressable
                key={preset.label}
                onPress={() => {
                  setDomainInput(preset.pattern);
                  setCommentInput(preset.comment);
                  setFormError(null);
                }}
                style={[styles.presetBtn, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}
              >
                <Text style={[styles.presetText, { color: palette.textMuted }]}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <TextInput
          value={domainInput}
          onChangeText={(val) => {
            setDomainInput(val);
            setFormError(null);
          }}
          placeholder={kind === 'regex' ? '^telemetry(-v[0-9]+)?\\.' : 'tracker.example.com'}
          placeholderTextColor={palette.textSubtle}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            styles.monoInput,
            {
              color: palette.text,
              backgroundColor: palette.surfaceAlt,
              borderColor: validation.valid || !domainInput ? palette.border : palette.crimson,
            },
          ]}
        />

        <TextInput
          value={commentInput}
          onChangeText={setCommentInput}
          placeholder="Optional note (e.g. Smart TV telemetry)"
          placeholderTextColor={palette.textSubtle}
          style={[
            styles.input,
            { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
          ]}
        />

        {(formError || (!validation.valid && domainInput.length > 0)) && (
          <Text style={[styles.errorText, { color: palette.crimson }]}>{formError || validation.error}</Text>
        )}

        <Pressable
          onPress={handleAddRule}
          disabled={isAdding}
          style={[
            styles.submitBtn,
            { backgroundColor: type === 'deny' ? palette.crimson : palette.emerald, opacity: isAdding ? 0.65 : 1 },
          ]}
        >
          <Text style={styles.submitText}>
            {isAdding ? 'Saving Rule...' : type === 'deny' ? 'Add Block Rule' : 'Add Allow Rule'}
          </Text>
        </Pressable>
      </View>

      {/* Rule Match Tester */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.cardTitle, { color: palette.text }]}>Rule Match Tester</Text>
        <TextInput
          value={probeDomain}
          onChangeText={setProbeDomain}
          placeholder="Test a domain (e.g. ads3.network.io)"
          placeholderTextColor={palette.textSubtle}
          autoCapitalize="none"
          autoCorrect={false}
          style={[
            styles.input,
            styles.monoInput,
            { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
          ]}
        />
        {evaluation && (
          <View style={[styles.evalRow, { borderTopColor: palette.border }]}>
            <Text
              style={[
                styles.evalOutcome,
                { color: evaluation.outcome === 'blocked' ? palette.crimson : palette.emerald },
              ]}
            >
              {evaluation.outcome === 'blocked' ? 'BLOCKED' : 'PERMITTED'}
            </Text>
            <Text style={[styles.evalReason, { color: palette.textMuted }]}>{evaluation.reason}</Text>
          </View>
        )}
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        {[
          { key: 'all', label: `All (${rules.length})` },
          { key: 'deny-exact', label: 'Literal' },
          { key: 'deny-regex', label: 'Regex' },
          { key: 'allow', label: 'Allow' },
        ].map((tab) => {
          const active = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setFilter(tab.key as RuleFilter)}
              style={[
                styles.filterTab,
                {
                  backgroundColor: active ? palette.primaryBtn : palette.surface,
                  borderColor: active ? palette.primaryBtn : palette.border,
                },
              ]}
            >
              <Text style={[styles.filterText, { color: active ? palette.primaryBtnText : palette.textMuted }]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Active Rules List */}
      <View style={styles.rulesList}>
        {filteredRules.length === 0 ? (
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.emptyText, { color: palette.textSubtle }]}>No rules match this filter.</Text>
          </View>
        ) : (
          filteredRules.map((rule) => (
            <View
              key={rule.id}
              style={[
                styles.ruleCard,
                { backgroundColor: palette.surface, borderColor: palette.border, opacity: rule.enabled ? 1 : 0.6 },
              ]}
            >
              <View style={styles.ruleBody}>
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.badge,
                      { backgroundColor: rule.type === 'deny' ? palette.crimsonBg : palette.emeraldBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: rule.type === 'deny' ? palette.crimson : palette.emerald },
                      ]}
                    >
                      {rule.type.toUpperCase()}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: palette.surfaceAlt }]}>
                    <Text style={[styles.badgeText, { color: palette.textMuted }]}>
                      {rule.kind === 'regex' ? 'REGEX' : 'LITERAL'}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.rulePattern, { color: palette.text }]} selectable>
                  {rule.domain}
                </Text>
                {!!rule.comment && (
                  <Text style={[styles.ruleComment, { color: palette.textSubtle }]}>{rule.comment}</Text>
                )}
              </View>

              <View style={styles.ruleControls}>
                {profile.mode === 'sandbox' && (
                  <Switch
                    value={rule.enabled}
                    onValueChange={(val) => handleToggle(rule, val)}
                    trackColor={{ false: palette.border, true: palette.emerald }}
                  />
                )}
                <Pressable
                  onPress={() => handleDelete(rule)}
                  style={[styles.deleteBtn, { borderColor: palette.crimsonBorder, backgroundColor: palette.crimsonBg }]}
                  accessibilityLabel={`Delete rule ${rule.domain}`}
                >
                  <Ionicons name="trash-outline" size={18} color={palette.crimson} />
                </Pressable>
              </View>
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
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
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
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetBtn: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 8,
    justifyContent: 'center',
  },
  presetText: {
    fontSize: 12,
    fontWeight: '600',
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  monoInput: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    minHeight: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  evalRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 2,
  },
  evalOutcome: {
    fontSize: 12,
    fontWeight: '800',
  },
  evalReason: {
    fontSize: 12,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterTab: {
    flex: 1,
    minHeight: 40,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  rulesList: {
    gap: 10,
  },
  ruleCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ruleBody: {
    flex: 1,
    gap: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  rulePattern: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  ruleComment: {
    fontSize: 12,
  },
  ruleControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deleteBtn: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 13,
  },
});
