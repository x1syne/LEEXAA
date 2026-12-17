import {Reports} from './Reports';
import {usePlanner} from './planner';
import { lazy, Suspense, Activity, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Menu, X } from 'lucide-react';
import { api } from './api';
import { readDemoData, saveDemoExercise, writeDemoData } from './Demo';
import { AIScreen, Measure, ProfileScreen, Progress, Today } from './Athlete';
import { Training } from './Training';
import { VideoCompare } from './VideoCompare';
import { Admin } from './Admin';
import { calcJump, volumeKgReps } from '../domain/metrics';
import type { AppData, ExerciseDraft, JumpInput, Profile, WorkoutInput } from '../shared/contracts';



const Community=lazy(()=>import('./Community').then(m=>({default:m.Community})));
const navigation = [
  { id: 'today', label: 'Сегодня' },
  { id: 'plan', label: 'План' },
  { id: 'measure', label: 'Замер' },
  { id: 'progress', label: 'Прогресс' },
  { id: 'club', label: 'Клуб' },
  { id: 'ai', label: 'Мой AI' },
];

async function serverData(): Promise<AppData> {
  const bootstrap = await api.bootstrap();
  const [exercises, media] = bootstrap.profile.role === 'admin' ? await Promise.all([api.exercises(), api.media()]) : [[], []];
  return { ...bootstrap, exercises, media };
}

