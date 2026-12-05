import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { jwtVerify, SignJWT } from 'jose';

const derive = promisify(scrypt);
const issuer = 'nutrilens-api';

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await derive(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString('hex')}`;
}

// Keep password derivation cost the same for a missing account.
const dummy = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

export async function matchesPassword(password: string, stored = dummy) {
  const [salt, hex] = stored.split(':');
  const expected = Buffer.from(hex, 'hex');
  const key = (await derive(password, salt, 64)) as Buffer;
  return expected.length === key.length && timingSafeEqual(expected, key);
}

export async function makeToken(userId: string, secret: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(issuer)
    .setAudience('nutrilens-mobile')
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(new TextEncoder().encode(secret));
}

export async function tokenSubject(token: string, secret: string) {
  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
    algorithms: ['HS256'], issuer, audience: 'nutrilens-mobile', requiredClaims: ['sub', 'exp'],
  });
  return payload.sub!;
}
