import {defineConfig,type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import {registerClub} from './src/server/club.js';

function localClub():Plugin {
  return {name:'local-jump-club',apply:'serve',async configureServer(server){
    const api=Fastify();
    await api.register(cookie);
    await api.register(rateLimit,{max:240,timeWindow:'1 minute'});
    await api.register(multipart,{limits:{files:1,parts:3,fields:1,fileSize:100*1024*1024}});
    api.addHook('onRequest',async(req,reply)=>{
      if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!=='http://'+req.headers.host)
        return reply.code(403).send({error:'Недопустимый источник'});
    });
    api.setErrorHandler((e:Error & {statusCode?:number},_,reply)=>{
      const status=e.name==='ZodError'?400:e.statusCode??500;
      reply.code(status).send({error:status===413?'Файл больше 100 МБ':status===400?'Проверь поля публикации':status<500?e.message:'Сервис клуба недоступен'});
    });
    registerClub(api,{demo:true});
    await api.ready();
    server.middlewares.use((req,res,next)=>{
      if(!req.url?.startsWith('/club-api/'))return next();
      if(!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host??'')){res.writeHead(403);res.end();return}
      api.server.emit('request',req,res);
    });
    server.httpServer?.once('close',()=>void api.close());
  }};
}
export default defineConfig({
  plugins:[react(),localClub()],
  server:{proxy:{'/api':'http://127.0.0.1:3001'}},
});

