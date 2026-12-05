import type { ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps, type TextProps,
} from 'react-native';
import { ApiError } from './api';
import { useCopy } from './strings';

export const color = {
  canvas: '#101712',
  surface: '#17231B',
  elevated: '#203126',
  border: '#354B3B',
  text: '#F0F8F0',
  muted: '#B0C7B7',
  lime: '#B9EE80',
  limeInk: '#17230E',
  danger: '#FFB1A6',
  teal: '#6EDFC0',
  amber: '#F5CA85',
  periwinkle: '#AEBFFF',
};

export function Copy({ style, ...props }: TextProps) {
  const { rtl } = useCopy();
  return <Text {...props} style={[styles.copy, rtl && styles.rtlText, style]} />;
}

export function Panel({ children }: { children: ReactNode }) {
  return <View style={styles.panel}>{children}</View>;
}

export function Heading({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return <Copy accessibilityRole="header" style={[styles.heading, large && styles.large]}>{children}</Copy>;
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const { rtl } = useCopy();
  return (
    <View style={styles.field}>
      <Copy style={styles.fieldLabel}>{label}</Copy>
      <TextInput
        placeholderTextColor={color.muted}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, rtl && styles.rtlText, props.multiline && styles.multiline, style]}
      />
    </View>
  );
}

export function Action({ label, onPress, variant = 'primary', disabled = false }: {
  label: string; onPress(): void; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        variant === 'primary' ? styles.primary : styles.secondary,
        (pressed || disabled) && styles.faded,
      ]}
    >
      <Copy style={[
        styles.actionLabel,
        variant === 'primary' && styles.primaryLabel,
        variant === 'danger' && styles.danger,
      ]}>{label}</Copy>
    </Pressable>
  );
}

export function Options<T extends string>({ values, value, onChange }: {
  values: { value: T; label: string }[]; value: T; onChange(value: T): void;
}) {
  const { rtl } = useCopy();
  return (
    <View accessibilityRole="radiogroup" style={[styles.row, rtl && styles.reverse]}>
      {values.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value} accessibilityRole="radio" accessibilityState={{ checked: active }}
            onPress={() => onChange(option.value)} style={[styles.option, active && styles.selected]}
          >
            <Copy style={[styles.optionLabel, active && styles.primaryLabel]}>{option.label}</Copy>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Message({ text, danger = false }: { text: string; danger?: boolean }) {
  if (!text) return null;
  return <Copy accessibilityLiveRegion="polite" style={danger ? styles.danger : styles.muted}>{text}</Copy>;
}

export function Loading() {
  const { t } = useCopy();
  return <ActivityIndicator accessibilityLabel={t('loading')} color={color.lime} style={styles.loading} />;
}

export function useErrorText() {
  const { t } = useCopy();
  return (value: unknown) => value instanceof ApiError ? value.message : t('unavailable');
}

export const styles = StyleSheet.create({
  copy: { color: color.text, fontSize: 15, lineHeight: 22 },
  rtlText: { textAlign: 'right', writingDirection: 'rtl' },
  panel: {
    backgroundColor: color.surface, borderColor: color.border, borderWidth: 1,
    borderRadius: 22, padding: 18, gap: 14,
  },
  heading: { color: color.text, fontWeight: '700', fontSize: 20, lineHeight: 26 },
  large: { fontSize: 32, lineHeight: 38, letterSpacing: -0.7 },
  field: { gap: 5, minWidth: 0 },
  fieldLabel: { color: color.muted, fontSize: 13, fontWeight: '600' },
  input: {
    color: color.text, fontSize: 16, minHeight: 47, paddingHorizontal: 12, paddingVertical: 9,
    borderWidth: 1, borderColor: color.border, borderRadius: 11, backgroundColor: color.canvas,
  },
  multiline: { minHeight: 85, textAlignVertical: 'top' },
  action: { minHeight: 45, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 12, justifyContent: 'center' },
  primary: { backgroundColor: color.lime },
  secondary: { backgroundColor: color.elevated, borderColor: color.border, borderWidth: 1 },
  faded: { opacity: 0.58 },
  actionLabel: { textAlign: 'center', fontWeight: '700', fontSize: 14 },
  primaryLabel: { color: color.limeInk },
  danger: { color: color.danger },
  muted: { color: color.muted },
  option: {
    minHeight: 43, minWidth: 50, justifyContent: 'center', paddingHorizontal: 10,
    borderColor: color.border, borderWidth: 1, borderRadius: 12,
  },
  optionLabel: { textAlign: 'center', fontSize: 14, fontWeight: '600' },
  selected: { backgroundColor: color.lime, borderColor: color.lime },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  reverse: { flexDirection: 'row-reverse' },
  loading: { padding: 18 },
});
