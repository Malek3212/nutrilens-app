import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { confirmDelete, normalizeDigits } from './access';
import { api } from './api';
import { AnalysisScreen } from './AnalysisScreen';
import { NutritionFields, parseEntry, toEntry, type Entry } from './NutritionFields';
import { useCopy } from './strings';
import type { Meal, Nutrition } from './types';
import { Action, color, Copy, Field, Heading, Loading, Message, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

const blankEntry: Entry = { name: '', calories: '', protein: '', carbs: '', fat: '' };
const macroMeta = [
  { key: 'protein', tint: color.lime },
  { key: 'carbs', tint: color.teal },
  { key: 'fat', tint: color.amber },
] as const;

type MealDayGroup = {
  dateKey: string;
  meals: Meal[];
  totals: Nutrition;
};

function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getRelativeDayKey(offsetDays: number): string {
  const value = new Date();
  value.setDate(value.getDate() + offsetDays);
  return getLocalDateKey(value);
}

function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function sumNutrition(meals: readonly Meal[]): Nutrition {
  return meals.reduce<Nutrition>(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: acc.protein + item.protein,
      carbs: acc.carbs + item.carbs,
      fat: acc.fat + item.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

function groupMealsByDate(meals: readonly Meal[]): MealDayGroup[] {
  const groups = new Map<string, Meal[]>();
  for (const meal of meals) {
    const key = getLocalDateKey(new Date(meal.loggedAt));
    const bucket = groups.get(key);
    if (bucket) bucket.push(meal);
    else groups.set(key, [meal]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, items]) => ({
      dateKey,
      meals: [...items].sort((a, b) => new Date(b.loggedAt).getTime() - new Date(a.loggedAt).getTime()),
      totals: sumNutrition(items),
    }));
}

function formatAmount(value: number, language: string): string {
  return value.toLocaleString(language, { maximumFractionDigits: 1 });
}

function formatDayHeading(dateKey: string, language: string, todayLabel: string, rtl: boolean): string {
  if (dateKey === getRelativeDayKey(0)) return todayLabel;
  if (dateKey === getRelativeDayKey(-1)) return rtl ? 'أمس' : 'Yesterday';
  const formatter = new Intl.DateTimeFormat(language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return formatter.format(new Date(`${dateKey}T12:00:00Z`));
}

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

  const groupedDays = useMemo(() => (data ? groupMealsByDate(data) : []), [data]);
  const summaryTotals = useMemo(() => (data ? sumNutrition(data) : undefined), [data]);

  function complete() {
    setMode('list');
    setEditing(undefined);
    setError('');
    retry();
  }

  function applyDate(value: string) {
    setError('');
    setDateInput(value);
    setDate(value);
    if (value === date) retry();
  }

  function filterMeals() {
    const value = normalizeDigits(dateInput);
    if (!isValidDateKey(value)) {
      setError(t('invalidDate'));
      return;
    }
    applyDate(value);
  }

  function clearFilter() {
    setDate(undefined);
    setDateInput('');
    setError('');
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

  if (mode === 'analyze') {
    return <AnalysisScreen onCancel={() => setMode('list')} onSaved={complete} />;
  }
  if (mode === 'form') {
    return <MealForm original={editing} onCancel={() => setMode('list')} onSaved={complete} />;
  }

  const timeFormatter = new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' });
  const hasMeals = !loadError && !pending && groupedDays.length > 0;
  const activeSummaryDate = date
    ? formatDayHeading(date, language, t('today'), rtl)
    : (rtl ? 'ملخص الوجبات المعروضة' : 'Displayed meals summary');

  return (
    <>
      <MealActionsHeader
        onAdd={() => { setEditing(undefined); setMode('form'); }}
        onAnalyze={() => setMode('analyze')}
      />

      <MealDateFilter
        value={dateInput}
        activeDate={date}
        onChange={(value) => {
          setDateInput(value);
          if (error) setError('');
        }}
        onSubmit={filterMeals}
        onSelectToday={() => applyDate(getRelativeDayKey(0))}
        onClear={clearFilter}
      />

      {error ? (
        <View style={mealStyle.errorBanner}>
          <Message text={error} danger />
        </View>
      ) : null}

      {pending && <Loading />}

      {Boolean(loadError) && (
        <Panel>
          <Message text={errorText(loadError)} danger />
          <Action label={t('retry')} onPress={retry} />
        </Panel>
      )}

      {!loadError && !pending && data?.length === 0 && (
        <Panel>
          <Copy style={mealStyle.emptyTitle}>{t('mealHistory')}</Copy>
          <Message text={t(date ? 'emptyMealsOnDate' : 'emptyMeals')} />
        </Panel>
      )}

      {hasMeals && summaryTotals && data && (
        <DailyTotalsCard
          label={activeSummaryDate}
          mealCount={data.length}
          totals={summaryTotals}
          language={language}
          rtl={rtl}
        />
      )}

      {hasMeals && groupedDays.map((group) => (
        <MealDaySection
          key={group.dateKey}
          group={group}
          language={language}
          rtl={rtl}
          deletingId={deleting}
          timeFormatter={timeFormatter}
          onEdit={(meal) => { setEditing(meal); setMode('form'); }}
          onDelete={(meal) => confirmDelete(
            t('confirmMealDelete'),
            t('cancel'),
            t('remove'),
            () => void deleteMeal(meal),
          )}
        />
      ))}
    </>
  );
}

function MealActionsHeader({ onAdd, onAnalyze }: { onAdd(): void; onAnalyze(): void }) {
  const { t, rtl } = useCopy();
  return (
    <View style={mealStyle.headerBlock}>
      <Heading large>{t('meals')}</Heading>
      <View style={[styles.row, rtl && styles.reverse]}>
        <Action label={t('addMeal')} onPress={onAdd} />
        <Action label={t('aiLog')} variant="secondary" onPress={onAnalyze} />
      </View>
    </View>
  );
}

function MealDateFilter({
  value,
  activeDate,
  onChange,
  onSubmit,
  onSelectToday,
  onClear,
}: {
  value: string;
  activeDate?: string;
  onChange(value: string): void;
  onSubmit(): void;
  onSelectToday(): void;
  onClear(): void;
}) {
  const { t, rtl } = useCopy();
  return (
    <Panel>
      <Heading>{t('mealHistory')}</Heading>
      <Field
        label={t('mealDate')}
        placeholder="2026-12-05"
        maxLength={10}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
      />
      <View style={[styles.row, rtl && styles.reverse]}>
        <Action label={t('filterMeals')} variant="secondary" onPress={onSubmit} />
        <Action label={t('today')} variant="secondary" onPress={onSelectToday} />
        {activeDate && <Action label={t('recentMeals')} variant="secondary" onPress={onClear} />}
      </View>
    </Panel>
  );
}

function DailyTotalsCard({
  label,
  mealCount,
  totals,
  language,
  rtl,
}: {
  label: string;
  mealCount: number;
  totals: Nutrition;
  language: string;
  rtl: boolean;
}) {
  const { t } = useCopy();
  const countLabel = rtl
    ? `${mealCount} وجبة`
    : `${mealCount} ${mealCount === 1 ? 'meal' : 'meals'}`;
  return (
    <Panel>
      <View style={[mealStyle.summaryHeader, rtl && styles.reverse]}>
        <View style={mealStyle.flexText}>
          <Copy style={mealStyle.summaryEyebrow}>{label}</Copy>
          <Copy style={mealStyle.summaryCount}>{countLabel}</Copy>
        </View>
        <View style={mealStyle.calorieBadge}>
          <Copy style={mealStyle.calorieBadgeValue}>{formatAmount(totals.calories, language)}</Copy>
          <Copy style={mealStyle.calorieBadgeUnit}>{t('kcal')}</Copy>
        </View>
      </View>
      <View style={[mealStyle.macroStrip, rtl && styles.reverse]}>
        {macroMeta.map(({ key, tint }) => (
          <View key={key} style={mealStyle.summaryMacro}>
            <View style={[mealStyle.dot, { backgroundColor: tint }]} />
            <Copy style={mealStyle.summaryMacroLabel}>{t(key)}</Copy>
            <Copy style={mealStyle.summaryMacroValue}>
              {formatAmount(totals[key], language)} {t('gramsUnit')}
            </Copy>
          </View>
        ))}
      </View>
    </Panel>
  );
}

function MealDaySection({
  group,
  language,
  rtl,
  deletingId,
  timeFormatter,
  onEdit,
  onDelete,
}: {
  group: MealDayGroup;
  language: string;
  rtl: boolean;
  deletingId?: string;
  timeFormatter: Intl.DateTimeFormat;
  onEdit(meal: Meal): void;
  onDelete(meal: Meal): void;
}) {
  const { t } = useCopy();
  const heading = formatDayHeading(group.dateKey, language, t('today'), rtl);
  const countText = rtl
    ? `${group.meals.length} وجبة`
    : `${group.meals.length} ${group.meals.length === 1 ? 'meal' : 'meals'}`;

  return (
    <View style={mealStyle.daySection}>
      <View style={[mealStyle.dayHeader, rtl && styles.reverse]}>
        <View style={mealStyle.flexText}>
          <Copy accessibilityRole="header" style={mealStyle.dayTitle}>{heading}</Copy>
          <Copy style={mealStyle.daySub}>{countText}</Copy>
        </View>
        <Copy style={mealStyle.dayCalories}>
          {formatAmount(group.totals.calories, language)} {t('kcal')}
        </Copy>
      </View>
      {group.meals.map((meal) => (
        <MealCard
          key={meal.id}
          meal={meal}
          language={language}
          rtl={rtl}
          timeLabel={timeFormatter.format(new Date(meal.loggedAt))}
          busy={Boolean(deletingId)}
          deleting={deletingId === meal.id}
          onEdit={() => onEdit(meal)}
          onDelete={() => onDelete(meal)}
        />
      ))}
    </View>
  );
}

function MealCard({
  meal,
  language,
  rtl,
  timeLabel,
  busy,
  deleting,
  onEdit,
  onDelete,
}: {
  meal: Meal;
  language: string;
  rtl: boolean;
  timeLabel: string;
  busy: boolean;
  deleting: boolean;
  onEdit(): void;
  onDelete(): void;
}) {
  const { t } = useCopy();
  return (
    <Panel>
      <View style={[mealStyle.cardHeader, rtl && styles.reverse]}>
        <View style={mealStyle.flexText}>
          <Heading>{meal.name}</Heading>
          <Copy style={mealStyle.timeText}>{timeLabel}</Copy>
        </View>
        <View style={mealStyle.mealKcalPill}>
          <Copy style={mealStyle.mealKcalText}>
            {formatAmount(meal.calories, language)} {t('kcal')}
          </Copy>
        </View>
      </View>

      <View style={[styles.row, rtl && styles.reverse]}>
        {macroMeta.map(({ key, tint }) => (
          <View key={key} style={[mealStyle.macroChip, rtl && styles.reverse]}>
            <View style={[mealStyle.chipDot, { backgroundColor: tint }]} />
            <Copy style={mealStyle.macroText}>
              {t(key)} {formatAmount(meal[key], language)} {t('gramsUnit')}
            </Copy>
          </View>
        ))}
      </View>

      <View style={[styles.row, mealStyle.cardActions, rtl && styles.reverse]}>
        <Action label={t('edit')} disabled={busy} variant="secondary" onPress={onEdit} />
        <Action
          label={t(deleting ? 'loading' : 'remove')}
          disabled={busy}
          variant="danger"
          onPress={onDelete}
        />
      </View>
    </Panel>
  );
}

function MealForm({ original, onSaved, onCancel }: { original?: Meal; onSaved(): void; onCancel(): void }) {
  const { t } = useCopy();
  const errorText = useErrorText();
  const [entry, setEntry] = useState<Entry>(() => (original ? toEntry(original) : blankEntry));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const value = parseEntry(entry);
    if (!value) {
      setError(t('invalidMeal'));
      return;
    }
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
      <Field
        label={t('mealName')}
        maxLength={150}
        value={entry.name}
        onChangeText={(name) => {
          setEntry((old) => ({ ...old, name }));
          if (error) setError('');
        }}
      />
      <NutritionFields entry={entry} onChange={setEntry} />
      {error ? (
        <View style={mealStyle.errorBanner}>
          <Message text={error} danger />
        </View>
      ) : null}
      <View style={mealStyle.formActions}>
        <Action label={t(pending ? 'loading' : 'saveMeal')} disabled={pending} onPress={() => void save()} />
        <Action label={t('cancel')} disabled={pending} variant="secondary" onPress={onCancel} />
      </View>
    </Panel>
  );
}

const mealStyle = StyleSheet.create({
  headerBlock: { gap: 12 },
  flexText: { flex: 1, minWidth: 0, gap: 2 },
  errorBanner: {
    borderWidth: 1,
    borderColor: color.danger,
    backgroundColor: color.elevated,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  emptyTitle: { fontWeight: '700', color: color.text, fontSize: 16 },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  summaryEyebrow: { color: color.text, fontWeight: '700', fontSize: 16 },
  summaryCount: { color: color.muted, fontSize: 13 },
  calorieBadge: {
    backgroundColor: color.elevated,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    alignItems: 'center',
  },
  calorieBadgeValue: { color: color.lime, fontWeight: '700', fontSize: 20, lineHeight: 24 },
  calorieBadgeUnit: { color: color.muted, fontSize: 12, lineHeight: 16 },
  macroStrip: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  summaryMacro: {
    flex: 1,
    minWidth: 82,
    backgroundColor: color.elevated,
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginBottom: 2 },
  summaryMacroLabel: { color: color.muted, fontSize: 12, lineHeight: 16 },
  summaryMacroValue: { color: color.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  daySection: { gap: 10 },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 6,
    gap: 10,
  },
  dayTitle: { color: color.text, fontSize: 18, fontWeight: '700', lineHeight: 22 },
  daySub: { color: color.muted, fontSize: 12, lineHeight: 16 },
  dayCalories: { color: color.lime, fontSize: 14, fontWeight: '700' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  timeText: { color: color.muted, fontSize: 13 },
  mealKcalPill: {
    backgroundColor: color.elevated,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  mealKcalText: { color: color.lime, fontWeight: '700', fontSize: 13 },
  macroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: color.elevated,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  macroText: { color: color.muted, fontSize: 13, lineHeight: 18 },
  cardActions: { paddingTop: 2 },
  formActions: { gap: 8 },
});
