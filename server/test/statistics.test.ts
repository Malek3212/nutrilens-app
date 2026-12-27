import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { analytics, weeklySummaryService } from '../src/insights.ts';
import { dailyTotals, emptyDay, periodStatistics } from '../src/statistics.ts';

const originalFetch = globalThis.fetch;
const config = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'OPENAI_API_KEY'] as const;
const originalEnvironment = config.map((key) => [key, process.env[key]] as const);

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const nutrients = { calories: 500, protein: 30, carbs: 50, fat: 10 };
const mealAt = (time: string) => ({ ...nutrients, name: 'Rice', loggedAt: new Date(time) });
const day = (calories: number) => ({ ...emptyDay('2026-12-01'), meals: 1, calories });

test('FR-07: daily totals group meals by local date, oldest first', () => {
  const totals = dailyTotals([
    mealAt('2026-12-02T22:30:00Z'), mealAt('2026-12-02T10:00:00Z'), mealAt('2026-12-02T12:00:00Z'),
  ], 'Asia/Hebron');
  assert.deepEqual(totals, [
    { date: '2026-12-02', meals: 2, calories: 1000, protein: 60, carbs: 100, fat: 20 },
    { date: '2026-12-03', meals: 1, ...nutrients },
  ]);
});

test('FR-07: averages ignore days without meals', () => {
  const result = periodStatistics([day(1800), emptyDay('2026-12-02'), day(2101)], 2000);
  assert.equal(result.loggedDays, 2);
  assert.equal(result.average.calories, 1950.5);
});

test('FR-07: days on target include exactly 10% either side and nothing further', () => {
  const days = [1799, 1800, 2000, 2200, 2201].map(day);
  assert.equal(periodStatistics(days, 2000).daysOnTarget, 3);
});

test('FR-07: statistics handle an empty period and a missing target', () => {
  assert.deepEqual(periodStatistics([emptyDay('2026-12-01')], null), {
    loggedDays: 0, daysOnTarget: null, average: { calories: 0, protein: 0, carbs: 0, fat: 0 },
  });
});

type Db = Parameters<typeof analytics>[0];
type Meals = Parameters<typeof analytics>[1];
const mealSource = (rows: ReturnType<typeof mealAt>[]) => ({ period: async () => rows }) as unknown as Meals;

test('FR-07: analytics returns every day in the period with its statistics', async () => {
  const db = {
    streak: { findUnique: async () => null },
    trophy: { findMany: async () => [] },
    meal: { count: async () => 1 },
    userProfile: { findUniqueOrThrow: async () => ({
      targetCalories: 500, targetProtein: 30, targetCarbs: 50, targetFat: 10,
    }) },
  } as unknown as Db;
  const result = await analytics(db, mealSource([mealAt(new Date().toISOString())]), 'user', 7, 'UTC');
  assert.equal(result.days.length, 7);
  assert.equal(result.days.at(-1)?.calories, 500);
  assert.deepEqual(result.days.slice(0, 6).map(({ meals }) => meals), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(result.statistics, { loggedDays: 1, daysOnTarget: 1, average: nutrients });
});

test('FR-08: a weekly summary needs meals on three different days', async () => {
  for (const key of config) delete process.env[key];
  process.env.OPENAI_API_KEY = 'local-test-key';
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return Response.json({ choices: [{ message: { content: 'Three days logged.' } }] });
  };
  const db = { summary: {
    findUnique: async () => null,
    upsert: async ({ create }: { create: { summary: string } }) => ({ summary: create.summary, createdAt: new Date() }),
  } } as unknown as Db;
  const now = new Date('2026-12-05T12:00:00Z');
  const twoDays = [mealAt('2026-11-28T08:00:00Z'), mealAt('2026-11-28T18:00:00Z'), mealAt('2026-11-29T08:00:00Z')];

  await assert.rejects(weeklySummaryService(db, mealSource(twoDays), 'UTC').get('user', 'en', now), { status: 422 });
  assert.equal(requests, 0);

  const threeDays = [...twoDays, mealAt('2026-11-30T08:00:00Z')];
  const result = await weeklySummaryService(db, mealSource(threeDays), 'UTC').get('user', 'en', now);
  assert.equal(result.summary, 'Three days logged.');
  assert.equal(requests, 1);
});
