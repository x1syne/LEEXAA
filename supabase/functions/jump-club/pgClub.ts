import {Pool,type PoolClient} from 'npm:pg@8.16.3';
import type {Member,Publication,Review} from './club.ts';
export class StoreError extends Error {constructor(public statusCode:number,message:string){super(message)}}

export class PgClub {
  private pool:Pool;
  constructor(connectionString:string) {
    this.pool=new Pool({connectionString,max:1,connectionTimeoutMillis:10000,
      statement_timeout:15000,idle_in_transaction_session_timeout:15000});
  }
  async close(){await this.pool.end()}
  private async tx<T>(fn:(db:PoolClient)=>Promise<T>,readOnly=false){
    const db=await this.pool.connect();
    try{
      await db.query(readOnly?'begin isolation level repeatable read read only':'begin');
      await db.query('set local role lyokha_backend');
      const result=await fn(db);
      await db.query('commit');
      return result;
    } catch(e){
      await db.query('rollback');
      if(e instanceof StoreError)throw e;
      switch((e as {code?:string}).code){
        case '23503': throw new StoreError(403,'Сначала открой профиль клуба');
        case '23505': throw new StoreError(409,'Запись уже существует');
        case '23514': case '22P02': throw new StoreError(400,'Проверь данные записи');
        default: throw new StoreError(503,'База клуба временно недоступна');
      }
    } finally {db.release()}
  }
  async feed():Promise<{members:Member[];posts:Publication[]}>{
    return this.tx(async db=>{
      const members=await db.query<Member>(`
        select m.*,coalesce((select jsonb_agg(jsonb_build_object(
          'day',s.day,'method',s.method,'type',s.jump_type,'cm',s.cm) order by s.day)
          from app.club_scores s where s.member=m.id),'[]'::jsonb) scores
        from app.club_members m order by m.name,m.id`);
      const posts=await db.query<Omit<Publication,'created'|'plan'> & {created:Date;plan:Publication['plan']|null}>(`
        select p.id,p.author,p.created,p.kind,p.body as text,p.plan,p.video,
          coalesce((select jsonb_agg(jsonb_build_object('author',r.author,'stars',r.stars,'text',r.body) order by r.author)
            from app.club_reviews r where r.post_id=p.id),'[]'::jsonb) reviews,
          coalesce((select jsonb_agg(l.author order by l.author) from app.club_likes l where l.post_id=p.id),'[]'::jsonb) likes
        from app.club_posts p order by p.created desc,p.id`);
      return {members:members.rows,posts:posts.rows.map(({created,plan,...p})=>({
        ...p,created:new Date(created).toISOString(),...(plan?{plan}:{})
      }))};
    },true);
  }
  async saveMember(m:Member){
    await this.tx(async db=>{
      await db.query(`insert into app.club_members(id,name,sport,bio) values ($1,$2,$3,$4)
        on conflict(id) do update set name=excluded.name,sport=excluded.sport,bio=excluded.bio`,[m.id,m.name,m.sport,m.bio]);
      await db.query('delete from app.club_scores where member=$1',[m.id]);
      if(m.scores.length)await db.query(`insert into app.club_scores(member,day,method,jump_type,cm)
        select $1,day,method,type,max(cm) from jsonb_to_recordset($2::jsonb) as s(day date,method text,type text,cm numeric)
        group by day,method,type`,[m.id,JSON.stringify(m.scores)]);
    });
  }
  async deleteMember(id:string):Promise<string[]>{
    return this.tx(async db=>{
      const m=await db.query('select 1 from app.club_members where id=$1 for update',[id]);
      if(!m.rows.length)throw new StoreError(404,'Профиль не найден');
      const files=await db.query<{id:string}>('select id from app.club_posts where author=$1 and video',[id]);
      await db.query('delete from app.club_members where id=$1',[id]);
      return files.rows.map(r=>r.id);
    });
  }
  async createPost(p:Publication){
    await this.tx(async db=>{
      await db.query(`insert into app.club_posts(id,author,created,kind,body,plan,video)
        values ($1,$2,$3,$4,$5,$6,$7)`,[p.id,p.author,p.created,p.kind,p.text,p.plan?JSON.stringify(p.plan):null,!!p.video]);
    });
  }
  private async lockPost(db:PoolClient,id:string):Promise<string>{
    const result=await db.query<{author:string}>('select author from app.club_posts where id=$1 for update',[id]);
    if(!result.rows.length)throw new StoreError(404,'Публикация удалена');
    return result.rows[0].author;
  }
  async deletePost(id:string,author:string):Promise<boolean>{
    return this.tx(async db=>{
      if(await this.lockPost(db,id)!==author)throw new StoreError(403,'Это чужая запись');
      const deleted=await db.query<{video:boolean}>('delete from app.club_posts where id=$1 and author=$2 returning video',[id,author]);
      return deleted.rows[0].video;
    });
  }
  async review(id:string,author:string,review:Omit<Review,'author'>|null){
    await this.tx(async db=>{
      if(await this.lockPost(db,id)===author)throw new StoreError(400,'Нельзя оценить свою запись');
      if(!review)await db.query('delete from app.club_reviews where post_id=$1 and author=$2',[id,author]);
      else await db.query(`insert into app.club_reviews(post_id,author,body,stars) values ($1,$2,$3,$4)
        on conflict(post_id,author) do update set body=excluded.body,stars=excluded.stars`,[id,author,review.text,review.stars]);
    });
  }
  async like(id:string,author:string){
    await this.tx(async db=>{
      await this.lockPost(db,id);
      const deleted=await db.query('delete from app.club_likes where post_id=$1 and author=$2 returning author',[id,author]);
      if(!deleted.rows.length)await db.query('insert into app.club_likes(post_id,author) values ($1,$2)',[id,author]);
    });
  }
  async hasVideo(id:string):Promise<boolean>{
    return this.tx(async db=>(await db.query('select 1 from app.club_posts where id=$1 and video',[id])).rows.length>0,true);
  }
}

