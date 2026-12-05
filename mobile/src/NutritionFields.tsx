import { StyleSheet, View } from 'react-native';
import { parseAmount } from './access';
import { useCopy } from './strings';
import type { MealInput, Nutrition } from './types';
import { Field, styles } from './ui';

const nutrientKeys = ['calories', 'protein', 'carbs', 'fat'] as const;
export type Entry = Record<'name' | keyof Nutrition, string>;

export function toEntry(meal: MealInput): Entry {
  return {
    name: meal.name, calories: String(meal.calories), protein: String(meal.protein),
    carbs: String(meal.carbs), fat: String(meal.fat),
  };
}

export function parseEntry(form: Entry, allowZero = false): MealInput | null {
  const name = form.name.trim();
  const calories = parseAmount(form.calories);
  const protein = parseAmount(form.protein);
  const carbs = parseAmount(form.carbs);
  const fat = parseAmount(form.fat);
  if (!name || ![calories, protein, carbs, fat].every(Number.isFinite)) return null;
  if (!allowZero && (calories < 1 || calories > 25_000 || protein > 2000 || carbs > 3000 || fat > 2000)) return null;
  return { name, calories, protein, carbs, fat };
}

export function NutritionFields<T extends Entry>({ entry, onChange }: {
  entry: T; onChange(entry: T): void;
}) {
  const { t, rtl } = useCopy();
  return (
    <View style={[fields.container, rtl && styles.reverse]}>
      {nutrientKeys.map((key) => (
        <View key={key} style={fields.field}>
          <Field label={`${t(key)} (${t(key === 'calories' ? 'kcal' : 'gramsUnit')})`}
            keyboardType="decimal-pad" value={entry[key]}
            onChangeText={(value) => onChange({ ...entry, [key]: value })} />
        </View>
      ))}
    </View>
  );
}

const fields = StyleSheet.create({
  container: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { flexGrow: 1, flexBasis: '44%', minWidth: 100 },
});
