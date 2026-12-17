import {examplesFeed} from '../shared/examples.js';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {cloud} from './cloud.js';
import type {ClubData} from '../shared/club.js';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {categories,publicScores,type Member,type Publication} from '../shared/club.js';

const str=(n:number)=>z.string().trim().min(1).max(n);
const plan=z.object({
  title:str(90),kind:z.enum(categories),description:z.string().max(1200),
  exercises:z.array(z.object({title:str(100),sets:z.int().min(1).max(50),reps:z.int().min(1).max(1000),restS:z.int().min(0).max(3600),cues:z.string().max(400)})).min(1).max(50)
});
const profile=z.object({name:str(50),sport:str(45),bio:z.string().max(300),share:z.boolean(),scores:z.array(z.object({
  day:z.iso.date(),cm:z.number().min(0).max(500),method:z.enum(['flight','reach']),type:z.enum(['standing','approach'])
})).max(500)});
const publication=z.object({kind:z.enum(['plan','quote','video','note']),text:str(1500),plan:plan.optional()});
const review=z.object({stars:z.int().min(1).max(5),text:str(600)});
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const problem=(statusCode:number,message:string)=>Object.assign(new Error(message),{statusCode});
type Options={demo:boolean;device?:boolean;authenticate?:(req:FastifyRequest)=>Promise<string>;scores?:(req:FastifyRequest)=>Promise<ReturnType<typeof publicScores>>};
export function registerClub(app:FastifyInstance,options:Options) {
  const {demo}=options;
  const {members,posts}=demo?examplesFeed():{members:[],posts:[]};
  app.register(async club=>{
    const ids=new WeakMap<FastifyRequest,string>();
    club.addHook('onRequest',async(req,reply)=>{
      reply.header('Cache-Control','private, no-store').header('X-Content-Type-Options','nosniff');
      if(demo){
        let key=req.cookies.lj_club;
        if(!key||!/^[a-f0-9]{64}$/.test(key)){
          key=randomBytes(32).toString('hex');
          reply.setCookie('lj_club',key,{httpOnly:true,sameSite:'strict',path:'/club-api',maxAge:31536000});
        }
        ids.set(req,hash(key));
      }else ids.set(req,hash(await options.authenticate!(req)));
    });
    const me=(req:FastifyRequest)=>ids.get(req)!;
    const postId=(req:FastifyRequest)=>z.uuid().parse((req.params as {id:string}).id);
    club.get('/feed',async req=>{
      const feed=await cloud('feed') as Pick<ClubData,'members'|'posts'>;
      return {me:me(req),members:[...feed.members,...members],posts:[...feed.posts,...posts]};
    });
    club.put('/profile',async req=>{
      const {name,sport,bio,share,scores}=profile.parse(req.body);
      await cloud('profile',{id:me(req),name,sport,bio,scores:share?(demo||options.device?scores:await options.scores!(req)):[]});
      return {ok:true};
    });
    club.delete('/profile',async req=>cloud('close',me(req)));
    club.post('/posts',async req=>{
      const author=me(req);
      const part=req.isMultipart()?await req.file({limits:{fields:1,parts:3,files:1,fileSize:100*1024*1024}}):undefined;
      const body=part?JSON.parse(String((part.fields.payload as {value?:unknown})?.value??'null')):req.body;
      const draft=publication.parse(body);
      if((draft.kind==='plan')!==!!draft.plan||(draft.kind==='quote'&&draft.text.length>220)||
        (draft.kind==='video'&&!part)||(part&&draft.kind!=='video'&&draft.kind!=='plan'))throw problem(400,'Проверь тип публикации');
      const id=randomUUID();
      if(part){
        if(!['video/mp4','video/quicktime','video/webm'].includes(part.mimetype))throw problem(400,'Выбери MP4, MOV или WebM');
        const bytes=await part.toBuffer();
        if(!bytes.length||part.file.truncated)throw problem(413,'Нужно видео до 100 МБ');
        const {url}=await cloud('upload',id,author);
        const upload=await fetch(url!,{method:'PUT',body:new Uint8Array(bytes),headers:{'content-type':part.mimetype},signal:AbortSignal.timeout(90000)});
        if(!upload.ok)throw problem(400,'Не удалось загрузить видео. Проверь размер файла и формат.');
      }
      try {
        await cloud('post',{...draft,id,author,created:new Date().toISOString(),likes:[],reviews:[],video:!!part});
      }catch(e){if(part)await cloud('cleanup',id).catch(()=>{});throw e}
      return {id};
    });
    club.delete('/posts/:id',async req=>cloud('delete',postId(req),me(req)));
    club.put('/posts/:id/review',async req=>cloud('review',postId(req),me(req),review.parse(req.body)));
    club.delete('/posts/:id/review',async req=>cloud('review',postId(req),me(req),null));
    club.post('/posts/:id/like',async req=>cloud('like',postId(req),me(req)));
    club.get('/posts/:id/video',async(req,reply)=>{
      const {url}=await cloud('video',postId(req));
      return reply.redirect(url!);
    });
  },{prefix:demo?'/club-api':'/api/club'});
}
