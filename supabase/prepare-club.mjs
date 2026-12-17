import {readFileSync,writeFileSync} from 'node:fs';
const code=readFileSync('src/server/pgClub.ts','utf8')
  .replace("from 'pg'","from 'npm:pg@8.16.3'")
  .replace("import type {Member,Publication,Review} from '../shared/club.js';","import type {Member,Publication,Review} from './club.ts';")
  .replace("import {StoreError} from './store.js';","export class StoreError extends Error {constructor(public statusCode:number,message:string){super(message)}}")
  .replace('max:4','max:1');
writeFileSync('supabase/functions/jump-club/pgClub.ts',code);
writeFileSync('supabase/functions/jump-club/club.ts',readFileSync('src/shared/club.ts','utf8').replace('./contracts.js','./contracts.ts'));
writeFileSync('supabase/functions/jump-club/contracts.ts',readFileSync('src/shared/contracts.ts','utf8'));
