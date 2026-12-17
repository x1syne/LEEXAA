import {registerClub} from './club.js';
import {publicScores} from '../shared/club.js';
import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { verifyTelegramInitData, createSessionToken, hashSessionToken } from './auth.js';
import { StoreError, type Store } from './store.js';
import { calcJump, volumeKgReps } from '../domain/metrics.js';
import type { Profile } from '../shared/contracts.js';

declare module 'fastify' { interface FastifyRequest { profile: Profile | null } }
export interface VideoStorage {
  upload(key: string, data: Buffer, mimeType: string): Promise<void>;
  remove(key: string): Promise<void>;
  signedUrl(key: string, expiresIn: number): Promise<string>;
}
export interface AppOptions {
  origin?: string;
  store?: Store;
  botToken?: string;
  storage?: VideoStorage;
  secureCookies?: boolean;
  deviceSecret?: string;
  logger?: boolean;
}
const uuid = z.uuid();
const nullableCm = z.number().min(50).max(500).nullable();
const profileSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(80),
  standingReachCm: z.number().min(50).max(350).nullable(), baselineTouchCm: nullableCm, targetTouchCm: nullableCm,
  timezone: z.string().max(80).refine(tz => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }),
}).refine(p => p.baselineTouchCm === null || p.targetTouchCm === null || p.targetTouchCm > p.baselineTouchCm,
  { message: 'Цель должна быть выше стартового касания' });
const jumpBase = { jumpType: z.enum(['standing', 'approach']), note: z.string().max(2000) };
const jumpSchema = z.discriminatedUnion('method', [
  z.strictObject({ ...jumpBase, method: z.literal('reach'), standingReachCm: z.number(), jumpTouchCm: z.number() }),
  z.strictObject({ ...jumpBase, method: z.literal('flight'), flightTimeS: z.number() }),
]);
const draftSchema = z.strictObject({ title: z.string().trim().min(1).max(120), category: z.enum(['strength', 'jump', 'mobility']),
  cues: z.string().max(5000), mediaId: uuid.nullable() });
const workoutSchema = z.strictObject({ id: uuid, planId: uuid, planVersion: z.number().int().positive(),
  sets: z.array(z.strictObject({ exerciseVersionId: uuid, setIndex: z.number().int().min(0).max(99),
    reps: z.number().int().positive().max(1000), loadKg: z.number().min(0).max(1000) })).min(1).max(500),
  note: z.string().max(2000), rpe: z.number().min(1).max(10) });
const cookieName = 'lj_session';
const videoLimit = 100 * 1024 * 1024;

