import {verify,createPublicKey} from 'node:crypto';
export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
}

export function verifyTelegramInitData(initData: string, botToken: string, nowSeconds = Math.floor(Date.now() / 1000)): TelegramUser {
  const invalid = () => new Error('Недействительные данные Telegram');
  if (!botToken || !initData || initData.length > 16384 || !Number.isFinite(nowSeconds)) throw invalid();

  const params = new URLSearchParams(initData);
  const seen = new Set<string>();
  for (const [key] of params) {
    if (seen.has(key)) throw invalid();
    seen.add(key);
  }

  const hash = params.get('hash');
  if (!hash || !/^[a-f\d]{64}$/i.test(hash)) throw invalid();
  params.delete('hash');
  const publicMode = botToken.startsWith('public:');
  const signature=params.get('signature');
  if(publicMode)params.delete('signature');
  const data = [...params.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  if(publicMode){
    const id=botToken.slice(7);
    if(!/^\d+$/.test(id)||!signature||/[\r\n]/.test([...params].flat().join('')))throw invalid();
    const key=createPublicKey({type:'spki',format:'der',key:Buffer.from('302a300506032b6570032100e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d','hex')});
    if(!verify(null,Buffer.from(id+':WebAppData\n'+data),key,Buffer.from(signature,'base64url')))throw invalid();
  }else{
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', secret).update(data).digest();
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) throw invalid();

  }
  const authDate = params.get('auth_date');
  if (!authDate || !/^\d{1,12}$/.test(authDate)) throw invalid();
  const age = nowSeconds - Number(authDate);
  if (age > 300 || age < -30) throw invalid();

  let user: unknown;
  try { user = JSON.parse(params.get('user') ?? 'null'); }
  catch { throw invalid(); }
  if (!user || typeof user !== 'object' || Array.isArray(user)) throw invalid();
  const candidate = user as Record<string, unknown>;
  if (typeof candidate.id !== 'number' || !Number.isSafeInteger(candidate.id) || candidate.id <= 0
    || typeof candidate.first_name !== 'string' || candidate.first_name.length > 256
    || (candidate.last_name !== undefined && (typeof candidate.last_name !== 'string' || candidate.last_name.length > 256))
    || (candidate.username !== undefined && (typeof candidate.username !== 'string' || candidate.username.length > 256))) {
    throw invalid();
  }
  return {
    id: candidate.id,
    first_name: candidate.first_name,
    ...(candidate.last_name === undefined ? {} : { last_name: candidate.last_name as string }),
    ...(candidate.username === undefined ? {} : { username: candidate.username as string }),
  };
}

export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

