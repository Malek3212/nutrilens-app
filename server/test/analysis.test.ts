import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { AnalysisError, analyzeMeal, summarizeMeals } from '../src/analysis.ts';

const originalFetch = globalThis.fetch;
const config = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL', 'OPENAI_TRANSCRIPTION_MODEL'] as const;
const originalEnvironment = new Map(config.map((key) => [key, process.env[key]]));
const meal = { name: 'Rice', grams: 185, calories: 241, protein: 5, carbs: 52, fat: 0.5 };

beforeEach(() => {
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  process.env.OPENAI_API_KEY = 'local-test-key';
  process.env.OPENAI_BASE_URL = 'https://nutrition.example.test/v1/';
  process.env.OPENAI_MODEL = 'test-vision';
  process.env.OPENAI_TRANSCRIPTION_MODEL = 'test-transcription';
  globalThis.fetch = async () => { throw new Error('Unexpected provider request'); };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function completion(content: string) {
  return Response.json({ choices: [{ message: { content } }] });
}

function hasStatus(status: number) {
  return (error: unknown) => error instanceof AnalysisError && error.status === status;
}

test('text analysis requests JSON estimates in the requested language', async () => {
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), 'https://nutrition.example.test/v1/chat/completions');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer local-test-key');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, 'test-vision');
    assert.equal(body.response_format.type, 'json_object');
    assert.match(body.messages[0].content, /Arabic/i);
    assert.match(body.messages[1].content, /rice bowl/);
    return completion(JSON.stringify({ items: [meal] }));
  };

  assert.deepEqual(await analyzeMeal({ type: 'text', text: 'a rice bowl', language: 'ar' }), { items: [meal] });
});

test('photo analysis sends an image data URL to the vision model', async () => {
  const data = Buffer.from([255, 216, 255, 224]).toString('base64');
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    const image = body.messages[1].content.find((item: {type: string}) => item.type === 'image_url');
    assert.equal(image.image_url.url, `data:image/jpeg;base64,${data}`);
    return completion(JSON.stringify({ items: [meal] }));
  };

  assert.deepEqual(await analyzeMeal({ type: 'image', data, mimeType: 'image/jpeg', language: 'en' }), { items: [meal] });
});

test('voice analysis transcribes multipart audio and analyzes the transcript', async () => {
  const inputs: string[] = [];
  globalThis.fetch = async (input, init) => {
    inputs.push(String(input).split('/v1/')[1]);
    if (inputs.length === 1) {
      const form = init?.body as FormData;
      assert.equal(form.get('model'), 'test-transcription');
      const file = form.get('file') as File;
      assert.equal(file.name, 'meal.m4a');
      assert.equal(file.type, 'audio/m4a');
      return Response.json({ text: 'boiled rice' });
    }
    const body = JSON.parse(String(init?.body));
    assert.match(body.messages[1].content, /boiled rice/);
    return completion(JSON.stringify({ items: [meal] }));
  };

  await analyzeMeal({ type: 'audio', data: 'AQID', mimeType: 'audio/m4a', language: 'en' });
  assert.deepEqual(inputs, ['audio/transcriptions', 'chat/completions']);
});

test('rejects a missing key, a blank description, and unsupported uploads', async () => {
  delete process.env.OPENAI_API_KEY;
  await assert.rejects(analyzeMeal({ type: 'text', text: 'rice', language: 'en' }), hasStatus(503));
  await assert.rejects(analyzeMeal({ type: 'text', text: '  ', language: 'en' }), hasStatus(422));
  await assert.rejects(
    analyzeMeal({ type: 'image', data: 'AQID', mimeType: 'text/plain', language: 'en' }),
    hasStatus(422),
  );
  await assert.rejects(
    analyzeMeal({ type: 'image', data: 'not a file!', mimeType: 'image/png', language: 'en' }),
    hasStatus(422),
  );
});

test('distinguishes no food from an invalid or failed provider response', async () => {
  const analyze = () => analyzeMeal({ type: 'text', text: 'something', language: 'en' });
  globalThis.fetch = async () => completion('{"items":[]}');
  await assert.rejects(analyze(), hasStatus(422));
  globalThis.fetch = async () => completion(JSON.stringify({ items: [{ ...meal, calories: -1 }] }));
  await assert.rejects(analyze(), hasStatus(502));
  globalThis.fetch = async () => completion('unexpected response');
  await assert.rejects(analyze(), hasStatus(502));
  globalThis.fetch = async () => Response.json({ error: 'internal provider details' }, { status: 500 });
  await assert.rejects(analyze(), (error: unknown) => (
    hasStatus(502)(error) && !(error as Error).message.includes('internal provider details')
  ));
});

