import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import fastifyStatic from '@fastify/static';
import { buildApp, type VideoStorage } from './app.js';
import { PgStore } from './store.js';

if (existsSync('.env')) process.loadEnvFile();

const production = process.env.NODE_ENV === 'production';
if (production && (!process.env.PUBLIC_ORIGIN || !process.env.DATABASE_URL || !process.env.TELEGRAM_BOT_TOKEN))
  throw new Error('Production requires PUBLIC_ORIGIN, DATABASE_URL and TELEGRAM_BOT_TOKEN');
if (production && new URL(process.env.PUBLIC_ORIGIN!).protocol !== 'https:')
  throw new Error('Production PUBLIC_ORIGIN must use HTTPS');

let storage: VideoStorage | undefined;
if (process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = client.storage.from('exercise-videos');
  storage = {
    async upload(key, data, mimeType) {
      const { error } = await bucket.upload(key, data, { contentType: mimeType, upsert: false });
      if (error) throw error;
    },
    async remove(key) { const { error } = await bucket.remove([key]); if (error) throw error; },
    async signedUrl(key, expiresIn) {
      const { data, error } = await bucket.createSignedUrl(key, expiresIn);
      if (error) throw error;
      return data.signedUrl;
    },
  };
}
const app = await buildApp({
  origin: process.env.PUBLIC_ORIGIN, store: process.env.DATABASE_URL ? new PgStore(process.env.DATABASE_URL) : undefined,
  botToken: process.env.TELEGRAM_BOT_TOKEN, storage, secureCookies: production, logger: true,
});
const dist = resolve('dist');
if (existsSync(resolve(dist, 'index.html'))) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((request, reply) => request.url.startsWith('/api/')
    ? reply.code(404).send({ error: 'Маршрут не найден' })
    : reply.sendFile('index.html'));
}
await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? '127.0.0.1' });
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void app.close(); });