import { Alert, Platform } from 'react-native';

export function confirmDelete(message: string, cancel: string, remove: string, callback: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm(message)) callback();
    return;
  }
  Alert.alert(message, undefined, [
    { text: cancel, style: 'cancel' },
    { text: remove, style: 'destructive', onPress: callback },
  ]);
}

export function normalizeDigits(input: string) {
  const digits = '٠١٢٣٤٥٦٧٨٩';
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  return input.trim()
    .replace(/[٠-٩]/g, (digit) => String(digits.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(persian.indexOf(digit)));
}

export function parseAmount(input: string) {
  const value = normalizeDigits(input).replace(/[٫,]/g, '.');
  return /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : Number.NaN;
}

export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
