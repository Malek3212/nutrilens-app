export type Biometrics = {
  age: number;
  height: number;
  weight: number;
  gender: 'male' | 'female';
  goal: 'loss' | 'maintain' | 'muscle';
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

export function calculateTargets(biometrics: Biometrics) {
  const { goal } = biometrics;
  const bmi = calculateBmi(biometrics);
  const bmr = calculateBmr(biometrics);
  const adjustment = goal === 'loss' ? -300 : goal === 'muscle' ? 300 : 0;
  const targetCalories = Math.max(1200, Math.round(bmr * 1.35 + adjustment));
  return {
    bmi, bmr, targetCalories,
    targetProtein: Math.round(targetCalories * 0.25 / 4),
    targetCarbs: Math.round(targetCalories * 0.45 / 4),
    targetFat: Math.round(targetCalories * 0.30 / 9),
  };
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
