import { dateKey } from './domain.ts';

type Nutrients = { calories: number; protein: number; carbs: number; fat: number };
type LoggedMeal = Nutrients & { loggedAt: Date };
export type DayTotals = Nutrients & { date: string; meals: number };

// A day is on target when its calories are within 10% of the daily target.
const targetTolerance = 0.1;

export function emptyDay(date: string): DayTotals {
  return { date, meals: 0, calories: 0, protein: 0, carbs: 0, fat: 0 };
}

/** Adds up meals per local calendar day, oldest first. Days without meals are left out (FR-07, FR-08). */
export function dailyTotals(meals: LoggedMeal[], timezone: string): DayTotals[] {
  const totals = new Map<string, DayTotals>();
  for (const meal of meals) {
    const date = dateKey(meal.loggedAt, timezone);
    const day = totals.get(date) ?? emptyDay(date);
    day.meals += 1;
    day.calories += meal.calories;
    day.protein += meal.protein;
    day.carbs += meal.carbs;
    day.fat += meal.fat;
    totals.set(date, day);
  }
  return [...totals.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Statistics for a period (FR-07). Averages use logged days only, because a day
 * without meals means nothing was recorded rather than nothing was eaten.
 */
export function periodStatistics(days: DayTotals[], targetCalories: number | null) {
  const logged = days.filter((day) => day.meals > 0);
  const average = (key: keyof Nutrients) => logged.length
    ? Math.round(10 * logged.reduce((sum, day) => sum + day[key], 0) / logged.length) / 10
    : 0;
  return {
    loggedDays: logged.length,
    daysOnTarget: targetCalories === null ? null : logged.filter(({ calories }) =>
      Math.abs(calories - targetCalories) <= targetCalories * targetTolerance).length,
    average: {
      calories: average('calories'), protein: average('protein'),
      carbs: average('carbs'), fat: average('fat'),
    },
  };
}
