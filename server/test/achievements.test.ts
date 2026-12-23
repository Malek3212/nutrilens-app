import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import { MealRepository } from '../src/meals.ts';

type Award = { userId: string; code: string };
const owner = 'test-owner';
const meal = { name: 'Rice', calories: 130, protein: 3, carbs: 28, fat: 1 };
const day = (n: number) => new Date(Date.UTC(2024, 0, n, 12));

// Exercise the real repository and streak calculation. Capture Prisma writes
// so the tests can check the duplicate policy without a running database.
function fixture(history: Date[] = []) {
  const rows = history.map(loggedAt => ({ loggedAt }));
  const writes: { data: Award[]; skipDuplicates?: boolean }[] = [];
  const tx = {
    meal: {
      create({ data }: { data: { loggedAt: Date; userId: string } }) {
        assert.equal(data.userId, owner);
        rows.push({ loggedAt: data.loggedAt });
        return data;
      },
      findMany({ where }: { where: { userId: string } }) {
        assert.deepEqual(where, { userId: owner });
        return rows;
      },
    },
    summary: { deleteMany: () => undefined },
    streak: { findUnique: () => null, upsert: () => undefined },
    trophy: { createMany: (args: typeof writes[number]) => writes.push(args) },
  };
  const db = {
    $transaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  } as unknown as PrismaClient;
  const repo = new MealRepository(db, 'UTC');
  return async (loggedAt: Date) => {
    writes.length = 0;
    await repo.create(owner, { ...meal, loggedAt });
    assert.equal(writes.length, 1);
    const { data, skipDuplicates } = writes[0];
    assert.equal(skipDuplicates, true, 'Prisma must ignore previously awarded trophies');
    for (const badge of data) assert.equal(badge.userId, owner);
    return data.map(badge => badge.code).sort();
  };
}

test('FR-13: the first meal requests a badge and later writes remain duplicate-safe', async () => {
  const log = fixture();
  assert.deepEqual(await log(day(1)), ['first-meal']);
  assert.deepEqual(await log(day(1)), ['first-meal']);
});

test('FR-13: meal 49 is below the milestone, meal 50 unlocks it', async () => {
  const log = fixture(Array.from({ length: 48 }, () => day(1)));
  assert.deepEqual(await log(day(1)), ['first-meal']);
  assert.deepEqual(await log(day(1)), ['fifty-meals', 'first-meal']);
});

test('FR-13: a second meal on day six cannot substitute for day seven', async () => {
  const log = fixture([1, 2, 3, 4, 5, 6].map(day));
  assert.deepEqual(await log(day(6)), ['first-meal']);
  assert.deepEqual(await log(day(7)), ['first-meal', 'seven-day']);
});

test('FR-13: seven distinct dates with a gap do not earn a streak badge', async () => {
  const log = fixture([1, 2, 3, 5, 6, 7].map(day));
  assert.deepEqual(await log(day(8)), ['first-meal']);
});
