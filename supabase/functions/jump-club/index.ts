import {verify} from 'node:crypto';
import { Buffer } from 'node:buffer';
import {createClient} from 'npm:@supabase/supabase-js@2.49.1';
import {PgClub,StoreError} from './pgClub.ts';
import {verifyKey} from './verify.ts';

const db=new PgClub(Deno.env.get('SUPABASE_DB_URL')!);
const storage=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}}).storage.from('club-videos');
const response=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
Deno.serve(async req=>{
  if(req.method!=='POST')return response({},405);
  const raw=await req.text();
  if(raw.length>150000||!verify(null,Buffer.from(raw),verifyKey,Buffer.from(req.headers.get('x-signature')||'','base64')))return response({},401);
  const {at,action,args}=JSON.parse(raw);
  if(!Number.isFinite(at)||Math.abs(Date.now()-at)>90000)return response({},401);
  const [a,b,c]=args;
  try {
    switch(action){
      case 'feed':return response(await db.feed());
      case 'profile':await db.saveMember(a);break;
      case 'close':{
        const ids=await db.deleteMember(a);
        if(ids.length)await storage.remove(ids);
        break;
      }
      case 'post':await db.createPost(a);break;
      case 'delete':if(await db.deletePost(a,b))await storage.remove([a]);break;
      case 'review':await db.review(a,b,c);break;
      case 'like':await db.like(a,b);break;
      case 'upload':{
        const {data,error}=await storage.createSignedUploadUrl(a);
        if(error)throw error;
        return response({url:data.signedUrl});
      }
      case 'cleanup':if(!(await db.hasVideo(a)))await storage.remove([a]);break;
      case 'video':{
        if(!(await db.hasVideo(a)))return response({error:'Видео недоступно'},404);
        const {data,error}=await storage.createSignedUrl(a,300);
        if(error)throw error;
        return response({url:data.signedUrl});
      }
      default:return response({},400);
    }
    return response({ok:true});
  }catch(e){
    if(e instanceof StoreError)return response({error:e.message},e.statusCode);
    console.error('Club operation failed',action,(e as Error).name,(e as {code?:string}).code);
    return response({error:'Сервис клуба временно недоступен'},503);
  }
});
