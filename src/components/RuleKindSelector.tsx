import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppPalette } from '../theme/colors';
import type { RuleKind } from '../types/models';
import { RULE_KIND_LABELS } from '../utils/piholeRules';

interface RuleKindSelectorProps {
  palette: AppPalette;
  /** The kinds the active server supports, in display order. */
  kinds: RuleKind[];
  value: RuleKind;
  onChange: (kind: RuleKind) => void;
}

/** Segmented control for a rule's kind (exact, domain + subdomains, regex). */
export function RuleKindSelector({ palette, kinds, value, onChange }: RuleKindSelectorProps) {
  return (
    <View style={styles.row}>
      {kinds.map((kind) => {
        const active = value === kind;
        return (
          <Pressable
            key={kind}
            onPress={() => onChange(kind)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            style={[
              styles.button,
              {
                borderColor: active ? palette.text : palette.border,
                backgroundColor: active ? palette.surface : palette.surfaceAlt,
              },
            ]}
          >
            <Text
              style={[styles.text, { color: active ? palette.text : palette.textMuted }]}
              numberOfLines={2}
            >
              {RULE_KIND_LABELS[kind].label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});
