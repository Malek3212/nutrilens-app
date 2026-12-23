import cors from 'cors';
import express from 'express';
import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Login, PrismaClient, UserProfile } from '@prisma/client';
import { AnalysisError, analyzeMeal } from './analysis.ts';
import { hashPassword, makeToken, matchesPassword, tokenSubject } from './auth.ts';
import { calculateTargets } from './domain.ts';
import { HttpError } from './errors.ts';
import { analytics, weeklySummaryService } from './insights.ts';
import { MealRepository } from './meals.ts';

type Account = Login & { profile: UserProfile };
type Options = { secret: string; timezone: string; corsOrigins?: string[]; aiLimits?: boolean };

const uuid = z.uuid();
const name = z.string().trim().min(1).max(150);
const profileName = name.max(80);
const email = z.email().max(120).transform((value) => value.toLowerCase());
const password = z.string().min(8).max(128);
const credentials = z.object({ email, password });
const signup = credentials.extend({ name: profileName.optional() });
const bios = z.object({
  name: profileName, age: z.number().int().min(12).max(100), height: z.number().min(80).max(250),
  weight: z.number().min(30).max(300), gender: z.enum(['male', 'female']),
  goal: z.enum(['loss', 'maintain', 'muscle']),
});
const meal = z.object({
  name, calories: z.number().min(1).max(25000), protein: z.number().min(0).max(2000),
  carbs: z.number().min(0).max(3000), fat: z.number().min(0).max(2000),
  loggedAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value))
    .refine((value) => value.getTime() <= Date.now(), 'Meal date cannot be in the future.').optional(),
});
const language = z.enum(['en', 'ar']).default('en');
const mediaData = z.base64().max(7_000_000);
const analysis = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().trim().min(2).max(2000), language }),
  z.object({ type: z.literal('image'), data: mediaData,
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']), language }),
  z.object({ type: z.literal('audio'), data: mediaData,
    mimeType: z.enum(['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/mpeg', 'audio/webm', 'audio/wav', 'audio/ogg']), language }),
]);
const passwordError = 'Email or password is incorrect.';

function publicAccount(row: Account) {
  const { userId: id, email, role, suspended, profile: { name } } = row;
  return { id, email, role, suspended, name };
}

function authRateLimit(limit: number, windowMs: number) {
  return rateLimit({ limit, windowMs, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => { res.status(429).json({ error: 'Too many requests. Try again shortly.' }); } });
}

