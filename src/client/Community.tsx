import {examplesFeed} from '../shared/examples';
import { Heart, MessageCircle, Bookmark, BookmarkCheck, Star, ChevronDown, RefreshCw, SlidersHorizontal, SquarePen, ArrowLeft } from 'lucide-react';
import {useEffect,useState,type FormEvent} from 'react';
import {publicScores,ranking,type Member,type Publication,type ClubData,type ClubPlan} from '../shared/club';
import type {AppData,JumpMethod,JumpType} from '../shared/contracts';
import {types,type Planner,type Personal} from './planner';
import './club.css';

const tabs=['Лента','Рейтинг','Люди','Мой профиль'] as const;
type Tab=typeof tabs[number];
const cm=(n:number)=>n.toLocaleString('ru-RU',{maximumFractionDigits:1})+' см';
const day=(d:string)=>new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const videoPath=(base:string,id:string)=>base+'/posts/'+id+'/video';
const initials=(s:string)=>s.trim().split(/\s+/).slice(0,2).map(t=>t[0]).join('').toUpperCase();
const labels={plan:'Тренировка',video:'Видео',note:'Запись',quote:'Цитата'};

function snapshot(p:Personal):ClubPlan {
  return {title:p.title,description:p.description,kind:p.kind==='test'?'mixed':p.kind,
    exercises:p.exercises.map(({title,sets,reps,restS,cues})=>({title,sets,reps,restS,cues}))};
}

function PlanView({plan}:{plan:ClubPlan}) {
  return <section className="club-plan" data-kind={plan.kind}>
    <small>{types[plan.kind]}</small><h3>{plan.title}</h3>
    {plan.description&&<p>{plan.description}</p>}
    {plan.exercises.map((x,i)=><div className="club-ex" key={i}>
      <strong>{x.title}</strong><span>{x.sets} × {x.reps} · отдых {x.restS} с</span>
      {x.cues&&<p>{x.cues}</p>}
    </div>)}
  </section>;
}