export async function buildApp(options: AppOptions = {}) {
  const origin = new URL(options.origin ?? 'http://127.0.0.1:5173').origin;
  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 128 * 1024 });
  await app.register(cookie,options.deviceSecret?{secret:options.deviceSecret}:{});
  await app.register(multipart, { limits: { fileSize: videoLimit, files: 1, fields: 0, parts: 1 } });
  await app.register(rateLimit, { global: true, max: 180, timeWindow: '1 minute' });
  app.decorateRequest('profile', null);
  const store = () => {
    if (!options.store) throw new StoreError(503, 'База данных ещё не подключена');
    return options.store;
  };
  const session = async (request: FastifyRequest) => {
    const repository = store();
    const token = request.cookies[cookieName];
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new StoreError(401, 'Откройте приложение через Telegram');
    const profile = await repository.getSession(hashSessionToken(token));
    if (!profile) throw new StoreError(401, 'Сессия истекла, откройте приложение снова');
    request.profile = profile;
  };
  const admin = async (request: FastifyRequest) => {
    await session(request);
    if (request.profile?.role !== 'admin') throw new StoreError(403, 'Нужны права администратора');
  };
  const idFrom = (request: FastifyRequest) => uuid.parse((request.params as { id: string }).id);
  const owner = (request: FastifyRequest) => request.profile!;
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'same-origin');
    if (request.routeOptions.url?.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== origin)
      throw new StoreError(403, 'Недопустимый источник запроса');
  });
  app.setErrorHandler((error: unknown, request, reply) => {
    if (error instanceof z.ZodError) return reply.code(400).send({ error: 'Проверьте заполненные поля' });
    if (error instanceof StoreError) return reply.code(error.statusCode).send({ error: error.message });
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return reply.code(status).send({ error: status === 413 ? 'Файл слишком большой' : 'Некорректный запрос' });
    request.log.error({ err: error }, 'API request failed');
    return reply.code(503).send({ error: 'Сервис временно недоступен' });
  });
  app.get('/api/health', async () => ({ configured: Boolean(options.store), deviceDiary:Boolean(options.deviceSecret), telegramConfigured: Boolean(options.botToken), storageConfigured: Boolean(options.storage) }));
  app.post('/api/session', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (!options.botToken) throw new StoreError(503, 'Telegram-авторизация ещё не подключена');
    const { initData } = z.strictObject({ initData: z.string().min(1).max(16384) }).parse(request.body);
    let user;
    try { user = verifyTelegramInitData(initData, options.botToken); }
    catch { throw new StoreError(401, 'Telegram-подпись не прошла проверку'); }
    const token = createSessionToken();
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    if(options.deviceSecret){
      const id=createHash('sha256').update('telegram:'+user.id).digest('hex');
      reply.setCookie(cookieName,id+'.'+expires.getTime(),{signed:true,httpOnly:true,secure:true,sameSite:'none',path:'/api',expires});
      return {device:true,id,displayName:user.first_name};
    }
    const profile = await store().createSession(user, hashSessionToken(token), expires);
    reply.setCookie(cookieName, token, { httpOnly: true, secure: options.secureCookies ?? false, sameSite: 'lax', path: '/api', expires });
    return profile;
  });
  app.post('/api/logout', { preHandler: options.deviceSecret?undefined:session }, async (request, reply) => {
    if(!options.deviceSecret)await store().deleteSession(hashSessionToken(request.cookies[cookieName]!));
    reply.clearCookie(cookieName, { path: '/api', secure: options.secureCookies ?? false, sameSite: 'lax', httpOnly: true });
    return { ok: true };
  });
  registerClub(app,{
    demo:false,
    device:Boolean(options.deviceSecret),
    authenticate:async request=>{
      if(options.deviceSecret){
        const result=request.unsignCookie(request.cookies[cookieName]||'');
        const [id,expiry]=(result.value||'').split('.');
        if(!result.valid||!/^[a-f0-9]{64}$/.test(id)||!(Number(expiry)>Date.now()))throw new StoreError(401,'Открой приложение в Telegram');
        return id;
      }
      await session(request);return owner(request).id
    },
    scores:async request=>publicScores((await store().bootstrap(owner(request))).attempts,owner(request).timezone)
  });
  app.get('/api/bootstrap', { preHandler: session }, async request => store().bootstrap(owner(request)));
  app.patch('/api/profile', { preHandler: session }, async request => store().updateProfile(owner(request).id, profileSchema.parse(request.body)));
  app.post('/api/attempts', { preHandler: session }, async (request, reply) => {
    const input = jumpSchema.parse(request.body);
    let result;
    try { result = calcJump(input); } catch { throw new StoreError(400, 'Проверьте значения замера'); }
    return reply.code(201).send(await store().addAttempt(owner(request).id, input, result));
  });
  app.post('/api/workouts', { preHandler: session }, async (request, reply) => {
    const input = workoutSchema.parse(request.body);
    return reply.code(201).send(await store().saveWorkout(owner(request).id, input, volumeKgReps(input.sets)));
  });
  app.post('/api/ai', { preHandler: session }, async () => { throw new StoreError(503, 'AI-ассистент ещё не подключён'); });
  app.get('/api/admin/exercises', { preHandler: admin }, async () => store().listExercises());
  app.post('/api/admin/exercises', { preHandler: admin }, async (request, reply) =>
    reply.code(201).send(await store().saveExercise(owner(request).id, null, draftSchema.parse(request.body))));
  app.put('/api/admin/exercises/:id', { preHandler: admin }, async request =>
    store().saveExercise(owner(request).id, idFrom(request), draftSchema.parse(request.body)));
  app.post('/api/admin/exercises/:id/publish', { preHandler: admin }, async request =>
    store().publishExercise(owner(request).id, idFrom(request)));
  app.post('/api/admin/exercises/:id/archive', { preHandler: admin }, async request => {
    await store().archiveExercise(owner(request).id, idFrom(request)); return { ok: true };
  });
  app.get('/api/admin/media', { preHandler: admin }, async () => store().listMedia());
  app.post('/api/admin/media', { preHandler: admin, bodyLimit: videoLimit + 1024 * 1024,
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (!options.storage) throw new StoreError(503, 'Хранилище видео ещё не подключено');
    const file = await request.file();
    if (!file || file.fieldname !== 'file') throw new StoreError(400, 'Выберите видео');
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(file.mimetype)) throw new StoreError(400, 'Поддерживаются MP4, MOV и WebM');
    const buffer = await file.toBuffer();
    const validHeader = file.mimetype === 'video/webm'
      ? buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
      : buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';
    if (!validHeader) throw new StoreError(400, 'Файл не похож на видео указанного формата');
    const id = randomUUID();
    const storageKey = `${owner(request).id}/${id}`;
    await options.storage.upload(storageKey, buffer, file.mimetype);
    try {
      const filename = file.filename.split(/[\\/]/).at(-1)?.slice(0, 240) || 'Видео';
      const asset = await store().addMedia(owner(request).id, { id, filename, mimeType: file.mimetype, bytes: buffer.length,
        createdAt: new Date().toISOString(), storageKey });
      return reply.code(201).send(asset);
    } catch (error) {
      await options.storage.remove(storageKey).catch(cleanupError => request.log.error({ err: cleanupError }, 'Orphan video cleanup failed'));
      throw error;
    }
  });
  app.get('/api/media/:id', { preHandler: session }, async request => {
    if (!options.storage) throw new StoreError(503, 'Хранилище видео ещё не подключено');
    const media = await store().mediaForViewer(owner(request), idFrom(request));
    if (!media) throw new StoreError(404, 'Видео не найдено');
    return { url: await options.storage.signedUrl(media.storageKey, 300), expiresIn: 300 };
  });
  app.addHook('onClose', async () => options.store?.close());
  return app;
}
