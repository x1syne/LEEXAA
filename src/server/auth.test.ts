import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSessionToken, hashSessionToken, verifyTelegramInitData } from './auth.js';

const token = '123456789:test-only-bot-token';
const now = 1_800_000_000;
const user = { id: 8_000_000_001, first_name: 'Михаил', username: 'athlete' };

function signed(fields: Record<string, string> = {}) {
  const params = new URLSearchParams({ auth_date: String(now), query_id: 'test-query', user: JSON.stringify(user), ...fields });
  const data = [...params.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  params.set('hash', createHmac('sha256', secret).update(data).digest('hex'));
  return params.toString();
}

describe('Telegram initData', () => {
  it('accepts a signed user with an ID larger than 32 bits', () => {
    expect(verifyTelegramInitData(signed(), token, now)).toEqual(user);
  });

  it('includes the signature field in the bot-token HMAC check', () => {
    expect(verifyTelegramInitData(signed({ signature: 'third-party-signature' }), token, now).id).toBe(user.id);
  });

  it('rejects a user replaced after signing', () => {
    const changed = new URLSearchParams(signed());
    changed.set('user', JSON.stringify({ ...user, id: 42 }));
    expect(() => verifyTelegramInitData(changed.toString(), token, now)).toThrow();
  });

  it('rejects a different bot token', () => {
    expect(() => verifyTelegramInitData(signed(), 'other-bot-token', now)).toThrow();
  });

  it.each(['', 'abc', 'a'.repeat(63), 'z'.repeat(64)])('rejects malformed hash %s', (hash) => {
    const changed = new URLSearchParams(signed());
    changed.set('hash', hash);
    expect(() => verifyTelegramInitData(changed.toString(), token, now)).toThrow();
  });

  it('accepts the exact maximum age and rejects older data', () => {
    expect(verifyTelegramInitData(signed({ auth_date: String(now - 300) }), token, now).id).toBe(user.id);
    expect(() => verifyTelegramInitData(signed({ auth_date: String(now - 301) }), token, now)).toThrow();
  });

  it('allows thirty seconds of clock skew and rejects later data', () => {
    expect(verifyTelegramInitData(signed({ auth_date: String(now + 30) }), token, now).id).toBe(user.id);
    expect(() => verifyTelegramInitData(signed({ auth_date: String(now + 31) }), token, now)).toThrow();
  });

  it.each(['', 'NaN', '1800000000.5', 'Infinity', '-1'])('rejects invalid auth_date %s', (auth_date) => {
    expect(() => verifyTelegramInitData(signed({ auth_date }), token, now)).toThrow();
  });

  it.each(['user', 'auth_date', 'hash', 'query_id'])('rejects duplicate %s parameters', (key) => {
    const changed = new URLSearchParams(signed());
    changed.append(key, changed.get(key)!);
    expect(() => verifyTelegramInitData(changed.toString(), token, now)).toThrow();
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '42', null])('rejects invalid user ID %s', (id) => {
    expect(() => verifyTelegramInitData(signed({ user: JSON.stringify({ ...user, id }) }), token, now)).toThrow();
  });

  it.each(['null', '{}', '[]', '{', JSON.stringify({ id: 42, first_name: 100 })])('rejects invalid user object %s', (value) => {
    expect(() => verifyTelegramInitData(signed({ user: value }), token, now)).toThrow();
  });

  it('returns identity fields only, never a client role', () => {
    expect(verifyTelegramInitData(signed({ user: JSON.stringify({ ...user, role: 'admin' }) }), token, now)).toEqual(user);
  });

  it('rejects an empty bot token and oversized data', () => {
    expect(() => verifyTelegramInitData(signed(), '', now)).toThrow();
    expect(() => verifyTelegramInitData('x'.repeat(16385), token, now)).toThrow();
  });
});

describe('opaque sessions', () => {
  it('generates independent 256-bit base64url tokens', () => {
    const first = createSessionToken();
    const second = createSessionToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(first, 'base64url')).toHaveLength(32);
    expect(first).not.toBe(second);
  });

  it('hashes the token before database storage', () => {
    const value = 'test-session-token';
    expect(hashSessionToken(value)).toBe(createHash('sha256').update(value).digest('hex'));
    expect(hashSessionToken(value)).not.toBe(value);
  });
});