test('weekly summaries send daily nutrient totals without meal names', async () => {
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    assert.match(body.messages[0].content, /English/i);
    assert.doesNotMatch(body.messages[1].content, /rice/i);
    const totals = JSON.parse(body.messages[1].content);
    assert.equal(totals.length, 1);
    assert.equal(totals[0].calories, 482);
    return completion('You logged two meals on one day.');
  };
  const record = { ...meal, loggedAt: new Date('2026-12-01T12:00:00Z') };
  assert.equal(await summarizeMeals([record, record], 'en'), 'You logged two meals on one day.');
  await assert.rejects(summarizeMeals([], 'en'), hasStatus(422));
});

test('weekly summaries keep distinct local dates around midnight', async () => {
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    const totals = JSON.parse(body.messages[1].content);
    assert.deepEqual(totals.map((day: { meals: number }) => day.meals), [1, 1, 1]);
    return completion('Meals were logged on three days.');
  };
  const meals = ['2026-11-27T10:00:00Z', '2026-11-27T22:30:00Z', '2026-11-28T22:30:00Z']
    .map((time) => ({ ...meal, loggedAt: new Date(time) }));
  assert.equal(await summarizeMeals(meals, 'en', 'Asia/Hebron'), 'Meals were logged on three days.');
});

test('Workers AI sends voice to Whisper and the transcript and photo to Gemma', async () => {
  const account = 'a'.repeat(32);
  process.env.CLOUDFLARE_ACCOUNT_ID = account;
  process.env.CLOUDFLARE_API_TOKEN = 'test-cloudflare-token';
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/`;
  const data = Buffer.from('fixture').toString('base64');
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-cloudflare-token');
    const body = JSON.parse(String(init?.body));
    if (calls === 1) {
      assert.equal(String(url), base + 'run/@cf/openai/whisper-large-v3-turbo');
      assert.equal(body.audio, data);
      return Response.json({ success: true, result: { text: 'a bowl of rice' } });
    }
    assert.equal(String(url), base + 'v1/chat/completions');
    assert.equal(body.model, '@cf/google/gemma-4-26b-a4b-it');
    assert.equal(body.max_tokens, 1800);
    assert.equal(body.response_format.type, 'json_object');
    const content = body.messages[1].content;
    if (calls === 2) assert.match(content, /a bowl of rice/);
    else assert.equal(content[1].image_url.url, 'data:image/jpeg;base64,' + data);
    return completion(JSON.stringify({ items: [meal] }));
  };
  await analyzeMeal({ type: 'audio', data, mimeType: 'audio/webm', language: 'ar' });
  await analyzeMeal({ type: 'image', data, mimeType: 'image/jpeg', language: 'en' });
  assert.equal(calls, 3);
});

test('partial Workers AI settings never send the token or input to another provider', async () => {
  process.env.CLOUDFLARE_API_TOKEN = 'test-only';
  const input = {type: 'text', text: 'rice', language: 'en'} as const;
  await assert.rejects(analyzeMeal(input), hasStatus(503));
  process.env.CLOUDFLARE_ACCOUNT_ID = 'invalid/id';
  await assert.rejects(analyzeMeal(input), hasStatus(503));
});

test('Cloudflare gives weekly summaries enough tokens to finish a reply', async () => {
  process.env.CLOUDFLARE_ACCOUNT_ID = 'a'.repeat(32);
  process.env.CLOUDFLARE_API_TOKEN = 'test-only';
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.max_tokens, 1800);
    assert.equal(body.chat_template_kwargs.enable_thinking, false);
    assert.equal(body.response_format, undefined);
    return completion('Meals were logged on three days.');
  };
  const rows = [12, 13, 14].map(day => ({ ...meal, loggedAt: new Date(Date.UTC(2026, 11, day)) }));
  assert.equal(await summarizeMeals(rows, 'en'), 'Meals were logged on three days.');
});
