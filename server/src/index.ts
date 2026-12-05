import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { config } from 'dotenv';
import { createApp } from './app.ts';
import { dateKey } from './domain.ts';
import { HttpError } from './errors.ts';
import { weeklySummaryService } from './insights.ts';
import { MealRepository } from './meals.ts';

const envPath = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envPath)) config({ path: envPath, quiet: true });
const secret = process.env.JWT_SECRET;
if (!process.env.DATABASE_URL || !secret || new TextEncoder().encode(secret).length < 32) {
  throw new Error('Set DATABASE_URL and a JWT_SECRET of at least 32 bytes in the root .env file.');
}
const timezone = process.env.APP_TIMEZONE || 'Asia/Hebron';
dateKey(new Date(), timezone);
const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('Invalid API port.');
const db = new PrismaClient();
await db.$connect();
const corsOrigins = process.env.CORS_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean);
const app = createApp(db, { secret, timezone, corsOrigins });
const server = app.listen(port, '0.0.0.0', () => console.log(`NutriLens API on port ${port}`));

let timer: ReturnType<typeof setInterval> | undefined;
if (process.env.ENABLE_FRIDAY_JOB === '1' && process.env.OPENAI_API_KEY) {
  const summary = weeklySummaryService(db, new MealRepository(db, timezone), timezone);
  let lastRun = '';
  let running = false;
  const checkFriday = async () => {
    const today = dateKey(new Date(), timezone);
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    if (weekday !== 5 || today === lastRun || running) return;
    running = true;
    try {
      const users = await db.login.findMany({ where: { role: 'USER', suspended: false }, select: { userId: true } });
      lastRun = today;
      for (const { userId } of users) {
        try {
          await summary.get(userId, 'en');
        } catch (error) {
          if (!(error instanceof HttpError && error.status === 422)) {
            console.error('Friday summary generation failed for an account.');
          }
        }
      }
    } finally {
      running = false;
    }
  };
  const run = () => { void checkFriday().catch(() => console.error('Friday job could not fetch accounts.')); };
  run();
  timer = setInterval(run, 60_000).unref();
}

function shutdown() {
  if (timer) clearInterval(timer);
  server.close(() => { void db.$disconnect(); });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
