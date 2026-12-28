import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../src/app.ts';
import { hashPassword } from '../src/auth.ts';

test('real PostgreSQL API lifecycle, permissions, admin CRUD and cascade', async () => {
  const dbUrl = process.env.TEST_DATABASE_URL;
  assert.ok(dbUrl, 'Set TEST_DATABASE_URL to an isolated migrated PostgreSQL database');
  const db = new PrismaClient({ datasourceUrl: dbUrl });
  const id = randomUUID();
  const password = 'IntegrationPassword123!';
  const adminEmail = `admin-${id}@nutrilens.test`;
  const userEmail = `user-${id}@nutrilens.test`;
  const otherEmail = `other-${id}@nutrilens.test`;
  const ids: string[] = [];
  const server = createApp(db, { secret: 'integration-secret-long-and-random-enough', timezone: 'UTC' })
    .listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  async function call(method: string, path: string, status: number, token?: string, body?: unknown) {
    const response = await fetch(base + path, {
      method,
      headers: { ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    assert.equal(response.status, status, text);
    return text ? JSON.parse(text) : undefined;
  }
  try {
    const adminRow = await db.login.create({ data: { email: adminEmail, passwordHash: await hashPassword(password),
      role: 'ADMIN', profile: { create: { name: 'Integration Admin' } } } });
    ids.push(adminRow.userId);
    const user = await call('POST', '/auth/register', 201, undefined, {email: userEmail, password, name: 'Owner'});
    ids.push(user.user.id);
    const login = await call('POST', '/auth/login', 200, undefined, { email: userEmail, password });
    assert.equal(login.user.id, user.user.id);
    assert.equal(typeof login.token, 'string');
    const admin = await call('POST', '/auth/login', 200, undefined, { email: adminEmail, password });
    const other = await call('POST', '/admin/users', 201, admin.token, { email: otherEmail, password, name: 'Other' });
    ids.push(other.id);
    const otherLogin = await call('POST', '/auth/login', 200, undefined, { email: otherEmail, password });
    await call('GET', '/meals', 401);
    await call('GET', '/admin/users', 403, login.token);
    const profile = await call('PUT', '/user/profile', 200, login.token,
      { name: 'Owner', age: 25, height: 175, weight: 70, gender: 'male', goal: 'maintain' });
    assert.equal(profile.bmi, 22.86);
    const meal = await call('POST', '/meals', 201, login.token,
      { name: 'Chicken and rice', calories: 525, protein: 66, carbs: 43, fat: 8 });
    await call('GET', `/meals/${meal.id}`, 404, otherLogin.token);
    assert.equal((await call('GET', `/meals/${meal.id}`, 200, login.token)).calories, 525);
    assert.equal((await call('PATCH', `/meals/${meal.id}`, 200, login.token, { calories: 500 })).calories, 500);
    const trends = await call('GET', '/analytics/trends?days=7', 200, login.token);
    assert.equal(trends.days.length, 7);
    assert.equal(trends.days.at(-1).calories, 500);
    assert.equal(trends.days.at(-1).meals, 1);
    assert.deepEqual(trends.statistics, {
      loggedDays: 1, daysOnTarget: 0,
      average: { calories: 500, protein: 66, carbs: 43, fat: 8 },
    });
    assert.equal(trends.streak.current, 1);
    await call('DELETE', `/meals/${meal.id}`, 204, login.token);
    assert.deepEqual(await call('GET', '/meals', 200, login.token), []);
    const ownerId = login.user.id;
    const sample = { name: 'Test rice', calories: 130, protein: 3, carbs: 28, fat: 1 };
    await call('POST', '/meals', 400, login.token, { ...sample, loggedAt: '2099-01-01T12:00:00Z' });
    const weekStart = new Date('2024-01-05T00:00:00Z');
    await db.summary.create({ data: { userId: ownerId, weekStart, language: 'en', summary: 'stale' } });
    const old = await call('POST', '/meals', 201, login.token, { ...sample, loggedAt: '2024-01-05T12:00:00Z' });
    assert.equal(await db.summary.count({ where: { userId: ownerId } }), 0);
    assert.equal((await call('GET', '/meals?date=2024-01-05', 200, login.token))[0].id, old.id);
    await db.summary.create({ data: { userId: ownerId, weekStart, language: 'ar', summary: 'stale' } });
    await call('PATCH', `/meals/${old.id}`, 200, login.token, { loggedAt: '2024-01-12T12:00:00Z' });
    assert.equal(await db.summary.count({ where: { userId: ownerId } }), 0);
    await db.meal.createMany({ data: Array.from({ length: 48 }, (_, i) => ({
      ...sample, userId: ownerId, loggedAt: new Date(Date.UTC(2024, 0, 13 + i % 6, 8)),
    })) });
    const final = await call('POST', '/meals', 201, login.token, { ...sample, loggedAt: '2024-01-18T13:00:00Z' });
    await call('PATCH', `/meals/${final.id}`, 200, login.token, { calories: 140 });
    const progress = await call('GET', '/analytics/trends', 200, login.token);
    assert.equal(progress.totalMeals, 50);
    assert.equal(progress.streak.longest, 7);
    assert.deepEqual(progress.trophies.map((badge: { code: string }) => badge.code).sort(),
      ['fifty-meals', 'first-meal', 'seven-day']);
    await call('PATCH', `/admin/users/${other.id}`, 200, admin.token, { name: 'Updated' });
    assert.equal((await call('GET', `/admin/users/${other.id}`, 200, admin.token)).name, 'Updated');
    await call('PATCH', `/admin/users/${other.id}/status`, 200, admin.token, { suspended: true });
    await call('GET', '/meals', 403, otherLogin.token);
    await call('PATCH', `/admin/users/${other.id}/status`, 200, admin.token, { suspended: false });
    const disposable = await call('POST', '/meals', 201, otherLogin.token,
      {name: 'Egg', calories: 70, protein: 6, carbs: 0.5, fat: 5});
    await call('DELETE', `/admin/users/${other.id}`, 204, admin.token);
    assert.equal(await db.meal.findUnique({where: {id: disposable.id}}), null);
  } finally {
    server.close();
    await db.userProfile.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