export function App() {
  const [demo, setDemo] = useState(import.meta.env.PROD ? !window.Telegram?.WebApp?.initData : new URLSearchParams(location.search).get('demo') === '1');
  const [data, setData] = useState<AppData | null>(() => demo ? {...readDemoData(),...(import.meta.env.PROD?{profile:{...readDemoData().profile,role:'athlete' as const}}:{})} : null);
  const deviceKey=useRef('');
  const planner=usePlanner(data?.profile.id??'guest', data?.profile.timezone??'UTC');
  const [source,share]=useState('');
  const [page, setPage] = useState('today');
  const [menu, setMenu] = useState(false);
  const [loading, setLoading] = useState(!demo);
  const [connectionError, setConnectionError] = useState('');
  const initialization = useRef<Promise<AppData> | null>(null);

  useEffect(() => {
    window.Telegram?.WebApp?.ready();
    window.Telegram?.WebApp?.expand();
    if (demo) return;
    let active = true;
    initialization.current ??= (async () => {
      const init=window.Telegram?.WebApp?.initData;
      if(init){
        const identity=await api.login(init);
        if(identity.device){
          const key='lj-device-'+identity.id;
          deviceKey.current=key;
          const diary=readDemoData(key);
          if(diary.profile.id!==identity.id){
            diary.profile={id:identity.id,displayName:identity.displayName,role:'athlete',standingReachCm:null,baselineTouchCm:null,targetTouchCm:null,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone};
            diary.attempts=[];diary.workouts=[];
          }
          diary.profile.role='athlete';
          return diary;
        }
      }
      return serverData();
    })();
    initialization.current.then(value => { if (active) setData(value); }).catch(failure => { if (active) setConnectionError(failure instanceof Error ? failure.message : 'Не удалось подключиться'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [demo]);

  function navigate(next: string,planId='') { share(planId);setPage(next); setMenu(false); window.scrollTo({ top: 0 }); }
  function local(next: AppData) { writeDemoData(next,deviceKey.current||undefined); setData(next); }
  async function refresh() { setData(await serverData()); }
  async function saveProfile(profile: Profile) {
    if (!data) return;
    if (demo||deviceKey.current) { local({ ...data, profile }); return; }
    const { displayName, standingReachCm, baselineTouchCm, targetTouchCm, timezone } = profile;
    await api.profile({ displayName, standingReachCm, baselineTouchCm, targetTouchCm, timezone }); await refresh();
  }
  async function saveAttempt(input: JumpInput) {
    if (!data) throw Error('Нет профиля');
    const attempt=demo||deviceKey.current ? {...input,...calcJump(input),id:crypto.randomUUID(),occurredAt:new Date().toISOString()} : await api.attempt(input);
    if(demo||deviceKey.current) local({...data,attempts:[...data.attempts,attempt]});
    else setData(previous=>previous?{...previous,attempts:[...previous.attempts,attempt]}:previous);
    return attempt;
  }
  async function saveWorkout(input: WorkoutInput) {
    const own=planner.plans.find(p=>p.id===input.planId);
    if(own) return planner.finish(input,own);
    if (!data) return;
    if (demo||deviceKey.current) { const plan = data.plans.find(item => item.id === input.planId && item.version === input.planVersion); if (!plan) throw new Error('План изменился. Открой тренировку заново'); if (!data.workouts.some(item => item.id === input.id)) local({ ...data, workouts: [...data.workouts, { ...input, completedAt: new Date().toISOString(), planTitle: plan.title, volumeKgReps: volumeKgReps(input.sets) }] }); return; }
    await api.workout(input); await refresh();
  }
  async function saveExercise(id: string | null, draft: ExerciseDraft) {
    if (!data) return;
    if (demo) { local(saveDemoExercise(data, id, draft)); return; }
    await api.saveExercise(id, draft); await refresh();
  }
  async function publish(id: string) {
    if (!data) return;
    if (demo) { local({ ...data, exercises: data.exercises.map(item => item.id === id ? { ...item, current: { ...item.current, publishedAt: item.current.publishedAt ?? new Date().toISOString() } } : item) }); return; }
    await api.publish(id); await refresh();
  }
  async function archive(id: string) {
    if (!data) return;
    if (demo) { local({ ...data, exercises: data.exercises.map(item => item.id === id ? { ...item, archived: true } : item) }); return; }
    await api.archive(id); await refresh();
  }
  async function mediaUrl(id: string) { if (demo) return null; return (await api.mediaUrl(id)).url; }
  async function logout() { if (!demo) await api.logout(); setData(null); setLoading(false); setConnectionError('Сессия завершена. Открой приложение через Telegram'); }

  if (!data) return <main className="connection-screen"><div className="connection-brand">Lyokha Jump<span>Дневник прыжка</span></div><div className="connection-body"><h1>{loading ? 'Открываем дневник…' : 'Подключение приложения'}</h1><p className="muted">{loading ? 'Загружаем твой профиль и записи' : connectionError || 'Открой mini app через Telegram, чтобы войти'}</p>{!loading ? <><button className="button" onClick={() => location.reload()}>Попробовать снова</button>{import.meta.env.DEV ? <button className="button secondary" onClick={() => { setDemo(true); setData(readDemoData()); setLoading(false); }}>Открыть локальное демо</button> : null}</> : null}<p className="small muted">Личные данные доступны после проверки Telegram-сессии</p></div></main>;

  const diary = {...data, plans:[...planner.plans,...data.plans], workouts:[...planner.workouts,...data.workouts]};
  return <div className="app-shell">
    <aside className={`sidebar ${menu ? 'is-open' : ''}`}>
      <a className="wordmark" href="#" onClick={event => { event.preventDefault(); navigate('today'); }}>Lyokha Jump<span>Дневник</span></a>
      <button className="icon-button close-menu" onClick={() => setMenu(false)} aria-label="Закрыть меню"><X size={20} /></button>
      <nav className="desktop-nav" aria-label="Основная навигация">{navigation.map(item => <button key={item.id} className={(page === 'video' ? 'progress' : page==='reports'?'plan':page) === item.id ? 'nav-item active' : 'nav-item'} aria-current={(page === 'video' ? 'progress' : page==='reports'?'plan':page) === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>{item.label}</button>)}</nav>
      {data.profile.role === 'admin' ? <div className="admin-nav"><button className={page === 'admin' ? 'nav-item active' : 'nav-item'} onClick={() => navigate('admin')} aria-current={page === 'admin' ? 'page' : undefined}>Управление</button></div> : null}
      <button className="sidebar-profile" onClick={() => navigate('profile')}><span className="profile-initial">{data.profile.displayName.slice(0, 1)}</span><span>{data.profile.displayName}<small>{demo ? 'Демо' : 'Мой профиль'}</small></span><ChevronRight size={17} /></button>
    </aside>
    {menu ? <button className="menu-backdrop" onClick={() => setMenu(false)} aria-label="Закрыть навигацию" /> : null}
    <div className="workspace">
      <header className="mobile-header"><button className="icon-button" onClick={() => setMenu(true)} aria-label="Открыть меню"><Menu size={21} /></button><span className="mobile-title">Lyokha Jump</span><button className="icon-button account-link" onClick={() => navigate('profile')} aria-label="Профиль"><span className="account-letter">{data.profile.displayName.slice(0, 1)}</span></button></header>
      {deviceKey.current&&page!=='club'&&page!=='ai'&&<div className="demo-notice">Дневник хранится на этом устройстве</div>}
      {demo&&page!=='ai' ? <div className="demo-notice">{page==='club'?(import.meta.env.PROD?'Демо · Для публикаций открой клуб через Telegram':'Демо · Публикации видны участникам клуба'):'Демо · Личный дневник в этом браузере'}</div> : null}
      <main className="page-content" id="main-content">
        {page === 'today' ? <Today planner={planner} data={diary} onNavigate={navigate} /> : null}
        {page==='reports' && <Reports planner={planner} data={diary} back={()=>navigate('today')} open={id=>{planner.select(id);navigate('plan')}}/>}
        {page==='club'&&<Suspense fallback={<p role="status">Открываем клуб…</p>}><Community source={source} data={diary} demo={demo} planner={planner} openPlan={()=>navigate('plan')}/></Suspense>}
        <Activity mode={page === 'plan' ? 'visible' : 'hidden'}><Training publish={id=>navigate('club',id)} reports={()=>{planner.report('');navigate('reports')}} planner={planner} library={data.exercises.map(x=>x.current.title)} plans={diary.plans} workouts={diary.workouts} onSave={saveWorkout} onMedia={mediaUrl} /></Activity>
        {page === 'measure' ? <Measure attempts={data.attempts} profile={data.profile} onSave={saveAttempt} /> : null}
        {page === 'progress' ? <><header className="page-header"><h1>Прогресс</h1></header><div className="review-entry"><button className='button secondary' onClick={() => navigate('video')}>Сравнить видео прыжков</button>
          {import.meta.env.DEV && demo && <details className="sample-replay"><summary>Пример разбора по фазам</summary>
            <video controls playsInline preload="none" aria-label="Замах, отталкивание, полёт и приземление" src="/.superpowers/jump.mp4" />
          </details>}</div><Progress data={data} /></> : null}
        {page === 'video' ? <><button className="back-progress text-button" onClick={() => navigate('progress')}><ArrowLeft size={17} /> К прогрессу</button><VideoCompare ownerId={data.profile.id} attempts={data.attempts} /></> : null}
        {page === 'profile' ? <ProfileScreen profile={data.profile} onSave={saveProfile} onAdmin={() => navigate('admin')} onLogout={logout} /> : null}
        {page === 'ai' ? <AIScreen data={diary} /> : null}
        {page === 'admin' && data.profile.role === 'admin' ? <Admin exercises={data.exercises} media={data.media} onSave={saveExercise} onPublish={publish} onArchive={archive} onUpload={demo ? undefined : async file => { await api.upload(file); await refresh(); }} onMedia={mediaUrl} /> : null}
      </main>
    </div>
    <nav className="bottom-nav" aria-label="Нижняя навигация">{navigation.map(item => <button key={item.id} className={(page === 'video' ? 'progress' : page==='reports'?'plan':page) === item.id ? 'bottom-item active' : 'bottom-item'} aria-current={(page === 'video' ? 'progress' : page==='reports'?'plan':page) === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><span>{item.label}</span></button>)}</nav>
  </div>;
}




