import { createElement } from 'react';
import { Platform, View } from 'react-native';
import { normalizeDigits } from './access';
import { useCopy } from './strings';
import { color, Copy, Field, styles } from './ui';

export const mealZone = process.env.EXPO_PUBLIC_APP_TIMEZONE || 'Asia/Hebron';
const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: mealZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function mealDay(value = new Date()) {
  return calendar.format(value);
}

export function relativeDay(offset: number) {
  const date = new Date(mealDay() + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function validDay(day: string) {
  const d = new Date(day + 'T12:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(d.getTime())
    && d.toISOString().slice(0, 10) === day && day <= mealDay();
}

// Keep the timestamp when only the nutrition changed. Use server time for new meals today.
export function mealTimestamp(day: string, original?: string) {
  if (original && mealDay(new Date(original)) === day) return original;
  if (day === mealDay()) return original ? new Date().toISOString() : undefined;
  const date = new Date(day + 'T12:00:00Z');
  // Anchor backdated entries near midday in the app's calendar, away from DST boundaries.
  if (mealDay(date) !== day) date.setUTCHours(0);
  return date.toISOString();
}

export function MealDate({ value, onChange }: { value: string; onChange(value: string): void }) {
  const { t, rtl, language } = useCopy();
  const label = rtl ? 'تاريخ الوجبة' : 'Meal date';
  if (Platform.OS !== 'web') {
    return <Field label={t('mealDate')} value={value} maxLength={10}
      onChangeText={text => onChange(normalizeDigits(text))} placeholder={mealDay()} />;
  }
  return (
    <View style={styles.field}>
      <Copy style={styles.fieldLabel}>{label}</Copy>
      {createElement('input', {
        type: 'date', lang: language, 'aria-label': label, value, required: true, max: mealDay(),
        onChange: (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value),
        style: {
          colorScheme: 'dark', background: color.canvas, color: color.text, padding: '12px',
          border: '1px solid ' + color.border, borderRadius: 12, fontSize: 16,
          minWidth: 0, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit',
        },
      })}
    </View>
  );
}
