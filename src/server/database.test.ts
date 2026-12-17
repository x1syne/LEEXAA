import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { calcJump } from '../domain/metrics.js';
import type { JumpInput } from '../shared/contracts.js';

const migration = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
let db: PGlite;

beforeAll(async () => {
  db = await PGlite.create();
  const executor = await db.query<{ rolsuper: boolean }>('select rolsuper from pg_roles where rolname=current_user');
  if (!executor.rows[0]?.rolsuper) throw new Error('The local PostgreSQL test executor must be a superuser');
  // Only Supabase-owned prerequisites are stubbed. The application migration runs unchanged.
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname='postgres') then create role postgres superuser nologin; end if;
      if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
    end $$;
    create schema storage;
    create table storage.buckets (
      id text primary key, name text not null, public boolean not null default false,
      file_size_limit bigint, allowed_mime_types text[]
    );
  `);
  await db.exec(migration);
}, 30_000);

beforeEach(async () => { await db.exec('begin'); });
afterEach(async () => { await db.exec('rollback'); });
afterAll(async () => { await db?.close(); });

async function backendUser() {
  await db.exec('set local role lyokha_backend');
  const result = await db.query<{ id: string; role: string }>(
    `insert into app.users(telegram_id,display_name,standing_reach_cm) values (8000000001,'Спортсмен',240) returning id,role`,
  );
  return result.rows[0];
}

async function attempt(userId: string, input: JumpInput, heightOverride?: number) {
  const result = calcJump(input);
  return db.query<{ raw: JumpInput; height_cm: number; calculation_version: string; protocol: string }>(
    `insert into app.jump_attempts(user_id,method,jump_type,raw,height_cm,calculation_version,protocol)
     values ($1,$2,$3,$4,$5,$6,$7) returning raw,height_cm,calculation_version,protocol`,
    [userId, input.method, input.jumpType, input, heightOverride ?? result.heightCm, result.calculationVersion, result.protocol],
  );
}

async function publishedExercise() {
  const { id: userId } = await backendUser();
  const exercise = (await db.query<{ id: string }>('insert into app.exercises default values returning id')).rows[0];
  const version = (await db.query<{ id: string }>(
    `insert into app.exercise_versions(exercise_id,version,title,category,cues)
     values ($1,1,'Приседание','strength','Контроль движения') returning id`, [exercise.id],
  )).rows[0];
  await db.query('update app.exercises set current_version_id=$2 where id=$1', [exercise.id, version.id]);
  await db.query('update app.exercise_versions set published_at=now() where id=$1', [version.id]);
  return { userId, exerciseId: exercise.id, versionId: version.id };
}

describe('the exact PostgreSQL migration', () => {
  it('creates ten RLS-protected app tables and a private video bucket', async () => {
    const tables = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='app' and c.relkind='r' order by c.relname`,
    );
    expect(tables.rows.map(row => row.relname)).toEqual([
      'assignments', 'audit_log', 'exercise_versions', 'exercises', 'jump_attempts',
      'media_assets', 'plans', 'sessions', 'users', 'workouts',
    ]);
    expect(tables.rows.every(row => row.relrowsecurity)).toBe(true);
    const bucket = await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
      `select public,file_size_limit::float8,allowed_mime_types from storage.buckets where id='exercise-videos'`,
    );
    expect(bucket.rows).toEqual([{ public: false, file_size_limit: 104857600,
      allowed_mime_types: ['video/mp4', 'video/webm', 'video/quicktime'] }]);
  });

  it('lets the backend create an athlete, an opaque-session hash and an owned attempt', async () => {
    const user = await backendUser();
    expect(user.role).toBe('athlete');
    const session = await db.query<{ user_id: string; token_hash: string }>(
      `insert into app.sessions(token_hash,user_id,expires_at) values ($1,$2,now()+interval '1 hour') returning user_id,token_hash`,
      ['a'.repeat(64), user.id],
    );
    expect(session.rows).toEqual([{ user_id: user.id, token_hash: 'a'.repeat(64) }]);
    const stored = await attempt(user.id, { method: 'reach', jumpType: 'approach', standingReachCm: 240, jumpTouchCm: 312, note: '' });
    expect(stored.rows[0]).toMatchObject({ height_cm: 72, calculation_version: 'reach-v1', protocol: 'reach-approach-v1' });
  });

  it.each(['anon', 'authenticated'])('denies %s direct access to private athlete data', async role => {
    await backendUser();
    await db.exec(`set local role ${role}`);
    await expect(db.query('select * from app.users')).rejects.toMatchObject({ code: '42501' });
  });

  it.each([
    ['title', `update app.exercise_versions set title='Подмена' where id=$1`],
    ['publication state', 'update app.exercise_versions set published_at=null where id=$1'],
    ['deletion', 'delete from app.exercise_versions where id=$1'],
  ])('prevents changing a published exercise through %s', async (_label, sql) => {
    const { versionId } = await publishedExercise();
    // DELETE is tested as owner so the trigger, rather than a missing DELETE grant, must stop it.
    if (_label === 'deletion') await db.exec('reset role');
    await db.exec('savepoint expected_rejection');
    await expect(db.query(sql, [versionId])).rejects.toMatchObject({ code: 'P0001', message: 'Published versions are immutable' });
    await db.exec('rollback to savepoint expected_rejection; release savepoint expected_rejection');
    const unchanged = await db.query<{ title: string; published: boolean }>(
      'select title,published_at is not null as published from app.exercise_versions where id=$1', [versionId],
    );
    expect(unchanged.rows).toEqual([{ title: 'Приседание', published: true }]);
  });

  it('keeps the previous published content when a new current draft is created', async () => {
    const { exerciseId, versionId } = await publishedExercise();
    const next = (await db.query<{ id: string }>(
      `insert into app.exercise_versions(exercise_id,version,title,category,cues)
       values ($1,2,'Приседание: новая техника','strength','Новая подсказка') returning id`, [exerciseId],
    )).rows[0];
    await db.query('update app.exercises set current_version_id=$2 where id=$1', [exerciseId, next.id]);
    const versions = await db.query<{ id: string; title: string; version: number; published: boolean }>(
      `select id,title,version,published_at is not null as published from app.exercise_versions where exercise_id=$1 order by version`, [exerciseId],
    );
    expect(versions.rows).toEqual([
      { id: versionId, title: 'Приседание', version: 1, published: true },
      { id: next.id, title: 'Приседание: новая техника', version: 2, published: false },
    ]);
    const current = await db.query<{ current_version_id: string }>('select current_version_id from app.exercises where id=$1', [exerciseId]);
    expect(current.rows[0].current_version_id).toBe(next.id);
  });

  it('keeps original standing reach and result after the profile is changed', async () => {
    const { id } = await backendUser();
    const input: JumpInput = { method: 'reach', jumpType: 'standing', standingReachCm: 240, jumpTouchCm: 312, note: 'Исходная попытка' };
    await attempt(id, input);
    await db.query('update app.users set standing_reach_cm=250 where id=$1', [id]);
    const stored = await db.query<{ raw: JumpInput; height_cm: number; calculation_version: string }>(
      'select raw,height_cm,calculation_version from app.jump_attempts where user_id=$1', [id],
    );
    expect(stored.rows).toEqual([{ raw: input, height_cm: 72, calculation_version: 'reach-v1' }]);
  });

  it.each<JumpInput>([
    { method: 'reach', jumpType: 'standing', standingReachCm: 240, jumpTouchCm: 240, note: '' },
    { method: 'reach', jumpType: 'approach', standingReachCm: 50, jumpTouchCm: 500, note: '' },
    { method: 'reach', jumpType: 'standing', standingReachCm: 1, jumpTouchCm: 500, note: '' },
    { method: 'flight', jumpType: 'standing', flightTimeS: 2, note: '' },
  ])('stores an accepted domain result without narrower database bounds: %j', async input => {
    const { id } = await backendUser();
    const expected = calcJump(input);
    const stored = await attempt(id, input);
    expect(stored.rows[0].height_cm).toBeCloseTo(expected.heightCm, 10);
    expect(stored.rows[0].raw).toEqual(input);
  });

  it.each([0, 500])('accepts the exact database height boundary %s cm', async height => {
    const { id } = await backendUser();
    const stored = await attempt(id, { method: 'reach', jumpType: 'standing', standingReachCm: 240, jumpTouchCm: 312, note: '' }, height);
    expect(stored.rows[0].height_cm).toBe(height);
  });

  it.each([-0.001, 500.001, NaN, Infinity, -Infinity])('rejects an invalid database height %s', async height => {
    const { id } = await backendUser();
    await expect(attempt(id, { method: 'reach', jumpType: 'standing', standingReachCm: 240, jumpTouchCm: 312, note: '' }, height))
      .rejects.toMatchObject({ code: '23514' });
  });
});
