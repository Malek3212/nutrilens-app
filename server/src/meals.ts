import type { Prisma, PrismaClient } from '@prisma/client';
import { dateKey, shiftDate, weekWindow } from './domain.ts';
import { HttpError } from './errors.ts';
import { calculateStreak } from './streak.ts';

export type MealInput = { name: string; calories: number; protein: number; carbs: number; fat: number; loggedAt?: Date };

export type AchievementMetrics = {
  totalMeals: number;
  longestStreak: number;
};

export type AchievementBadge = {
  code: string;
  title: string;
};

export type AchievementRule = AchievementBadge & {
  description: string;
  isUnlocked(metrics: AchievementMetrics): boolean;
};

/**
 * Pure achievement milestone definitions separated from database persistence (FR-13, BR-06).
 */
export const ACHIEVEMENT_RULES: readonly AchievementRule[] = [
  {
    code: 'first-meal',
    title: 'First Meal Logged',
    description: 'Log your very first meal.',
    isUnlocked: (metrics) => metrics.totalMeals >= 1,
  },
  {
    code: 'seven-day',
    title: '7-Day Streak',
    description: 'Log meals on 7 consecutive calendar days.',
    isUnlocked: (metrics) => metrics.longestStreak >= 7,
  },
  {
    code: 'fifty-meals',
    title: '50 Meals Logged',
    description: 'Reach 50 total logged meals.',
    isUnlocked: (metrics) => metrics.totalMeals >= 50,
  },
];

export function evaluateAchievements(metrics: AchievementMetrics): AchievementBadge[] {
  return ACHIEVEMENT_RULES
    .filter((rule) => rule.isUnlocked(metrics))
    .map(({ code, title }) => ({ code, title }));
}

export function buildTrophyRecords(userId: string, badges: readonly AchievementBadge[]) {
  return badges.map((badge) => ({ userId, code: badge.code, title: badge.title }));
}

function datesWhere(userId: string, start: string, end: string) {
  // The padded UTC range includes the local dates on either side of offset changes.
  return { userId, loggedAt: { gte: new Date(shiftDate(start, -1)), lt: new Date(shiftDate(end, 1)) } };
}

export class MealRepository {
  constructor(private readonly db: PrismaClient, private readonly timezone: string) {}

  list(userId: string, date?: string) {
    if (date) return this.period(userId, date, shiftDate(date, 1));
    return this.db.meal.findMany({ where: { userId }, orderBy: { loggedAt: 'desc' }, take: 100 });
  }

  async period(userId: string, start: string, end: string) {
    const meals = await this.db.meal.findMany({ where: datesWhere(userId, start, end), orderBy: { loggedAt: 'desc' } });
    return meals.filter(({ loggedAt }) => {
      const date = dateKey(loggedAt, this.timezone);
      return date >= start && date < end;
    });
  }

  async get(userId: string, id: string) {
    const meal = await this.db.meal.findFirst({ where: { id, userId } });
    if (!meal) throw new HttpError(404, 'Meal not found.');
    return meal;
  }

  create(userId: string, data: MealInput) {
    return this.mutate(userId, (tx) => tx.meal.create({ data: { ...data, userId } }));
  }

  update(userId: string, id: string, data: Partial<MealInput>) {
    return this.mutate(userId, (tx) => tx.meal.update({ where: { id, userId }, data }), data.loggedAt ? id : undefined);
  }

  remove(userId: string, id: string) {
    return this.mutate(userId, (tx) => tx.meal.delete({ where: { id, userId } }));
  }

  private async syncStreak(tx: Prisma.TransactionClient, userId: string, loggedTimes: Date[], now: Date) {
    const saved = await tx.streak.findUnique({ where: { userId } });
    const streak = calculateStreak(loggedTimes, now, this.timezone, saved?.longest ?? 0);
    await tx.streak.upsert({ where: { userId }, create: { userId, ...streak }, update: streak });
    return streak;
  }

  private async syncTrophies(tx: Prisma.TransactionClient, userId: string, metrics: AchievementMetrics) {
    const earned = evaluateAchievements(metrics);
    if (!earned.length) return;
    await tx.trophy.createMany({
      data: buildTrophyRecords(userId, earned),
      skipDuplicates: true,
    });
  }

  private async syncProgress(tx: Prisma.TransactionClient, userId: string) {
    const now = new Date();
    const rows = await tx.meal.findMany({ where: { userId }, select: { loggedAt: true } });
    const streak = await this.syncStreak(tx, userId, rows.map((row) => row.loggedAt), now);
    await this.syncTrophies(tx, userId, {
      totalMeals: rows.length,
      longestStreak: streak.longest,
    });
  }

  private async mutate<T extends { loggedAt: Date }>(
    userId: string, write: (tx: Prisma.TransactionClient) => Promise<T>, movingId?: string,
  ) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(async (tx) => {
          const previous = movingId ? await tx.meal.findFirst({
            where: { userId, id: movingId }, select: { loggedAt: true },
          }) : null;
          const result = await write(tx);
          // A change can affect both the original and the new Friday-to-Friday week.
          const dates = previous ? [previous.loggedAt, result.loggedAt] : [result.loggedAt];
          const weeks = dates.map(date => new Date(weekWindow(date, this.timezone).end));
          await tx.summary.deleteMany({ where: { userId, weekStart: { in: weeks } } });
          await this.syncProgress(tx, userId);
          return result;
        }, { isolationLevel: 'Serializable' });
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === 'P2025') throw new HttpError(404, 'Meal not found.');
        if (code !== 'P2034' || attempt >= 3) throw error;
      }
    }
  }
}
