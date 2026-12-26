import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateBmi, calculateBmr, calculateTargets } from '../src/domain.ts';

test('FR-03: BMI is weight over height in metres squared, rounded to two places', () => {
  assert.equal(calculateBmi({ height: 175, weight: 70 }), 22.86);
  assert.equal(calculateBmi({ height: 170, weight: 68 }), 23.53);
  assert.equal(calculateBmi({ height: 200, weight: 80 }), 20);
});

test('FR-03: BMR follows Mifflin-St Jeor and is rounded to a whole kcal', () => {
  const person = { age: 25, height: 175, weight: 70 };
  assert.equal(calculateBmr({ ...person, gender: 'male' }), 1674);
  assert.equal(calculateBmr({ ...person, gender: 'female' }), 1508);
  assert.equal(calculateBmr({ age: 60, height: 150, weight: 50, gender: 'female' }), 977);
});

test('FR-03: calculateTargets returns the same BMI and BMR for every goal', () => {
  const person = { age: 30, height: 170, weight: 68, gender: 'male' as const };
  for (const goal of ['loss', 'maintain', 'muscle'] as const) {
    const result = calculateTargets({ ...person, goal });
    assert.equal(result.bmi, 23.53);
    assert.equal(result.bmr, 1598);
  }
});
