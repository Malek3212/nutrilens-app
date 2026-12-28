import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api, ApiError } from './api';
import { useCopy } from './strings';
import type { Analytics, Nutrition, Summary } from './types';
import { Action, color, Copy, Heading, Loading, Message, Panel, styles, useErrorText } from './ui';
import { useLoad } from './useLoad';

const zero: Nutrition = { calories: 0, protein: 0, carbs: 0, fat: 0 };
export const macros = ['protein', 'carbs', 'fat'] as const;
const macroColors = { protein: color.lime, carbs: color.teal, fat: color.amber };
// Deeper than the theme's teal and amber so the two stay distinct with colour blindness.
const barColors = { upToTarget: '#1FA588', aboveTarget: '#D9822B' };
const chartHeight = 120;
const chartTop = 6;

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
        <Trends days={data.days} target={nutritionTarget} />
        <Statistics data={data} />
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

function Trends({ days, target }: { days: Analytics['days']; target: number | null }) {
  const { language, rtl, t } = useCopy();
  const today = days.at(-1)?.date;
  const [selectedDate, setSelectedDate] = useState(today);
  const selected = days.find((day) => day.date === selectedDate) ?? days.at(-1);
  const max = Math.max(1, target ?? 0, ...days.map((day) => day.calories));
  const amount = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 1 });
  const dayName = (date: string, weekday: 'short' | 'long') => date === today ? t('today')
    : new Intl.DateTimeFormat(language, { weekday, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const describe = (day: Analytics['days'][number]) => (day.meals ?? day.calories)
    ? `${amount(day.calories)} ${t('kcal')}` : t('noMealsLogged');

  return (
    <View style={dashboard.trends}>
      {selected && (
        <View accessibilityLiveRegion="polite">
          <Copy style={dashboard.sectionLabel}>{dayName(selected.date, 'long')}</Copy>
          <Copy style={dashboard.selectedTotal}>{describe(selected)}</Copy>
          <Copy style={dashboard.macroLabel}>
            {macros.map((key) => `${t(key)} ${amount(selected[key])} ${t('gramsUnit')}`).join(' · ')}
          </Copy>
        </View>
      )}
      <View>
        <View style={[dashboard.chart, rtl && styles.reverse]}>
          {days.map((day) => {
            const over = target != null && day.calories > target;
            const active = day.date === selected?.date;
            const status = over ? `, ${t('overTarget')}` : '';
            return (
              <Pressable key={day.date} accessibilityRole="button" accessibilityState={{ selected: active }}
                accessibilityLabel={`${dayName(day.date, 'long')}, ${describe(day)}${status}`}
                onPress={() => setSelectedDate(day.date)} onHoverIn={() => setSelectedDate(day.date)}
                style={[dashboard.barGroup, active && dashboard.barSelected]}>
                <View style={dashboard.barTrack}>
                  <View style={[dashboard.bar, {
                    height: day.calories / max * chartHeight,
                    backgroundColor: over ? barColors.aboveTarget : barColors.upToTarget,
                  }]} />
                </View>
                <Copy numberOfLines={1} style={[dashboard.barLabel, day.date === today && dashboard.todayLabel]}>
                  {dayName(day.date, 'short')}
                </Copy>
              </Pressable>
            );
          })}
        </View>
        {target != null && (
          <View style={[dashboard.targetLine, { top: chartTop + chartHeight * (1 - target / max) }]} />
        )}
      </View>
      {target != null && (
        <View style={[styles.row, rtl && styles.reverse, dashboard.legend]}>
          {(['upToTarget', 'aboveTarget'] as const).map((key) => (
            <View key={key} style={[dashboard.legendItem, rtl && styles.reverse]}>
              <View style={[dashboard.swatch, { backgroundColor: barColors[key] }]} />
              <Copy style={dashboard.macroLabel}>{t(key)}</Copy>
            </View>
          ))}
          <View style={[dashboard.legendItem, rtl && styles.reverse]}>
            <View style={dashboard.targetKey} />
            <Copy style={dashboard.macroLabel}>{t('target')} {amount(target)} {t('kcal')}</Copy>
          </View>
        </View>
      )}
    </View>
  );
}

function Statistics({ data }: { data: Analytics }) {
  const { language, rtl, t } = useCopy();
  // Older API responses can still arrive while the web app and server roll out.
  if (!data.statistics) return null;
  const { loggedDays, daysOnTarget, average } = data.statistics;
  if (!loggedDays) return null;
  const amount = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 0 });
  return (
    <View style={dashboard.statistics}>
      <View style={[dashboard.streakRow, rtl && styles.reverse]}>
        <View style={dashboard.streak}>
          <Copy style={dashboard.macroLabel}>{t('daysLogged')}</Copy>
          <Copy style={dashboard.statistic}>{amount(loggedDays)} / {amount(data.days.length)}</Copy>
        </View>
        {daysOnTarget != null && (
          <View style={dashboard.streak}>
            <Copy style={dashboard.macroLabel}>{t('daysOnTarget')}</Copy>
            <Copy style={dashboard.statistic}>{amount(daysOnTarget)} / {amount(loggedDays)}</Copy>
          </View>
        )}
      </View>
      <View style={dashboard.averages}>
        <Copy style={dashboard.macroLabel}>{t('dailyAverage')}</Copy>
        <Copy style={dashboard.statistic}>{amount(average.calories)} {t('kcal')}</Copy>
        <Copy style={dashboard.macroLabel}>
          {macros.map((key) => `${t(key)} ${amount(average[key])} ${t('gramsUnit')}`).join(' · ')}
        </Copy>
      </View>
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
  trends: { gap: 12 },
  selectedTotal: { fontSize: 24, lineHeight: 30, fontWeight: '700' },
  chart: { flexDirection: 'row', gap: 4 },
  barGroup: { flex: 1, alignItems: 'center', minWidth: 0, paddingTop: chartTop, borderRadius: 8 },
  barSelected: { backgroundColor: color.elevated },
  barTrack: {
    height: chartHeight, width: '100%', alignItems: 'center', justifyContent: 'flex-end',
  },
  bar: { width: '55%', maxWidth: 24, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { fontSize: 11, lineHeight: 22, color: color.muted },
  todayLabel: { color: color.text, fontWeight: '700' },
  targetLine: {
    position: 'absolute', left: 0, right: 0, height: 0, pointerEvents: 'none',
    borderTopWidth: 1, borderStyle: 'dashed', borderColor: color.text,
  },
  legend: { columnGap: 14, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  targetKey: { width: 14, height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: color.text },
  statistics: { gap: 10 },
  averages: { borderRadius: 14, padding: 14, backgroundColor: color.elevated },
  statistic: { fontSize: 20, lineHeight: 26, fontWeight: '700' },
  streakRow: { flexDirection: 'row', gap: 10 },
  streak: { flex: 1, borderRadius: 14, padding: 14, backgroundColor: color.elevated },
  streakNumber: { color: color.amber, fontSize: 20, fontWeight: '700', lineHeight: 26 },
});