export function Community({data,planner,demo,openPlan,source}:{data:AppData,planner:Planner,demo:boolean,openPlan:()=>void,source:string}){
  const guest=import.meta.env.PROD&&demo;
  const base=demo?'/club-api':'/api/club';
  const [club,update]=useState<ClubData>();
  const [tab,setTab]=useState<Tab>('Лента');
  const [person,visit]=useState('');
  const [query,search]=useState('');
  const [funLikes,reactTo]=useState<string[]>(()=>JSON.parse(localStorage.getItem('lj-demo-hearts')??'[]'));
  const [busy,wait]=useState(false);
  const [error,fail]=useState('');
  const [notice,inform]=useState('');
  const [edit,compose]=useState(!!source);
  const [kind,pick]=useState<Publication['kind']>(source?'plan':'note');
  const [planId,choose]=useState(source||planner.plans[0]?.id||'');
  const [feed,filter]=useState('');
  const [mode,sort]=useState<'gain'|'current'>('current');
  const [period,range]=useState(30);
  const [method,measure]=useState<JumpMethod>('reach');
  const [type,jump]=useState<JumpType>('approach');
  const [samples]=useState(examplesFeed);
  const [examples,showExamples]=useState(()=>localStorage.getItem('lj-club-examples')!=='off');
  const [file,attach]=useState<File|null>(null);
  const [preview,url]=useState('');
  const [pending,confirm]=useState('');
  const [refetch,refresh]=useState(0);
  const [changed,change]=useState(0);
  const [expanded,expand]=useState<string[]>([]);
  const [options,toggleOptions]=useState(false);
  const [copied,mark]=useState<Record<string,string>>({});
  const plan=planner.plans.find(p=>p.id===planId);
  useEffect(()=>{
    if(!file){url('');return}
    const link=URL.createObjectURL(file);url(link);
    return ()=>URL.revokeObjectURL(link);
  },[file]);
  async function request(path:string,method='GET',body?:unknown){
    if(guest){if(path==='/feed')return samples;throw Error('Для публикации открой приложение в Telegram')}
    const multi=body instanceof FormData;
    const r=await fetch(base+path,{method,headers:body&&!multi?{'Content-Type':'application/json'}:undefined,body:multi?body:JSON.stringify(body)});
    const result=await r.json().catch(()=>null);
    if(!r.ok||!result)throw Error(result?.error||'Клуб временно недоступен');
    return result;
  }
  useEffect(()=>{
    let live=true;
    request('/feed').then((value:ClubData)=>{
      if(!live)return;
      // The local dev API and guest feed already include the sample profiles.
      update(demo ? value : {
        ...value,
        members:[...value.members,...samples.members],
        posts:[...value.posts,...samples.posts]
      });
      fail('');
    }).catch(e=>{if(live)fail(e.message)});
    return ()=>{live=false};
  },[refetch]);
  async function mutate(path:string,method:string,body?:unknown,after?:()=>void){
    if(busy)return;
    wait(true);fail('');inform('');
    try {
      await request(path,method,body);confirm('');after?.();refresh(n=>n+1);
    }catch(e){fail(e instanceof Error?e.message:'Не удалось сохранить')}
    finally{wait(false)}
  }
  function go(next:Tab,id=''){
    setTab(next);visit(id);confirm('');inform('');fail('');window.scrollTo(0,0);
  }
  const reload=<button className="club-icon" aria-label="Обновить" onClick={()=>refresh(n=>n+1)}><RefreshCw size={17}/></button>;
  if(!club)return <div role="status">{error||'Открываем клуб…'} {reload}</div>;
  const self=club.members.find(m=>m.id===club.me);
  const members=club.members.filter(m=>examples||!m.example);
  const find=(id:string)=>club.members.find(m=>m.id===id);
  const posts=club.posts.filter(p=>examples||!find(p.author)?.example);
  const quotes=posts.filter(p=>p.kind==='quote');
  const quote=quotes.length?quotes[Math.floor(Date.parse(planner.today)/86400000)%quotes.length]:undefined;
  const scores=publicScores(data.attempts,data.profile.timezone);
  const board=ranking(members.some(m=>!m.example&&m.scores.length)?members.filter(m=>!m.example):members,planner.today,period,method,type,mode);
  const selected=find(person);
  function face(m:Member){
    return <span aria-hidden="true" className="club-face" data-avatar={m.example?m.id:undefined}>{!m.example&&initials(m.name)}</span>;
  }
  function author(m:Member){
    return <button className="club-author" onClick={()=>go(tab,m.id)}>{face(m)}<span><b>{m.name}</b><small>{m.sport}{m.id.startsWith('meme-')?' · пародия':m.example?' · пример':''}</small></span></button>
  }
  function requireMember(fn:()=>void){
    if(self)fn();else{go('Мой профиль');inform('Чтобы участвовать, выбери имя и открой профиль.')}
  }
  function copy(p:Publication){
    const work=p.plan!;
    const id=crypto.randomUUID();
    const next:Personal={...work,id,version:1,dates:[],sourceId:p.id,clubVideo:p.video?videoPath(base,p.id):undefined,
      exercises:work.exercises.map(x=>({...x,exerciseVersionId:crypto.randomUUID(),mediaId:null}))};
    if(planner.put(next)){mark(old=>({...old,[p.id]:id}));planner.select(id)}
    else fail('Не удалось записать тренировку в браузере');
  }
  function publish(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const payload={text:form.get('text'),kind,plan:kind==='plan'&&plan?snapshot(plan):undefined};
    const upload=new FormData();
    upload.append('payload',JSON.stringify(payload));if(file)upload.append('video',file);
    void mutate('/posts','POST',file?upload:payload,()=>{compose(false);attach(null);filter('');inform('Опубликовано в клубе')});
  }
  function card(p:Publication){
    const mine=p.author===club!.me;
    const own=p.reviews.find(r=>r.author===club!.me);
    const rating=p.reviews.length?(p.reviews.reduce((sum,r)=>sum+r.stars,0)/p.reviews.length).toFixed(1):null;
    const local=planner.plans.find(x=>x.sourceId===p.id||x.id===copied[p.id]);
    const endpoint='/posts/'+p.id;
    const isOpen=expanded.includes(p.id);
    const isDay=p.id===quote?.id;
    const liked=p.likes.includes(club!.me);
    const date=new Date(p.created).toLocaleDateString('ru-RU',{day:'numeric',month:'short'});
    return <article id={p.id} className={'club-post'+(isDay?' club-quote':'')} key={p.id}>
      <div className="club-row">{author(find(p.author)!)}<small>{date}</small></div>
      {isDay&&<strong className="daily-label">Цитата дня</strong>}
      <p className="club-body">{p.kind==='quote'?'«'+p.text+'»':p.text}</p>
      {p.id==='joke-2'&&<div className="cat-dunk" role="img" aria-label="Рыжий кот забивает сверху"/>}
      {p.video&&<video controls playsInline preload="metadata" src={videoPath(base,p.id)} aria-label="Видео автора"/>}
      {p.plan&&<section className="post-plan">
        {p.id==='example-plan'&&<div className="demo-spike" role="img" aria-label="Волейболистка в прыжке у сетки" />}
        <div className="plan-options">
          <button type="button" className="expand-plan" aria-expanded={isOpen} onClick={()=>expand(prev=>isOpen?prev.filter(id=>id!==p.id):[...prev,p.id])}>
            <span><b>{p.plan.title}</b><small>{p.plan.exercises.length} упр. · {p.plan.exercises.reduce((total,x)=>total+x.sets,0)} подх.</small></span><ChevronDown size={16}/>
          </button>
          <button type="button" className="save-plan" aria-label={local?'Открыть в моём плане':'Взять тренировку себе'} onClick={()=>{if(local){planner.select(local.id);openPlan()}else copy(p)}}>
            {local?<BookmarkCheck size={17}/>:<Bookmark size={17}/>}<span>{local?'В плане':'Взять себе'}</span>
          </button>
        </div>
        {isOpen&&<PlanView plan={p.plan}/>}
      </section>}
      {find(p.author)?.example ? <div className="post-actions">
        <button className="club-icon like-action" aria-pressed={funLikes.includes(p.id)} aria-label="Нравится" onClick={()=>{
          const next=funLikes.includes(p.id)?funLikes.filter(id=>id!==p.id):[...funLikes,p.id];
          reactTo(next);localStorage.setItem('lj-demo-hearts',JSON.stringify(next))
        }}><Heart size={20} fill={funLikes.includes(p.id)?'currentColor':'none'}/></button>
        {p.id==='joke-1'&&<button className="club-icon" onClick={()=>document.getElementById('joke-2')?.scrollIntoView({block:'center'})}><MessageCircle size={18}/> 1 ответ</button>}
      </div> : <><div className="post-actions">
        <button aria-pressed={liked} className="club-icon like-action" aria-label={'Поддержать · '+p.likes.length} disabled={busy} onClick={()=>requireMember(()=>void mutate(endpoint+'/like','POST'))}><Heart size={20} fill={liked?'currentColor':'none'}/>{p.likes.length||null}</button>
        {rating&&<span className="post-average"><Star size={16}/> {rating}</span>}
        {mine&&<button className="text-button delete-post" disabled={busy} onClick={()=>pending===p.id?void mutate(endpoint,'DELETE'):confirm(p.id)}>{pending===p.id?'Подтвердить':'Удалить'}</button>}
      </div>
      <details className="club-reviews"><summary aria-label={'Отзывы ('+p.reviews.length+')'}><MessageCircle size={19}/><span>Отзывы ({p.reviews.length})</span></summary>
        {p.reviews.map(r=><div key={r.author} className="club-comment"><button className="text-button" onClick={()=>go(tab,r.author)}>{find(r.author)?.name} · {r.stars}/5</button><p>{r.text}</p></div>)}
        {!mine&&(self?<form className="club-form" onSubmit={e=>{
          e.preventDefault();const f=new FormData(e.currentTarget);
          void mutate(endpoint+'/review','PUT',{text:f.get('review'),stars:Number(f.get('stars'))},()=>inform('Отзыв сохранён'));
        }}>
          <label className="field">Оценка<select name="stars" required defaultValue={own?.stars??''}><option value="">Выбери оценку</option>{[5,4,3,2,1].map(s=><option key={s} value={s}>{s} из 5</option>)}</select></label>
          <label className="field">Отзыв<textarea name="review" maxLength={600} required defaultValue={own?.text}/></label>
          <button className="button secondary" disabled={busy}>{own?'Обновить отзыв':'Оставить отзыв'}</button>
          {own&&<button className="text-button" type="button" onClick={()=>void mutate(endpoint+'/review','DELETE')}>Удалить отзыв</button>}
        </form>:<button className="text-button" onClick={()=>go('Мой профиль')}>Открыть профиль для отзыва</button>)}
      </details></>}
    </article>
  }
  return <section className="club">
    <div className="club-row club-top"><h1>Клуб</h1>
      <div>{reload}<button className="club-icon" aria-label="Настроить ленту" aria-expanded={options} onClick={()=>toggleOptions(!options)}><SlidersHorizontal size={18}/></button>
      <button className="club-icon" aria-label="Создать запись" onClick={()=>{go('Лента');compose(true);requireMember(()=>{})}}><SquarePen size={20}/></button></div>
    </div>
    <div className="club-tabs">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>go(t)}>{t}</button>)}</div>
    {options&&<div className="feed-options">
      <select aria-label="Фильтр ленты" value={feed} onChange={e=>{filter(e.target.value);go('Лента')}}><option value="">Все записи</option>{Object.entries(labels).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select>
      <label className="example-switch"><input type="checkbox" checked={examples} onChange={e=>{showExamples(e.target.checked);localStorage.setItem('lj-club-examples',e.target.checked?'on':'off');visit('')}}/>Показывать примеры участников</label>
    </div>}
    {error&&<p role="alert" className="error">{error}</p>}
    {notice&&<p role="status" className="success">{notice}</p>}
    {selected?<><button className="text-button" onClick={()=>go(tab)}><ArrowLeft size={17}/> Назад</button>
      <div className="club-person">{face(selected)}<h2>{selected.name}</h2><p>{selected.sport}{selected.id.startsWith('meme-')?' · пародия':selected.example?' · пример':''}</p><p>{selected.bio}</p></div>
      <h3>Открытые результаты</h3>
      {!selected.scores.length&&<p className="muted small">Нет опубликованных замеров</p>}
      <div className="club-history">{[...selected.scores].sort((a,b)=>b.day.localeCompare(a.day)).map((s,i)=><div key={i}><small>{day(s.day)} · {s.type==='approach'?'С разбега':'С места'} · {s.method==='flight'?'полёт':'касание'}</small><b>{cm(s.cm)}</b></div>)}</div>
      <h3>Публикации</h3>{posts.filter(p=>p.author===selected.id).map(card)}
    </>:tab==='Лента'?<>
      {feed&&<button className="text-button" onClick={()=>filter('')}>{labels[feed as Publication['kind']]} · снять фильтр</button>}
      {edit&&self&&<div className="club-row"><h2>Новая запись</h2><button className="text-button" onClick={()=>{compose(false);attach(null)}}>Отмена</button></div>}
      {edit&&self&&<form className="club-form panel" onSubmit={publish}>
        <label className="field">Что публикуем<select value={kind} onChange={e=>{pick(e.target.value as typeof kind);attach(null)}}>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        {kind==='plan'&&<><label className="field">Своя тренировка<select required value={planId} onChange={e=>choose(e.target.value)}><option value="">Выбери план</option>{planner.plans.map(p=><option value={p.id} key={p.id}>{p.title}</option>)}</select></label>
          {!planner.plans.length&&<button type="button" className="text-button" onClick={openPlan}>Создать тренировку в плане</button>}
          {plan&&<PlanView plan={snapshot(plan)}/>}</>}
        <label className="field">{kind==='quote'?'Текст цитаты':'Описание'}<textarea key={kind} name="text" required maxLength={kind==='quote'?220:1500}/></label>
        {(kind==='plan'||kind==='video')&&<><label className="field">Видео техники · до 100 МБ<input key={kind} type="file" accept="video/mp4,video/webm,video/quicktime,.mov" required={kind==='video'} onChange={e=>attach(e.target.files?.[0]??null)}/></label>{preview&&<video controls playsInline src={preview}/>}</>}
        <small>Участники увидят текст, выбранное видео и показанные здесь упражнения с подсказками. Расписание и отчёты останутся личными.</small>
        <button className="button" disabled={busy||!!(file&&file.size>104857600)}>{busy?'Публикуем…':'Опубликовать'}</button>
        {file&&file.size>104857600&&<p className="error">Выбери видео до 100 МБ</p>}
      </form>}
      {!posts.some(p=>!feed||p.kind===feed)&&<p className="empty">Здесь пока нет публикаций</p>}
      {posts.filter(p=>!feed||p.kind===feed).map(card)}
    </>:tab==='Рейтинг'?<>
      <div className="segmented"><button aria-pressed={mode==='current'} onClick={()=>sort('current')}>Высота</button><button aria-pressed={mode==='gain'} onClick={()=>sort('gain')}>Прирост</button></div>
      <div className="club-filters">
        <select aria-label="Период" value={period} onChange={e=>range(+e.target.value)}><option value={30}>30 дней</option><option value={90}>90 дней</option><option value={0}>Вся история</option></select>
        <select aria-label="Тип прыжка" value={type} onChange={e=>jump(e.target.value as JumpType)}><option value="approach">С разбега</option><option value="standing">С места</option></select>
        <select aria-label="Метод" value={method} onChange={e=>measure(e.target.value as JumpMethod)}><option value="reach">Касание</option><option value="flight">Полёт</option></select>
      </div>
      <p className="muted small">{mode==='current'?'Сверху — лучший прыжок последнего дня, ниже — изменение с первого дня замеров.':'Сортировка по изменению за период. Высота указана за последний день.'}</p>
      {board[0]?.member.example&&<small>Демо-рейтинг · вымышленные результаты</small>}
      <div>{board.map(r=><button className="rank-row" key={r.member.id} onClick={()=>go(tab,r.member.id)}>
        <span>{r.place}</span>{face(r.member)}
        <span><b>{r.member.name}</b><small>{day(r.last[0])}{r.days?' · '+r.days+' дн.':''}</small></span>
        <span className="rank-stat">
          <strong>{cm(r.last[1])}</strong>
          <small data-sign={Math.sign(r.delta??0)}>{r.delta===null?'Нет пары':(r.delta>0?'+':r.delta<0?'−':'')+cm(Math.abs(r.delta))}</small>
        </span>
      </button>)}</div>
      <small>Результаты публикуют участники. Тренер их не проверял.</small>
      {!board.length&&<p className="muted">Нет подходящих замеров</p>}
      <button className="button secondary" onClick={()=>go('Мой профиль')}>Управлять моими результатами</button>
    </>:tab==='Люди'?<>
      <label className="field">Найти участника<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Имя или вид спорта"/></label>
      {members.filter(m=>(m.name+' '+m.sport).toLowerCase().includes(query.toLowerCase())).map(m=><div className="club-row" key={m.id}>{author(m)}<small>Записей · {posts.filter(p=>p.author===m.id).length}</small></div>)}
    </>:guest?<a className="button" href="https://t.me/lexapisun_bot">Открыть клуб в Telegram</a>:<form className="club-form" key={changed} onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);const share=f.has('share');
      void mutate('/profile','PUT',{name:f.get('name'),sport:f.get('sport'),bio:f.get('bio'),share,scores:share?scores:[]},()=>{go('Лента');inform('Профиль обновлён')});
    }}>
      <h2>{self?'Профиль в клубе':'Открыть профиль'}</h2>
      <label className="field">Имя в клубе<input name="name" required maxLength={50} defaultValue={self?.name??data.profile.displayName}/></label>
      <label className="field">Вид спорта<input name="sport" required maxLength={45} defaultValue={self?.sport??'Волейбол'}/></label>
      <label className="field">О себе<textarea name="bio" maxLength={300} defaultValue={self?.bio}/></label>
      <label className="club-consent"><input type="checkbox" name="share" defaultChecked={!!self?.scores.length}/>Показать лучшие замеры по дням и участвовать в рейтинге</label>
      <small>{demo?'Доступ к профилю хранится в браузере. Очистка cookie приведёт к потере доступа. ':''}Доступно результатов — {scores.length}. При сохранении обновится список дат, высот и методов. Личные заметки, календарь и исходные видео не публикуются.</small>
      <button className="button" disabled={busy}>{self?'Сохранить профиль':'Открыть профиль в клубе'}</button>
      {self&&<><button className="button secondary" type="button" onClick={()=>go(tab,self.id)}>Как видят другие</button>
        <button className="text-button" disabled={busy} type="button" onClick={()=>pending==='close'?void mutate('/profile','DELETE',undefined,()=>{change(n=>n+1);go('Лента')}):confirm('close')}>{pending==='close'?'Удалить профиль, записи, видео и отзывы':'Закрыть профиль клуба'}</button>
        <small>Копии планов у других участников сохранятся без доступа к удалённым видео.</small></>}
    </form>}
  </section>;
}
