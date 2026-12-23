import type { PrismaClient } from '@prisma/client';
import { summarizeMeals } from './analysis.ts';
import { dateKey, shiftDate, weekWindow } from './domain.ts';
import { HttpError } from './errors.ts';
import type { MealRepository } from './meals.ts';
import { resolveCurrentStreak } from './streak.ts';

export async function analytics(db: PrismaClient, meals: MealRepository, userId: string, days: number, timezone: string) {
  const now = new Date();
  const today = dateKey(now, timezone);
  const start = shiftDate(today, 1 - days);
  const [rows, streak, trophies, totalMeals, profile] = await Promise.all([
    meals.period(userId, start, shiftDate(today, 1)),
    db.streak.findUnique({ where: { userId } }),
    db.trophy.findMany({ where: { userId }, orderBy: { unlockedAt: 'desc' } }),
    db.meal.count({ where: { userId } }),
    db.userProfile.findUniqueOrThrow({ where: { id: userId } }),
  ]);

  const dates = Array.from({ length: days }, (_, index) => ({
    date: shiftDate(start, index), calories: 0, protein: 0, carbs: 0, fat: 0,
  }));
  const totals = new Map(dates.map((day) => [day.date, day]));
  for (const meal of rows) {
    const day = totals.get(dateKey(meal.loggedAt, timezone))!;
    day.calories += meal.calories;
    day.protein += meal.protein;
    day.carbs += meal.carbs;
    day.fat += meal.fat;
  }
  return {
    totalMeals, week: weekWindow(now, timezone),
    days: dates, streak: resolveCurrentStreak(streak, now),
    trophies: trophies.map(({ code, title, unlockedAt }) => ({ code, title, unlockedAt })),
    targets: { calories: profile.targetCalories, protein: profile.targetProtein,
      carbs: profile.targetCarbs, fat: profile.targetFat },
  };
}

type Language = 'en' | 'ar';

export function weeklySummaryService(db: PrismaClient, meals: MealRepository, timezone: string) {
  const pending = new Map<string, Promise<{ summary: string; createdAt: Date }>>();

  async function generate(userId: string, language: Language, start: string, end: string) {
    const weekStart = new Date(`${start}T00:00:00Z`);
    const key = { userId, weekStart, language };
    const cached = await db.summary.findUnique({ where: { userId_weekStart_language: key } });
    if (cached) return { summary: cached.summary, createdAt: cached.createdAt };
    const rows = await meals.period(userId, start, end);
    if (new Set(rows.map(({ loggedAt }) => dateKey(loggedAt, timezone))).size < 3) {
      throw new HttpError(422, 'Log meals on at least three days in the latest completed week.');
    }
    const summary = await summarizeMeals(rows, language, timezone);
    const value = await db.summary.upsert({
      where: { userId_weekStart_language: key }, create: { ...key, summary }, update: {},
      select: { summary: true, createdAt: true },
    });
    return value;
  }

  function get(userId: string, language: Language, now = new Date()) {
    const { start, end } = weekWindow(now, timezone);
    const id = `${userId}:${language}:${start}`;
    const running = pending.get(id);
    if (running) return running;
    const task = generate(userId, language, start, end).finally(() => pending.delete(id));
    pending.set(id, task);
    return task;
  }
  return { get };
}
