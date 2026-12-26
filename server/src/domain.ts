export type Biometrics = {
  age: number;
  height: number;
  weight: number;
  gender: 'male' | 'female';
  goal: 'loss' | 'maintain' | 'muscle';
};

const activityMultiplier = 1.35;
const minimumCalories = 1200;
const goalAdjustments: Record<Biometrics['goal'], number> = { loss: -300, maintain: 0, muscle: 300 };
// Share of daily calories and energy density (kcal per gram) of each macronutrient.
const macroSplit = {
  protein: { share: 0.25, kcalPerGram: 4 },
  carbs: { share: 0.45, kcalPerGram: 4 },
  fat: { share: 0.30, kcalPerGram: 9 },
};

/** Body mass index: weight (kg) / height (m) squared, rounded to two places (FR-03). */
export function calculateBmi({ height, weight }: Pick<Biometrics, 'height' | 'weight'>) {
  const heightInMetres = height / 100;
  return Number((weight / heightInMetres ** 2).toFixed(2));
}

/** Basal metabolic rate in kcal per day, using the Mifflin-St Jeor equation (FR-03). */
export function calculateBmr({ age, height, weight, gender }: Omit<Biometrics, 'goal'>) {
  const genderOffset = gender === 'male' ? 5 : -161;
  return Math.round(10 * weight + 6.25 * height - 5 * age + genderOffset);
}

/** Daily calorie target: BMR with activity and goal applied, never below the minimum (FR-04). */
export function calculateCalories(bmr: number, goal: Biometrics['goal']) {
  return Math.max(minimumCalories, Math.round(bmr * activityMultiplier + goalAdjustments[goal]));
}

/** Daily macronutrient targets in whole grams for a calorie target (FR-04). */
export function calculateMacros(calories: number) {
  const grams = ({ share, kcalPerGram }: { share: number; kcalPerGram: number }) =>
    Math.round(calories * share / kcalPerGram);
  return {
    targetProtein: grams(macroSplit.protein),
    targetCarbs: grams(macroSplit.carbs),
    targetFat: grams(macroSplit.fat),
  };
}

/** Combines all profile calculations saved with the user (FR-03, FR-04). */
export function calculateTargets(biometrics: Biometrics) {
  const bmi = calculateBmi(biometrics);
  const bmr = calculateBmr(biometrics);
  const targetCalories = calculateCalories(bmr, biometrics.goal);
  return { bmi, bmr, targetCalories, ...calculateMacros(targetCalories) };
}

const dayMs = 24 * 60 * 60 * 1000;
const formatters = new Map<string, Intl.DateTimeFormat>();

export function dateKey(date: Date, timezone: string) {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    formatters.set(timezone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
}

export function weekWindow(now: Date, timezone: string) {
  const day = dateKey(now, timezone);
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const end = shiftDate(day, -((weekday + 2) % 7));
  return { start: shiftDate(end, -7), end };
}

export { mealStreak } from './streak.ts';
