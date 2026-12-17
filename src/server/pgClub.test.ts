import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {beforeAll,afterAll,it,expect} from 'vitest';
import {PgClub} from './pgClub.js';
import type {Member,Publication} from '../shared/club.js';

let db:PGlite;
const club=new PgClub('');
const alice:Member={id:'a'.repeat(64),name:'Лиза',sport:'Волейбол',bio:'',scores:[{day:'2026-12-01',type:'approach',cm:71.1,method:'reach'}]};
const bob:Member={...alice,id:'b'.repeat(64),name:'Ваня',scores:[]};
const post:Publication={id:crypto.randomUUID(),author:alice.id,created:new Date().toISOString(),kind:'video',video:true,text:'Прыжок',likes:[],reviews:[]};

beforeAll(async()=>{
  db=await PGlite.create();
  await db.exec(`do $$ begin
    if not exists(select 1 from pg_roles where rolname='postgres') then create role postgres superuser nologin; end if;
    end $$;
    create role anon; create role authenticated;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])`);
  for(const name of ['schema','club'])await db.exec(readFileSync(new URL('../../supabase/'+name+'.sql',import.meta.url),'utf8'));
  // Route the actual adapter queries into the in-process PostgreSQL engine.
  Object.defineProperty(club['pool'],'connect',{value:async()=>({query:db.query.bind(db),release:()=>{}})});
},30000);
afterAll(async()=>{await club.close();await db.close()});
it('keeps storage private and excludes browser roles',async()=>{
  expect((await db.query("select public from storage.buckets where id='club-videos'")).rows).toEqual([{public:false}]);
  expect((await db.query("select has_table_privilege('authenticated','app.club_posts','select') as ok")).rows).toEqual([{ok:false}]);
});
it('loads snapshots, replaces ratings, toggles likes and cascades deletions',async()=>{
  await club.saveMember(alice);await club.saveMember(bob);
  await club.createPost(post);
  expect(await club.hasVideo(post.id)).toBe(true);
  await expect(club.deletePost(post.id,bob.id)).rejects.toMatchObject({statusCode:403});
  await expect(club.review(post.id,alice.id,{stars:5,text:'Отзыв'})).rejects.toMatchObject({statusCode:400});
  await club.review(post.id,bob.id,{stars:4,text:'Техника'});
  await club.review(post.id,bob.id,{stars:5,text:'Класс'});
  await club.like(post.id,bob.id);
  const feed=await club.feed();
  expect(feed.members).toContainEqual(alice);
  expect(feed.posts).toEqual([{...post,likes:[bob.id],reviews:[{author:bob.id,stars:5,text:'Класс'}]}]);
  await club.like(post.id,bob.id);
  await club.review(post.id,bob.id,null);
  await club.saveMember({...alice,scores:[]});
  expect((await club.feed()).posts).toEqual([post]);
  expect((await club.feed()).members.every(m=>!m.scores.length)).toBe(true);
  expect(await club.deleteMember(alice.id)).toEqual([post.id]);
  expect(await club.hasVideo(post.id)).toBe(false);
  expect(await club.feed()).toEqual({members:[bob],posts:[]});
});
