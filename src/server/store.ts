import { Pool, type PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import type { Bootstrap, Exercise, ExerciseDraft, JumpAttempt, JumpInput, MediaAsset, Profile, TrainingPlan, Workout, WorkoutInput } from '../shared/contracts.js';

export type ProfilePatch = Pick<Profile, 'displayName' | 'standingReachCm' | 'baselineTouchCm' | 'targetTouchCm' | 'timezone'>;
export type TelegramIdentity = { id: number; first_name: string; last_name?: string };
export type JumpResult = Pick<JumpAttempt, 'heightCm' | 'calculationVersion' | 'protocol'>;
export type StoredMedia = MediaAsset & { storageKey: string };
export class StoreError extends Error {
  constructor(public statusCode: number, message: string) { super(message); }
}
export interface Store {
  createSession(user: TelegramIdentity, tokenHash: string, expiresAt: Date): Promise<Profile>;
  getSession(tokenHash: string): Promise<Profile | null>;
  deleteSession(tokenHash: string): Promise<void>;
  bootstrap(profile: Profile): Promise<Bootstrap>;
  updateProfile(userId: string, patch: ProfilePatch): Promise<Profile>;
  addAttempt(userId: string, input: JumpInput, result: JumpResult): Promise<JumpAttempt>;
  saveWorkout(userId: string, input: WorkoutInput, volume: number): Promise<Workout>;
  listExercises(): Promise<Exercise[]>;
  saveExercise(actorId: string, id: string | null, draft: ExerciseDraft): Promise<Exercise>;
  publishExercise(actorId: string, id: string): Promise<Exercise>;
  archiveExercise(actorId: string, id: string): Promise<void>;
  listMedia(): Promise<MediaAsset[]>;
  addMedia(actorId: string, asset: StoredMedia): Promise<MediaAsset>;
  mediaForViewer(profile: Profile, id: string): Promise<StoredMedia | null>;
  close(): Promise<void>;
}

const profileColumns = `id, display_name as "displayName", role,
  standing_reach_cm as "standingReachCm", baseline_touch_cm as "baselineTouchCm",
  target_touch_cm as "targetTouchCm", timezone`;
const mediaColumns = `id, filename, mime_type as "mimeType", bytes::float8 as bytes,
  created_at as "createdAt", storage_key as "storageKey"`;
const iso = (value: Date | string) => new Date(value).toISOString();
const workoutFrom = (row: { payload: WorkoutInput; plan_snapshot: TrainingPlan; completed_at: Date; volume_kg_reps: number }): Workout => ({
  ...row.payload, planTitle: row.plan_snapshot.title, completedAt: iso(row.completed_at), volumeKgReps: row.volume_kg_reps,
});

export class PgStore implements Store {
  private pool: Pool;
  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000, idle_in_transaction_session_timeout: 15_000 });
  }
  private async tx<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('begin');
      await db.query('set local role lyokha_backend');
      const value = await fn(db);
      await db.query('commit');
      return value;
    } catch (error) {
      await db.query('rollback');
      throw error;
    } finally { db.release(); }
  }
  async close() { await this.pool.end(); }
  async createSession(user: TelegramIdentity, tokenHash: string, expiresAt: Date) {
    return this.tx(async db => {
      const existing = await db.query<Profile>(`select ${profileColumns} from app.users where telegram_id=$1`, [user.id]);
      const profile = existing.rows[0] ?? (await db.query<Profile>(
        `insert into app.users(telegram_id,display_name) values ($1,$2)
         on conflict(telegram_id) do update set telegram_id=excluded.telegram_id returning ${profileColumns}`,
        [user.id, [user.first_name, user.last_name].filter(Boolean).join(' ').slice(0, 80) || 'Спортсмен'],
      )).rows[0];
      await db.query('insert into app.sessions(token_hash,user_id,expires_at) values ($1,$2,$3)', [tokenHash, profile.id, expiresAt]);
      return profile;
    });
  }
  async getSession(tokenHash: string) {
    return this.tx(async db => {
      const result = await db.query<Profile>(`select ${profileColumns}
        from app.users u where u.id=(select s.user_id from app.sessions s where s.token_hash=$1 and s.expires_at>now())`, [tokenHash]);
      return result.rows[0] ?? null;
    });
  }
  async deleteSession(tokenHash: string) { await this.tx(async db => { await db.query('delete from app.sessions where token_hash=$1', [tokenHash]); }); }
  async bootstrap(profile: Profile): Promise<Bootstrap> {
    return this.tx(async db => {
      const attempts = await db.query(`select id,occurred_at,raw,height_cm,calculation_version,protocol
        from app.jump_attempts where user_id=$1 order by occurred_at desc limit 500`, [profile.id]);
      const workouts = await db.query('select payload,plan_snapshot,completed_at,volume_kg_reps from app.workouts where user_id=$1 order by completed_at desc limit 200', [profile.id]);
      const plans = await db.query(`select p.id,p.version,p.title,p.description,p.exercises from app.plans p
        join app.assignments a on a.plan_id=p.id and a.plan_version=p.version
        where a.user_id=$1 and p.published_at is not null order by a.created_at`, [profile.id]);
      return { profile, attempts: attempts.rows.map(r => ({ ...r.raw, id: r.id, occurredAt: iso(r.occurred_at),
        heightCm: r.height_cm, calculationVersion: r.calculation_version, protocol: r.protocol })),
        workouts: workouts.rows.map(workoutFrom), plans: plans.rows, aiAvailable: false };
    });
  }
  async updateProfile(userId: string, patch: ProfilePatch) {
    return this.tx(async db => {
      const result = await db.query<Profile>(`update app.users set display_name=$2,standing_reach_cm=$3,
        baseline_touch_cm=$4,target_touch_cm=$5,timezone=$6 where id=$1 returning ${profileColumns}`,
        [userId, patch.displayName, patch.standingReachCm, patch.baselineTouchCm, patch.targetTouchCm, patch.timezone]);
      if (!result.rows[0]) throw new StoreError(404, 'Профиль не найден');
      return result.rows[0];
    });
  }
  async addAttempt(userId: string, input: JumpInput, result: JumpResult) {
    return this.tx(async db => {
      const row = (await db.query(`insert into app.jump_attempts(user_id,method,jump_type,raw,height_cm,calculation_version,protocol)
        values ($1,$2,$3,$4,$5,$6,$7) returning id,occurred_at`,
        [userId, input.method, input.jumpType, input, result.heightCm, result.calculationVersion, result.protocol])).rows[0];
      return { ...input, ...result, id: row.id, occurredAt: iso(row.occurred_at) };
    });
  }
  async saveWorkout(userId: string, input: WorkoutInput, volume: number) {
    return this.tx(async db => {
      const plan = (await db.query<TrainingPlan>(`select p.id,p.version,p.title,p.description,p.exercises from app.plans p
        join app.assignments a on a.plan_id=p.id and a.plan_version=p.version
        where a.user_id=$1 and p.id=$2 and p.version=$3 and p.published_at is not null`,
        [userId, input.planId, input.planVersion])).rows[0];
      if (!plan) throw new StoreError(403, 'Программа не назначена вам');
      const keys = new Set<string>();
      for (const set of input.sets) {
        const exercise = plan.exercises.find(e => e.exerciseVersionId === set.exerciseVersionId);
        const key = `${set.exerciseVersionId}:${set.setIndex}`;
        if (!exercise || set.setIndex >= exercise.sets || keys.has(key)) throw new StoreError(400, 'Подход не соответствует программе');
        keys.add(key);
      }
      const inserted = await db.query(`insert into app.workouts(id,user_id,plan_id,plan_version,plan_snapshot,payload,volume_kg_reps)
        values ($1,$2,$3,$4,$5,$6,$7) on conflict(id) do nothing returning payload,plan_snapshot,completed_at,volume_kg_reps`,
        [input.id, userId, input.planId, input.planVersion, plan, input, volume]);
      if (inserted.rows[0]) return workoutFrom(inserted.rows[0]);
      const existing = (await db.query('select payload,plan_snapshot,completed_at,volume_kg_reps from app.workouts where id=$1 and user_id=$2', [input.id, userId])).rows[0];
      if (!existing || !isDeepStrictEqual(existing.payload, input)) throw new StoreError(409, 'Этот идентификатор тренировки уже использован');
      return workoutFrom(existing);
    });
  }
  private async exercise(db: PoolClient, id: string): Promise<Exercise> {
    const row = (await db.query(`select e.id,e.archived,v.id as version_id,v.version,v.title,v.category,v.cues,v.media_id,v.published_at
      from app.exercises e join app.exercise_versions v on v.id=e.current_version_id where e.id=$1`, [id])).rows[0];
    if (!row) throw new StoreError(404, 'Упражнение не найдено');
    return { id: row.id, archived: row.archived, current: { id: row.version_id, exerciseId: row.id, version: row.version,
      title: row.title, category: row.category, cues: row.cues, mediaId: row.media_id, publishedAt: row.published_at ? iso(row.published_at) : null } };
  }
  async listExercises() { return this.tx(async db => {
    const ids = await db.query('select id from app.exercises order by created_at desc');
    return Promise.all(ids.rows.map(r => this.exercise(db, r.id)));
  }); }
  async saveExercise(actorId: string, id: string | null, draft: ExerciseDraft) {
    return this.tx(async db => {
      let nextVersion = 1;
      if (id) {
        const row = (await db.query('select id from app.exercises where id=$1 for update', [id])).rows[0];
        if (!row) throw new StoreError(404, 'Упражнение не найдено');
        nextVersion = Number((await db.query('select coalesce(max(version),0)+1 as n from app.exercise_versions where exercise_id=$1', [id])).rows[0].n);
      } else id = (await db.query('insert into app.exercises default values returning id')).rows[0].id;
      if (draft.mediaId && !(await db.query('select id from app.media_assets where id=$1', [draft.mediaId])).rows[0]) throw new StoreError(400, 'Видео не найдено');
      const version = (await db.query(`insert into app.exercise_versions(exercise_id,version,title,category,cues,media_id)
        values ($1,$2,$3,$4,$5,$6) returning id`, [id, nextVersion, draft.title, draft.category, draft.cues, draft.mediaId])).rows[0];
      await db.query('update app.exercises set current_version_id=$2 where id=$1', [id, version.id]);
      await db.query('insert into app.audit_log(actor_id,action,entity_id) values ($1,$2,$3)', [actorId, 'exercise.draft', id]);
      return this.exercise(db, id!);
    });
  }
  async publishExercise(actorId: string, id: string) {
    return this.tx(async db => {
      await db.query('select id from app.exercises where id=$1 for update', [id]);
      const exercise = await this.exercise(db, id);
      if (exercise.archived) throw new StoreError(409, 'Архивное упражнение нельзя опубликовать');
      if (!exercise.current.publishedAt) {
        await db.query('update app.exercise_versions set published_at=now() where id=$1', [exercise.current.id]);
        await db.query('insert into app.audit_log(actor_id,action,entity_id) values ($1,$2,$3)', [actorId, 'exercise.publish', id]);
      }
      return this.exercise(db, id);
    });
  }
  async archiveExercise(actorId: string, id: string) { await this.tx(async db => {
    const updated = await db.query('update app.exercises set archived=true where id=$1 returning id', [id]);
    if (!updated.rows[0]) throw new StoreError(404, 'Упражнение не найдено');
    await db.query('insert into app.audit_log(actor_id,action,entity_id) values ($1,$2,$3)', [actorId, 'exercise.archive', id]);
  }); }
  async listMedia() { return this.tx(async db => (await db.query(`select ${mediaColumns} from app.media_assets order by created_at desc`)).rows.map(r => ({
    id: r.id, filename: r.filename, mimeType: r.mimeType, bytes: r.bytes, createdAt: iso(r.createdAt),
  }))); }
  async addMedia(actorId: string, asset: StoredMedia) { return this.tx(async db => {
    await db.query(`insert into app.media_assets(id,owner_id,storage_key,filename,mime_type,bytes) values ($1,$2,$3,$4,$5,$6)`,
      [asset.id, actorId, asset.storageKey, asset.filename, asset.mimeType, asset.bytes]);
    const { storageKey: _, ...publicAsset } = asset;
    return publicAsset;
  }); }
  async mediaForViewer(profile: Profile, id: string) { return this.tx(async db => {
    const result = await db.query(`select ${mediaColumns} from app.media_assets m where m.id=$1 and
      ($2='admin' or exists (select 1 from app.assignments a join app.plans p on p.id=a.plan_id and p.version=a.plan_version
        where a.user_id=$3 and p.published_at is not null and exists
        (select 1 from jsonb_array_elements(p.exercises) e where e->>'mediaId'=m.id::text)))`, [id, profile.role, profile.id]);
    const row = result.rows[0];
    return row ? { ...row, createdAt: iso(row.createdAt) } as StoredMedia : null;
  }); }
}
