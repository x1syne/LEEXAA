import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { buildApp } from './app.js';
import { hashSessionToken } from './auth.js';
import type { Store } from './store.js';
import type { Profile } from '../shared/contracts.js';

const origin = 'https://jump.test';
const token = 'a'.repeat(43);
const athlete: Profile = { id: '550e8400-e29b-41d4-a716-446655440000', role: 'athlete', displayName: 'Атлет', standingReachCm: 240, baselineTouchCm: 308, targetTouchCm: 320, timezone: 'Europe/Moscow' };
const headers = { origin, cookie: `lj_session=${token}` };
const makeStore = (profile = athlete) => ({
  getSession: async (hash: string) => hash === hashSessionToken(token) ? profile : null,
  bootstrap: async (owner: Profile) => ({ profile: owner, attempts: [], workouts: [], plans: [], aiAvailable: false }),
  updateProfile: async (userId: string, patch: object) => ({ ...profile, ...patch, id: userId }),
  addAttempt: async (_id: string, input: object, result: object) => ({ ...input, ...result, id: 'attempt', occurredAt: '2026-12-05T00:00:00Z' }),
  listExercises: async () => [],
  close: async () => {},
}) as unknown as Store;

describe('API authorization', () => {
  it('returns 503 instead of inventing data when database is not configured', async () => {
    const app = await buildApp({ origin });
    expect((await app.inject({ url: '/api/bootstrap' })).statusCode).toBe(503);
    await app.close();
  });
  it('requires a valid server session', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    expect((await app.inject({ url: '/api/bootstrap' })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/bootstrap', headers: { cookie: 'lj_session=forged' } })).statusCode).toBe(401);
    await app.close();
  });
  it('uses the owner from the session even with a foreign userId query', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    const response = await app.inject({ url: '/api/bootstrap?userId=someone-else', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().profile.id).toBe(athlete.id);
    await app.close();
  });
  it('denies admin routes to an athlete even if a client supplies role=admin', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    expect((await app.inject({ url: '/api/admin/exercises?role=admin', headers })).statusCode).toBe(403);
    await app.close();
  });
  it('allows the stored admin role to open the exercise library', async () => {
    const app = await buildApp({ origin, store: makeStore({ ...athlete, role: 'admin' }) });
    const response = await app.inject({ url: '/api/admin/exercises', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
    await app.close();
  });
  it('rejects cross-origin and missing-origin writes', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    for (const writeHeaders of [{ cookie: headers.cookie }, { ...headers, origin: 'https://evil.test' }]) {
      expect((await app.inject({ method: 'POST', url: '/api/attempts', headers: writeHeaders, payload: {} })).statusCode).toBe(403);
    }
    await app.close();
  });
  it('rejects missing Origin even when the API prefix is URL-encoded', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    const response = await app.inject({ method: 'POST', url: '/%61pi/attempts', headers: { cookie: headers.cookie },
      payload: { method: 'reach', jumpType: 'standing', standingReachCm: 240, jumpTouchCm: 312, note: '' } });
    expect(response.statusCode).toBe(403);
    await app.close();
  });
  it('does not accept a role or owner ID in profile fields', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    const response = await app.inject({ method: 'PATCH', url: '/api/profile', headers, payload: {
      displayName: 'Спортсмен', standingReachCm: 240, baselineTouchCm: 308, targetTouchCm: 320, timezone: 'Europe/Moscow', role: 'admin',
    } });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

describe('measurement API', () => {
  it('calculates the result on the server from the attempt snapshot', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    const response = await app.inject({ method: 'POST', url: '/api/attempts', headers, payload: {
      method: 'reach', jumpType: 'approach', standingReachCm: 235, jumpTouchCm: 305, note: '',
    } });
    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ standingReachCm: 235, jumpTouchCm: 305, heightCm: 70 });
    await app.close();
  });
  it('rejects an injected height and negative inputs', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    for (const input of [
      { method: 'reach', jumpType: 'standing', standingReachCm: 240, jumpTouchCm: 312, heightCm: 900, note: '' },
      { method: 'flight', jumpType: 'standing', flightTimeS: -0.5, note: '' },
    ]) expect((await app.inject({ method: 'POST', url: '/api/attempts', headers, payload: input })).statusCode).toBe(400);
    await app.close();
  });
  it('uses the same flight-time bounds as the shared calculator', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    const response = await app.inject({ method: 'POST', url: '/api/attempts', headers,
      payload: { method: 'flight', jumpType: 'standing', flightTimeS: 1.7, note: '' } });
    expect(response.statusCode).toBe(201);
    expect(response.json().heightCm).toBeCloseTo(9.80665 * 1.7 ** 2 / 8 * 100);
    await app.close();
  });
  it('shows that AI is unavailable without calling a fake model', async () => {
    const app = await buildApp({ origin, store: makeStore() });
    expect((await app.inject({ method: 'POST', url: '/api/ai', headers, payload: { message: 'Что изменилось?' } })).statusCode).toBe(503);
    await app.close();
  });
});

