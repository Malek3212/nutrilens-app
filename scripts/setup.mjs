import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const password = randomBytes(24).toString('hex');
const secret = randomBytes(48).toString('hex');
const content = example
  .replace(/^POSTGRES_PASSWORD=$/m, `POSTGRES_PASSWORD=${password}`)
  .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${secret}`);
try {
  writeFileSync(new URL('../.env', import.meta.url), content, { flag: 'wx', mode: 0o600 });
  console.log('Created local .env. Add an AI key there only if enabling AI features.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Existing .env is ready to use.');
}
