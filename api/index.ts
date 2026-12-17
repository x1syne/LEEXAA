import type { IncomingMessage,ServerResponse } from 'node:http';
import {createHash} from 'node:crypto';
import {buildApp} from '../src/server/app.js';
import {PgStore} from '../src/server/store.js';

async function initialize(){
  const env=process.env;
  const store=env.DATABASE_URL?new PgStore(env.DATABASE_URL):undefined;
  const app=await buildApp({
    origin:env.PUBLIC_ORIGIN||'https://'+env.VERCEL_PROJECT_PRODUCTION_URL,
    secureCookies:true,botToken:'public:9163241458',store,
    deviceSecret:!store&&env.CLUB_SIGNING_KEY_B64?createHash('sha256').update('device-session-v1:').update(env.CLUB_SIGNING_KEY_B64).digest('hex'):undefined
  });
  await app.ready();
  return app;
}
const server=initialize();
export default async function handler(req:IncomingMessage,res:ServerResponse){
  const app=await server;
  app.server.emit('request',req,res);
}