describe('session and media boundaries', () => {
  it('creates an HttpOnly secure cookie and stores only its hash', async () => {
    let savedHash = '';
    const repository = makeStore();
    repository.createSession = async (_identity, hash) => { savedHash = hash; return athlete; };
    const botToken = 'test-secret';
    const params = new URLSearchParams({ user: JSON.stringify({ id: 100, first_name: 'Атлет', role: 'admin' }), auth_date: String(Math.floor(Date.now() / 1000)) });
    const data = [...params].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
    const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
    params.set('hash', createHmac('sha256', secret).update(data).digest('hex'));
    const app = await buildApp({ origin, store: repository, botToken, secureCookies: true });
    const response = await app.inject({ method: 'POST', url: '/api/session', headers: { origin }, payload: { initData: params.toString() } });
    expect(response.statusCode).toBe(200);
    expect(response.json().role).toBe('athlete');
    const setCookie = String(response.headers['set-cookie']);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Lax');
    const cookieToken = setCookie.match(/lj_session=([^;]+)/)?.[1];
    expect(savedHash).toBe(hashSessionToken(cookieToken!));
    expect(savedHash).not.toBe(cookieToken);
    await app.close();
  });
  it('rejects invalid initData at the HTTP entry point', async () => {
    const app = await buildApp({ origin, store: makeStore(), botToken: 'secret' });
    const response = await app.inject({ method: 'POST', url: '/api/session', headers: { origin }, payload: { initData: 'user=forged' } });
    expect(response.statusCode).toBe(401);
    expect(response.headers['set-cookie']).toBeUndefined();
    await app.close();
  });
  it('does not sign a video belonging to another athlete', async () => {
    const repository = makeStore();
    repository.mediaForViewer = async () => null;
    const app = await buildApp({ origin, store: repository, storage: {
      upload: async () => {}, remove: async () => {}, signedUrl: async () => { throw new Error('Must not sign'); },
    } });
    const response = await app.inject({ url: '/api/media/550e8400-e29b-41d4-a716-446655440001', headers });
    expect(response.statusCode).toBe(404);
    await app.close();
  });
  it('returns a five-minute URL only after the viewer is authorized', async () => {
    const repository = makeStore();
    repository.mediaForViewer = async profile => profile.id === athlete.id ? {
      id: '550e8400-e29b-41d4-a716-446655440001', filename: 'jump.mp4', mimeType: 'video/mp4', bytes: 42, createdAt: new Date().toISOString(), storageKey: 'private/video',
    } : null;
    const app = await buildApp({ origin, store: repository, storage: {
      upload: async () => {}, remove: async () => {}, signedUrl: async (key, expiry) => `https://storage.test/${key}?expiry=${expiry}`,
    } });
    const response = await app.inject({ url: '/api/media/550e8400-e29b-41d4-a716-446655440001', headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ url: 'https://storage.test/private/video?expiry=300', expiresIn: 300 });
    await app.close();
  });
  it('does not accept an invalid video header even when its MIME type says MP4', async () => {
    const app = await buildApp({ origin, store: makeStore({ ...athlete, role: 'admin' }), storage: {
      upload: async () => { throw new Error('Must not upload'); }, remove: async () => {}, signedUrl: async () => '',
    } });
    const boundary = 'lyokha-test-boundary';
    const response = await app.inject({ method: 'POST', url: '/api/admin/media',
      headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="fake.mp4"\r\nContent-Type: video/mp4\r\n\r\nThis is not video\r\n--${boundary}--\r\n`,
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });
});
