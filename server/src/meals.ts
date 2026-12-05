import type { Prisma, PrismaClient } from '@prisma/client';
import { dateKey, mealStreak, shiftDate } from './domain.ts';
import { HttpError } from './errors.ts';

export type MealInput = { name: string; calories: number; protein: number; carbs: number; fat: number; loggedAt?: Date };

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
    return this.mutate(userId, (tx) => tx.meal.update({ where: { id, userId }, data }));
  }

  remove(userId: string, id: string) {
    return this.mutate(userId, (tx) => tx.meal.delete({ where: { id, userId } }));
  }

  private async mutate<T>(userId: string, write: (tx: Prisma.TransactionClient) => Promise<T>) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.$transaction(async (tx) => {
          const result = await write(tx);
          const now = new Date();
          const rows = await tx.meal.findMany({ where: { userId }, select: { loggedAt: true } });
          const streak = mealStreak(rows.map((row) => row.loggedAt), now, this.timezone);
          const saved = await tx.streak.findUnique({ where: { userId } });
          streak.longest = Math.max(streak.longest, saved?.longest ?? 0);
          await tx.streak.upsert({ where: { userId }, create: { userId, ...streak }, update: streak });
          const earned = [];
          if (rows.length >= 1) earned.push({ code: 'first-meal', title: 'First Meal Logged' });
          if (streak.longest >= 7) earned.push({ code: 'seven-day', title: '7-Day Streak' });
          if (rows.length >= 50) earned.push({ code: 'fifty-meals', title: '50 Meals Logged' });
          if (earned.length) await tx.trophy.createMany({ data: earned.map((badge) => ({ ...badge, userId })), skipDuplicates: true });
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
