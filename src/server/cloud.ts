import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {sign} from 'node:crypto';

const host='https://fddsraigtnbfefwgcgyx.supabase.co';
const endpoint=host+'/functions/v1/jump-club';
const keyPath=join(homedir(),'.lyokha-jump','server-signing.pem');

export async function cloud(action:string,...args:unknown[]){
  const body=JSON.stringify({at:Date.now(),action,args});
  const signature=sign(null,Buffer.from(body),process.env.CLUB_SIGNING_KEY_B64?Buffer.from(process.env.CLUB_SIGNING_KEY_B64,'base64'):readFileSync(keyPath)).toString('base64');
  const res=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json','x-signature':signature},body,signal:AbortSignal.timeout(20000)});
  const result=await res.json() as {error?:string;url?:string};
  if(!res.ok)throw Object.assign(Error(result.error||'Нет подключения к базе клуба'),{statusCode:res.status});
  if(result.url&&new URL(result.url).origin!==host)throw Error('Неверный адрес хранилища');
  return result;
}