export function createApp(db: PrismaClient, options: Options) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.RENDER === 'true') app.set('trust proxy', 1);
  if (process.env.WEB_ROOT) app.use(express.static(process.env.WEB_ROOT));
  app.use(cors({
    origin: (origin, callback) => {
      const localOrigin = !!origin && /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin);
      callback(null, !origin || localOrigin || !!options.corsOrigins?.includes(origin));
    },
  }));
  const api = express.Router();
  const meals = new MealRepository(db, options.timezone);
  const summaries = weeklySummaryService(db, meals, options.timezone);
  const smallBody = express.json({ limit: '32kb' });
  const authLimit = authRateLimit(25, 15 * 60_000);
  const aiLimit = options.aiLimits === false ? (_req: Request, _res: Response, next: NextFunction) => next() :
    authRateLimit(18, 60_000);

  const createAccount = async (input: z.output<typeof signup>) => db.login.create({
    data: { email: input.email, passwordHash: await hashPassword(input.password),
      profile: { create: { name: input.name ?? input.email.split('@')[0].slice(0, 80) } } },
    include: { profile: true },
  });
  const responseSession = async (row: Account) => ({
    user: publicAccount(row), token: await makeToken(row.userId, options.secret),
  });
  const actor = (response: Response): Account => response.locals.actor;

  api.get('/health', async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: 'ok' });
  });
  api.post('/auth/register', authLimit, smallBody, async (req, res) => {
    const row = await createAccount(signup.parse(req.body));
    res.status(201).json(await responseSession(row));
  });
  api.post('/auth/login', authLimit, smallBody, async (req, res) => {
    const input = credentials.parse(req.body);
    const row = await db.login.findUnique({ where: { email: input.email }, include: { profile: true } });
    const matches = await matchesPassword(input.password, row?.passwordHash);
    if (!row || !matches) throw new HttpError(401, passwordError);
    if (row.suspended) throw new HttpError(403, 'Account is suspended.');
    res.json(await responseSession(row));
  });
  api.use(async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw new HttpError(401, 'Sign in to continue.');
    const subject = await tokenSubject(token, options.secret).catch(() => null);
    if (!subject || !uuid.safeParse(subject).success) throw new HttpError(401, 'Session expired or invalid.');
    const row = await db.login.findUnique({ where: { userId: subject }, include: { profile: true } });
    if (!row) throw new HttpError(401, 'Session expired or invalid.');
    if (row.suspended) throw new HttpError(403, 'Account is suspended.');
    res.locals.actor = row;
    next();
  });

  api.post('/ai/analyze-meal', aiLimit, express.json({ limit: '8mb' }), async (req, res) => {
    res.json(await analyzeMeal(analysis.parse(req.body)));
  });
  api.get('/ai/weekly-summary', aiLimit, async (req, res) => {
    res.json(await summaries.get(actor(res).userId, language.parse(req.query.language)));
  });
  api.use(smallBody);
  api.get('/user/profile', (_req, res) => { res.json(actor(res).profile); });
  api.put('/user/profile', async (req, res) => {
    const values = bios.parse(req.body);
    res.json(await db.userProfile.update({
      where: { id: actor(res).userId }, data: { ...values, ...calculateTargets(values) },
    }));
  });

  api.get('/meals', async (req, res) => {
    const date = z.iso.date().optional().parse(req.query.date);
    res.json(await meals.list(actor(res).userId, date));
  });
  api.post('/meals', async (req, res) => {
    res.status(201).json(await meals.create(actor(res).userId, meal.parse(req.body)));
  });
  api.get('/meals/:id', async (req, res) => {
    res.json(await meals.get(actor(res).userId, uuid.parse(req.params.id)));
  });
  api.patch('/meals/:id', async (req, res) => {
    const data = meal.partial().refine((value) => Object.keys(value).length > 0, 'Specify at least one change.').parse(req.body);
    res.json(await meals.update(actor(res).userId, uuid.parse(req.params.id), data));
  });
  api.delete('/meals/:id', async (req, res) => {
    await meals.remove(actor(res).userId, uuid.parse(req.params.id));
    res.sendStatus(204);
  });
  api.get('/analytics/trends', async (req, res) => {
    const days = z.coerce.number().int().min(1).max(30).default(7).parse(req.query.days);
    res.json(await analytics(db, meals, actor(res).userId, days, options.timezone));
  });

  api.use('/admin', (_req, res, next) => {
    if (actor(res).role !== 'ADMIN') throw new HttpError(403, 'Administrator access is required.');
    next();
  });
  api.get('/admin/users', async (_req, res) => {
    const rows = await db.login.findMany({ where: { role: 'USER' }, orderBy: { email: 'asc' },
      include: { profile: true } });
    res.json(rows.map(publicAccount));
  });
  api.post('/admin/users', async (req, res) => {
    const row = await createAccount(signup.parse(req.body));
    res.status(201).json(publicAccount(row));
  });
  api.get('/admin/users/:id', async (req, res) => {
    const userId = uuid.parse(req.params.id);
    const row = await db.login.findUniqueOrThrow({ where: { userId, role: 'USER' }, include: { profile: true } });
    res.json(publicAccount(row));
  });
  api.patch('/admin/users/:id', async (req, res) => {
    const userId = uuid.parse(req.params.id);
    const changes = z.object({ name: profileName.optional(), email: email.optional() })
      .refine((value) => value.name !== undefined || value.email !== undefined, 'Specify at least one change.').parse(req.body);
    const row = await db.login.update({
      where: { userId, role: 'USER' },
      data: { email: changes.email, profile: changes.name === undefined ? undefined : { update: { name: changes.name } } },
      include: { profile: true },
    });
    res.json(publicAccount(row));
  });
  api.patch('/admin/users/:id/status', async (req, res) => {
    const userId = uuid.parse(req.params.id);
    const row = await db.login.update({
      where: { userId, role: 'USER' }, data: z.object({ suspended: z.boolean() }).parse(req.body),
      include: { profile: true },
    });
    res.json(publicAccount(row));
  });
  api.delete('/admin/users/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    await db.userProfile.delete({ where: { id, login: { is: { role: 'USER' } } } });
    res.sendStatus(204);
  });

  app.use('/api/v1', api);
  app.use((_req, res) => { res.status(404).json({ error: 'Route not found.' }); });
  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError || error instanceof AnalysisError) {
      res.status(error.status).json({ error: error.message });
    } else if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      const field = issue?.path.join('.');
      res.status(400).json({ error: field ? `${field}: ${issue.message}` : issue?.message ?? 'Invalid request.' });
    } else if (error.code === 'P2002') {
      res.status(409).json({ error: 'This email is already registered.' });
    } else if (error.code === 'P2025') {
      res.status(404).json({ error: 'Record not found.' });
    } else if (error.type === 'entity.too.large' || error.type === 'entity.parse.failed') {
      const large = error.type === 'entity.too.large';
      res.status(large ? 413 : 400).json({ error: large ? 'File or request is too large.' : 'Invalid JSON.' });
    } else {
      console.error('API request failed:', error.code ?? error.name ?? 'unknown');
      res.status(500).json({ error: 'The server could not complete the request.' });
    }
  };
  app.use(onError);
  return app;
}
