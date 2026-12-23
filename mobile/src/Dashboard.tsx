import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { api, ApiError } from './api';
import { useCopy } from './strings';
import type { Analytics, Nutrition, Summary } from './types';
import { Action, color, Copy, Heading, Loading, Message, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

const zero: Nutrition = { calories: 0, protein: 0, carbs: 0, fat: 0 };
export const macros = ['protein', 'carbs', 'fat'] as const;
const macroColors = { protein: color.lime, carbs: color.teal, fat: color.amber };

export function Dashboard({ onLogMeal, onProfile }: { onLogMeal(): void; onProfile(): void }) {
  const { t, language, rtl } = useCopy();
  const errorText = useErrorText();
  const { data, pending, error, retry } = useLoad(api.analytics);
  const [summary, setSummary] = useState<(Summary & { language: string })>();
  const [summaryError, setSummaryError] = useState('');
  const [summarizing, setSummarizing] = useState(false);

  async function getSummary() {
    setSummarizing(true);
    setSummaryError('');
    try {
      setSummary({ ...await api.weekly(language), language });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 422) setSummaryError(t('summaryInsufficient'));
      else if (cause instanceof ApiError && cause.status === 503) setSummaryError(t('aiUnavailable'));
      else setSummaryError(errorText(cause));
    } finally {
      setSummarizing(false);
    }
  }

  if (!data && pending) return <Loading />;
  if (!data || error) {
    return <Panel><Message text={errorText(error)} danger /><Action label={t('retry')} onPress={retry} /></Panel>;
  }
  const eaten = data.days.at(-1) ?? zero;
  const nutritionTarget = data.targets.calories;
  const amount = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });
  const remaining = nutritionTarget ? nutritionTarget - eaten.calories : 0;
  const progress = nutritionTarget ? Math.min(100, 100 * eaten.calories / nutritionTarget) : 0;

  return (
    <>
      <Heading large>{t('today')}</Heading>
      <Panel>
        <Copy style={dashboard.sectionLabel}>{t('nutrition')}</Copy>
        <Copy style={dashboard.total}>{amount(eaten.calories)} <Copy style={dashboard.unit}>{t('kcal')}</Copy></Copy>
        {nutritionTarget ? (
          <>
            <View accessible accessibilityLabel={`${t('calories')} ${eaten.calories} / ${nutritionTarget}`}
              accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }}
              style={[dashboard.track, rtl && { alignItems: 'flex-end' }]}>
              <View style={[dashboard.fill, { width: `${progress}%` }]} />
            </View>
            <Copy style={styles.muted}>{amount(Math.abs(remaining))} {t('kcal')} {t(remaining >= 0 ? 'remaining' : 'overTarget')}</Copy>
          </>
        ) : <Action label={t('setGoals')} onPress={onProfile} variant="secondary" />}
        <View style={[dashboard.macroRow, rtl && styles.reverse]}>
          {macros.map((key) => (
            <View key={key} style={dashboard.macro}>
              <View style={[dashboard.dot, { backgroundColor: macroColors[key] }]} />
              <Copy style={dashboard.macroLabel}>{t(key)}</Copy>
              <Copy style={dashboard.macroAmount}>{amount(eaten[key])} {t('gramsUnit')}</Copy>
              {data.targets[key] != null && <Copy style={dashboard.macroLabel}>/ {amount(data.targets[key])} {t('gramsUnit')}</Copy>}
            </View>
          ))}
        </View>
        <Action label={t('logMeal')} onPress={onLogMeal} />
      </Panel>
      <Panel>
        <Heading>{t('trends')}</Heading>
        <Trends days={data.days} />
      </Panel>
      <View style={[dashboard.streakRow, rtl && styles.reverse]}>
        <View style={dashboard.streak}>
          <Copy style={dashboard.sectionLabel}>{t('streak')}</Copy>
          <Copy style={dashboard.streakNumber}>{data.streak.current} {t('days')}</Copy>
        </View>
        <View style={dashboard.streak}>
          <Copy style={dashboard.sectionLabel}>{t('bestStreak')}</Copy>
          <Copy style={dashboard.streakNumber}>{data.streak.longest} {t('days')}</Copy>
        </View>
      </View>
      <Panel>
        <Heading>{t('badges')}</Heading>
        <Rewards data={data} />
      </Panel>
      <Panel>
        <Heading>{t('weekly')}</Heading>
        <Copy style={styles.muted}>{weekLabel(data.week, language)}</Copy>
        {summary?.language === language && <Copy>{summary.summary}</Copy>}
        <Message text={summaryError} danger />
        <Action label={t(summarizing ? 'loading' : 'loadWeekly')} disabled={summarizing} onPress={() => void getSummary()} />
      </Panel>
    </>
  );
}

