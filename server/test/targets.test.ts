import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateCalories, calculateMacros } from '../src/domain.ts';

test('FR-04: calories apply the activity multiplier and the goal adjustment', () => {
  assert.equal(calculateCalories(1598, 'loss'), 1857);
  assert.equal(calculateCalories(1598, 'maintain'), 2157);
  assert.equal(calculateCalories(1598, 'muscle'), 2457);
});

test('FR-04: calories never fall below 1200 kcal', () => {
  assert.equal(calculateCalories(1111, 'loss'), 1200);
  assert.equal(calculateCalories(1112, 'loss'), 1201);
  assert.equal(calculateCalories(800, 'maintain'), 1200);
});

test('FR-04: macros split calories 25/45/30 and convert to whole grams', () => {
  assert.deepEqual(calculateMacros(2000), { targetProtein: 125, targetCarbs: 225, targetFat: 67 });
  assert.deepEqual(calculateMacros(1200), { targetProtein: 75, targetCarbs: 135, targetFat: 40 });
});
