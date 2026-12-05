import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { confirmDelete, normalizeDigits } from './access';
import { api } from './api';
import { AnalysisScreen } from './AnalysisScreen';
import { NutritionFields, parseEntry, toEntry, type Entry } from './NutritionFields';
import { useCopy } from './strings';
import type { Meal } from './types';
import { Action, color, Copy, Field, Heading, Loading, Message, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

const blankEntry: Entry = { name: '', calories: '', protein: '', carbs: '', fat: '' };

export function MealsScreen() {
  const { t, rtl, language } = useCopy();
  const errorText = useErrorText();
  const [dateInput, setDateInput] = useState('');
  const [date, setDate] = useState<string>();
  const loadMeals = useCallback(() => api.meals(date), [date]);
  const { data, pending, error: loadError, retry } = useLoad(loadMeals);
  const [mode, setMode] = useState<'list' | 'form' | 'analyze'>('list');
  const [editing, setEditing] = useState<Meal>();
  const [deleting, setDeleting] = useState<string>();
  const [error, setError] = useState('');

  function complete() {
    setMode('list');
    retry();
  }

  function filterMeals() {
    const value = normalizeDigits(dateInput);
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime())
      || parsed.toISOString().slice(0, 10) !== value) {
      setError(t('invalidDate'));
      return;
    }
    setError('');
    setDate(value);
    if (value === date) retry();
  }

  async function deleteMeal(meal: Meal) {
    setDeleting(meal.id);
    setError('');
    try {
      await api.deleteMeal(meal.id);
      retry();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setDeleting(undefined);
    }
  }

  if (mode === 'analyze') return <AnalysisScreen onCancel={() => setMode('list')} onSaved={complete} />;
  if (mode === 'form') return <MealForm original={editing} onCancel={() => setMode('list')} onSaved={complete} />;
  const formatDate = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <>
      <Heading large>{t('meals')}</Heading>
      <View style={[styles.row, rtl && styles.reverse]}>
        <Action label={t('addMeal')} onPress={() => { setEditing(undefined); setMode('form'); }} />
        <Action label={t('aiLog')} variant="secondary" onPress={() => setMode('analyze')} />
      </View>
      <Heading>{t('mealHistory')}</Heading>
      <Panel>
        <Field label={t('mealDate')} placeholder="2026-12-05" maxLength={10} value={dateInput}
          onChangeText={setDateInput} onSubmitEditing={filterMeals} />
        <View style={[styles.row, rtl && styles.reverse]}>
          <Action label={t('filterMeals')} variant="secondary" onPress={filterMeals} />
          {date && <Action label={t('recentMeals')} variant="secondary"
            onPress={() => { setDate(undefined); setDateInput(''); setError(''); }} />}
        </View>
      </Panel>
      <Message text={error} danger />
      {pending && <Loading />}
      {Boolean(loadError) && <Panel>
        <Message text={errorText(loadError)} danger /><Action label={t('retry')} onPress={retry} />
      </Panel>}
      {!loadError && data?.length === 0 && !pending && <Panel><Message text={t(date ? 'emptyMealsOnDate' : 'emptyMeals')} /></Panel>}
      {!loadError && !pending && data?.map((meal) => (
        <Panel key={meal.id}>
          <View style={[mealStyle.listTitle, rtl && styles.reverse]}>
            <View style={mealStyle.listName}>
              <Heading>{meal.name}</Heading>
              <Copy style={styles.muted}>{formatDate.format(new Date(meal.loggedAt))}</Copy>
            </View>
            <Copy style={mealStyle.calories}>{meal.calories} {t('kcal')}</Copy>
          </View>
          <View style={[styles.row, rtl && styles.reverse]}>
            <Copy style={mealStyle.macro}>{t('protein')} {meal.protein} {t('gramsUnit')}</Copy>
            <Copy style={mealStyle.macro}>{t('carbs')} {meal.carbs} {t('gramsUnit')}</Copy>
            <Copy style={mealStyle.macro}>{t('fat')} {meal.fat} {t('gramsUnit')}</Copy>
          </View>
          <View style={[styles.row, rtl && styles.reverse]}>
            <Action label={t('edit')} disabled={Boolean(deleting)} variant="secondary"
              onPress={() => { setEditing(meal); setMode('form'); }} />
            <Action label={t(deleting === meal.id ? 'loading' : 'remove')} disabled={Boolean(deleting)} variant="danger"
              onPress={() => confirmDelete(t('confirmMealDelete'), t('cancel'), t('remove'), () => void deleteMeal(meal))} />
          </View>
        </Panel>
      ))}
    </>
  );
}

function MealForm({ original, onSaved, onCancel }: { original?: Meal; onSaved(): void; onCancel(): void }) {
  const { t } = useCopy();
  const errorText = useErrorText();
  const [entry, setEntry] = useState<Entry>(() => original ? toEntry(original) : blankEntry);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const value = parseEntry(entry);
    if (!value) { setError(t('invalidMeal')); return; }
    setPending(true);
    setError('');
    try {
      if (original) await api.updateMeal(original.id, value);
      else await api.createMeal(value);
      onSaved();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <Panel>
      <Heading large>{t(original ? 'editMeal' : 'manual')}</Heading>
      <Field label={t('mealName')} maxLength={150} value={entry.name}
        onChangeText={(name) => setEntry((old) => ({ ...old, name }))} />
      <NutritionFields entry={entry} onChange={setEntry} />
      <Message text={error} danger />
      <Action label={t(pending ? 'loading' : 'saveMeal')} disabled={pending} onPress={() => void save()} />
      <Action label={t('cancel')} disabled={pending} variant="secondary" onPress={onCancel} />
    </Panel>
  );
}

const mealStyle = StyleSheet.create({
  listTitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  listName: { flex: 1, minWidth: 0 },
  calories: { fontWeight: '700', color: color.lime },
  macro: { color: color.muted, backgroundColor: color.elevated, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 4, fontSize: 13 },
});