function weekLabel(week: Analytics['week'], language: string) {
  const format = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const last = new Date(Date.parse(week.end) - 86400000);
  return format.format(new Date(week.start)) + ' – ' + format.format(last);
}

function Rewards({ data }: { data: Analytics }) {
  const { rtl, language } = useCopy();
  const rewards = [
    { code: 'first-meal', label: rtl ? 'أول وجبة' : 'First meal', count: data.totalMeals, goal: 1 },
    { code: 'seven-day', label: rtl ? '٧ أيام متتالية' : '7-day streak', count: data.streak.longest, goal: 7 },
    { code: 'fifty-meals', label: rtl ? '٥٠ وجبة' : '50 meals', count: data.totalMeals, goal: 50 },
  ];
  return rewards.map(({ code, label, count, goal }) => {
    const badge = data.trophies.find(item => item.code === code);
    const progress = badge ? goal : Math.min(count, goal);
    const tint = badge ? color.lime : color.amber;
    const date = badge && new Date(badge.unlockedAt).toLocaleDateString(language, { day: 'numeric', month: 'short' });
    return (
      <View key={code} style={{ gap: 6 }}>
        <View style={[styles.row, rtl && styles.reverse, { justifyContent: 'space-between' }]}>
          <Copy style={{ color: tint, fontWeight: '700' }}>{label}</Copy>
          <Copy style={styles.muted}>{badge
            ? (rtl ? 'تم الفتح ✓ ' : '✓ Earned ') + date
            : progress + ' / ' + goal}</Copy>
        </View>
        <View style={{ backgroundColor: color.border, height: 6, borderRadius: 3, alignItems: rtl ? 'flex-end' : 'flex-start' }}>
          <View style={{ backgroundColor: tint, height: 6, borderRadius: 3, width: `${100 * progress / goal}%` }} />
        </View>
      </View>
    );
  });
}

function Trends({ days }: { days: Analytics['days'] }) {
  const { language, rtl, t } = useCopy();
  const max = Math.max(1, ...days.map((day) => day.calories));
  const format = new Intl.DateTimeFormat(language, { weekday: 'short', timeZone: 'UTC' });
  return (
    <View style={[dashboard.chart, rtl && styles.reverse]}>
      {days.map((day) => {
        const label = format.format(new Date(`${day.date}T12:00:00Z`));
        return (
          <View key={day.date} accessible accessibilityLabel={`${label}, ${day.calories} ${t('kcal')}`} style={dashboard.barGroup}>
            <Copy style={dashboard.barAmount}>{day.calories || ''}</Copy>
            <View style={dashboard.barTrack}>
              <View style={[dashboard.bar, { height: Math.max(3, day.calories / max * 81) }]} />
            </View>
            <Copy numberOfLines={1} style={dashboard.barLabel}>{label}</Copy>
          </View>
        );
      })}
    </View>
  );
}

const dashboard = StyleSheet.create({
  sectionLabel: { fontSize: 13, color: color.muted, fontWeight: '600' },
  total: { fontSize: 52, lineHeight: 55, letterSpacing: -2, fontWeight: '700', color: color.lime },
  unit: { fontSize: 16, lineHeight: 20, letterSpacing: 0, color: color.muted },
  track: { height: 8, backgroundColor: color.border, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: color.lime, borderRadius: 5 },
  macroRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  macro: { flexGrow: 1, minWidth: 82, backgroundColor: color.elevated, padding: 9, borderRadius: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, marginBottom: 4 },
  macroLabel: { color: color.muted, fontSize: 12, lineHeight: 18 },
  macroAmount: { fontSize: 17, fontWeight: '700' },
  chart: { flexDirection: 'row', gap: 4, justifyContent: 'space-between', alignItems: 'flex-end' },
  barGroup: { flex: 1, alignItems: 'center', minWidth: 0 },
  barAmount: { color: color.muted, fontSize: 10, lineHeight: 14 },
  barTrack: { height: 81, width: '62%', justifyContent: 'flex-end' },
  bar: { backgroundColor: color.teal, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  barLabel: { fontSize: 11, lineHeight: 18, color: color.muted },
  streakRow: { flexDirection: 'row', gap: 10 },
  streak: { flex: 1, borderRadius: 14, padding: 14, backgroundColor: color.elevated },
  streakNumber: { color: color.amber, fontSize: 20, fontWeight: '700', lineHeight: 26 },
});
