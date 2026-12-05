import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateTargets, dateKey, mealStreak, weekWindow } from '../src/domain.ts';

test('BMI is rounded to two places and changing the goal adjusts calorie targets', () => {
  const inputs = { age: 25, height: 175, weight: 70, gender: 'male' as const };
  const maintenance = calculateTargets({ ...inputs, goal: 'maintain' });
  assert.equal(maintenance.bmi, 22.86);
  assert.equal(maintenance.bmr, 1674);
  assert.ok(calculateTargets({ ...inputs, goal: 'loss' }).targetCalories < maintenance.targetCalories);
  assert.ok(calculateTargets({ ...inputs, goal: 'muscle' }).targetCalories > maintenance.targetCalories);
});

test('meal streak counts distinct local dates and resets after 24 hours', () => {
  const meals = ['2026-12-03T20:00:00Z', '2026-12-04T19:00:00Z', '2026-12-04T21:00:00Z'].map((s) => new Date(s));
  assert.deepEqual(mealStreak(meals, new Date('2026-12-05T18:00:00Z'), 'Asia/Hebron'), {
    current: 2, longest: 2, lastLogDate: meals[2],
  });
  assert.equal(mealStreak(meals, new Date('2026-12-05T22:00:00Z'), 'Asia/Hebron').current, 0);
});

test('summary period contains seven completed days and starts at a Friday boundary', () => {
  const now = new Date('2026-12-03T22:10:00Z');
  assert.equal(dateKey(now, 'Asia/Hebron'), '2026-12-04');
  assert.deepEqual(weekWindow(now, 'Asia/Hebron'), { start: '2026-11-27', end: '2026-12-04' });
});
