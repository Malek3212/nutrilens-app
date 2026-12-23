import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateAchievements, buildTrophyRecords } from '../src/meals.ts';
import { calculateStreak, isStreakActive, resolveCurrentStreak, STREAK_WINDOW_MS } from '../src/streak.ts';

test('FR-12: streak resets at exact 24h boundary and after 25h', () => {
  const meal = new Date('2026-12-04T12:00:00Z');
  assert.equal(isStreakActive(meal, new Date(meal.getTime() + STREAK_WINDOW_MS - 1)), true);
  assert.equal(isStreakActive(meal, new Date(meal.getTime() + STREAK_WINDOW_MS)), false);
  assert.equal(calculateStreak([meal], new Date(meal.getTime() + 25 * 60 * 60 * 1000), 'UTC').current, 0);
});

test('FR-12: streak ignores invalid and future dates and sorts unsorted meals', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  const d3 = new Date('2026-12-03T10:00:00Z');
  const d4 = new Date('2026-12-04T15:00:00Z');
  const d5 = new Date('2026-12-05T08:00:00Z');
  const future = new Date('2026-12-06T08:00:00Z');
  const invalid = new Date('invalid-date');

  const result = calculateStreak([d5, future, invalid, d3, d4, d4], now, 'UTC');
  assert.deepEqual(result, { current: 3, longest: 3, lastLogDate: d5 });
});

test('FR-12: streak retains peak longest value across resets and month boundaries', () => {
  const meals = [
    new Date('2026-11-29T12:00:00Z'),
    new Date('2026-11-30T12:00:00Z'),
    new Date('2026-12-01T12:00:00Z'),
  ];
  const afterBreak = calculateStreak(meals, new Date('2026-12-05T12:00:00Z'), 'UTC', 9);
  assert.deepEqual(afterBreak, { current: 0, longest: 9, lastLogDate: meals[2] });
  assert.deepEqual(resolveCurrentStreak(afterBreak, new Date('2026-12-05T12:00:00Z')), {
    current: 0,
    longest: 9,
  });
});

test('FR-12: resolveCurrentStreak handles null and active stored streaks', () => {
  const now = new Date('2026-12-05T12:00:00Z');
  assert.deepEqual(resolveCurrentStreak(null, now), { current: 0, longest: 0 });
  assert.deepEqual(
    resolveCurrentStreak({ current: 4, longest: 6, lastLogDate: new Date('2026-12-05T00:00:00Z') }, now),
    { current: 4, longest: 6 },
  );
  assert.deepEqual(
    resolveCurrentStreak({ current: 4, longest: 6, lastLogDate: new Date('2026-12-04T11:00:00Z') }, now),
    { current: 0, longest: 6 },
  );
});

test('FR-13: evaluateAchievements works purely without database access', () => {
  assert.deepEqual(evaluateAchievements({ totalMeals: 0, longestStreak: 0 }), []);
  assert.deepEqual(
    evaluateAchievements({ totalMeals: 1, longestStreak: 1 }).map((badge) => badge.code),
    ['first-meal'],
  );
  assert.deepEqual(
    evaluateAchievements({ totalMeals: 10, longestStreak: 7 }).map((badge) => badge.code),
    ['first-meal', 'seven-day'],
  );
  assert.deepEqual(
    evaluateAchievements({ totalMeals: 50, longestStreak: 12 }).map((badge) => badge.code),
    ['first-meal', 'seven-day', 'fifty-meals'],
  );
  assert.deepEqual(buildTrophyRecords('u1', [{ code: 'first-meal', title: 'First Meal Logged' }]), [
    { userId: 'u1', code: 'first-meal', title: 'First Meal Logged' },
  ]);
});
