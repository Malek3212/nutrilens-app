import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateTargets } from '../src/domain.ts';

const profile = { age: 30, height: 170, weight: 68 };
// Fixed examples: BMR is rounded before the activity multiplier is applied.
// Each row lists gender, goal, BMR, calories, then protein, carbs and fat in grams.
const cases = [
  ['male',   'loss',     1598, 1857, 116, 209, 62],
  ['male',   'maintain', 1598, 2157, 135, 243, 72],
  ['male',   'muscle',   1598, 2457, 154, 276, 82],
  ['female', 'loss',     1432, 1633, 102, 184, 54],
  ['female', 'maintain', 1432, 1933, 121, 217, 64],
  ['female', 'muscle',   1432, 2233, 140, 251, 74],
] as const;

for (const [gender, goal, bmr, kcal, protein, carbs, fat] of cases) {
  test(`FR-04: daily targets for ${gender}, ${goal}`, () => {
    const result = calculateTargets({ ...profile, gender, goal });
    assert.equal(result.bmr, bmr);
    assert.equal(result.targetCalories, kcal);
    assert.equal(result.targetProtein, protein);
    assert.equal(result.targetCarbs, carbs);
    assert.equal(result.targetFat, fat);
  });
}

test('FR-04: macros use the 1200 kcal floor when the calculated budget falls below it', () => {
  const result = calculateTargets({
    age: 60, height: 150, weight: 50, gender: 'female', goal: 'loss',
  });
  assert.equal(result.targetCalories, 1200);
  assert.equal(result.targetProtein, 75);
  assert.equal(result.targetCarbs, 135);
  assert.equal(result.targetFat, 40);
});

test('FR-04: BMR is rounded before the activity multiplier', () => {
  const result = calculateTargets({
    age: 30, height: 170, weight: 69, gender: 'male', goal: 'maintain',
  });
  assert.equal(result.bmr, 1608);
  assert.equal(result.targetCalories, 2171);
});