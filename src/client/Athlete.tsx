import type {Clip} from './ClipEditor';
import './chat.css';
import {ArrowUp,RotateCcw} from 'lucide-react';
import {lazy,Suspense,useRef,useEffect} from 'react';
import {videoStore} from './videoStore';
import {Calendar} from './Calendar';
import type {Planner} from './planner';
import { ResultCard } from './ResultCard';
import {Attempts, Approach} from './Court';
import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChevronRight, Plus } from 'lucide-react';
import { calcJump, goalProgress } from '../domain/metrics';
import type { AppData, JumpAttempt, JumpInput, JumpMethod, JumpType, Profile } from '../shared/contracts';

const ClipEditor=lazy(()=>import('./ClipEditor').then(m=>({default:m.ClipEditor})));
const number = (value: number, digits = 1) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(value);
const formatDate = (date: string, timezone: string) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: timezone }).format(new Date(date));
const byTime = (a: JumpAttempt, b: JumpAttempt) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt);

// Four hand-traced poses from the approach jump, in chronological order.
export function JumpSequence() {
  return <span className="jump-sequence" aria-hidden="true">
    <svg viewBox="27 29 215 290"><polygon points="27 36 42 29 49 34 56 52 96 65 144 77 136 57 133 36 141 37 149 53 158 69 162 56 179 43 192 44 202 51 199 67 193 71 193 86 180 97 177 115 165 136 159 171 173 179 175 190 190 208 203 267 212 285 235 276 242 279 238 289 204 319 193 317 191 295 173 234 164 223 125 259 113 291 115 307 105 310 90 296 91 281 105 269 120 249 138 220 119 216 101 194 99 175 108 146 117 117 130 98 99 85 51 58 34 56" /></svg>
    <svg viewBox="29 18 131 471"><polygon points="61 164 65 131 58 122 60 109 71 101 81 100 109 50 118 18 129 20 125 44 110 83 99 105 106 127 136 105 149 74 139 68 142 56 158 57 160 84 152 108 144 123 113 146 118 166 115 196 106 225 105 253 109 313 98 318 96 374 88 412 89 444 106 477 103 483 77 480 63 467 67 483 55 489 41 483 29 453 41 433 41 410 37 381 49 309 46 263 64 218" /></svg>
    <svg viewBox="25 46 189 355"><polygon points="68 124 69 105 79 92 96 84 110 50 121 46 136 55 119 54 108 84 118 96 126 109 117 126 129 132 179 128 194 118 193 108 206 103 214 111 210 124 194 142 175 149 148 150 168 209 154 222 162 260 167 293 164 329 156 341 108 348 71 360 52 380 45 399 32 401 25 387 32 346 43 339 46 347 55 326 63 325 67 346 89 331 110 321 111 298 95 256 96 231 102 213 95 175 80 157 74 128" /></svg>
    <svg viewBox="32 52 199 417"><polygon points="135 86 139 69 157 52 181 52 204 59 195 76 196 91 181 99 189 125 180 196 196 215 207 279 215 331 209 395 215 431 231 455 227 462 199 457 178 429 190 386 183 345 180 308 167 282 155 284 154 319 149 393 152 430 166 463 163 469 136 465 127 439 130 399 123 352 126 316 115 279 106 246 105 156 82 182 60 235 64 252 51 265 32 261 33 248 47 233 62 185 85 128 93 111 115 96" /></svg>
  </span>;
}

export function Today({ data, planner, onNavigate }: { planner:Planner; data: AppData; onNavigate: (page: string) => void }) {
  const { profile, attempts } = data;
  const plans = [...planner.plans.filter(p=>p.dates.includes(planner.today)), ...data.plans];
  const open=(id:string)=>{planner.select(id);onNavigate('plan')};
  const latest = attempts.filter(item => item.method === 'reach' && item.jumpType === 'approach').sort(byTime).at(-1);
  const current = latest?.jumpTouchCm;
  const target = profile.targetTouchCm;
  const baseline = profile.baselineTouchCm;
  const progress = baseline !== null && target !== null && target > baseline && current !== undefined ? goalProgress(baseline, current, target) : null;
  const today = new Date();
  return <>
    <header className="page-header"><div><h1>Сегодня</h1><p className="muted">{new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: profile.timezone }).format(today)}</p></div></header>
    <div className="today-grid">
      <section className="today-main">
        <Calendar data={data} planner={planner} open={day=>{planner.report(day);onNavigate('reports')}} />
        <section className="today-training">{plans[0] ? <><div className="training-summary"><div><h2>{plans[0].title}</h2><p className="muted small">Упражнений — {plans[0].exercises.length}</p></div></div><button className="button full" onClick={() => open(plans[0].id)}>Открыть тренировку <ArrowRight size={17} /></button></> : <><p className="muted">План тренировок пока не назначен</p><button className="button full" onClick={() => onNavigate('plan')}>Создать тренировку</button></>}</section>
        
        <section className="recent-section"><div className="section-title"><h2>Последние замеры</h2><button className="text-button" onClick={() => onNavigate('progress')}>Все <ChevronRight size={15} /></button></div>{attempts.length ? [...attempts].sort(byTime).reverse().slice(0, 3).map(attempt => <div className="record-row" key={attempt.id}><div><h3>{attempt.jumpType === 'approach' ? 'С разбега' : 'С места'}</h3><p className="muted small">{formatDate(attempt.occurredAt, profile.timezone)} · {attempt.method === 'reach' ? 'по касанию' : 'время полёта'}</p></div><strong>{number(attempt.heightCm)} см</strong></div>) : <p className="empty">Пока нет замеров</p>}</section>
      </section>
      <aside className="today-side">
        <section className="touch-hero">
          <img alt="" src="/intro/spike.webp" />
          <div className="touch-copy">
            <p>Касание с разбега</p>
            <strong>{current === undefined ? '—' : number(current)} <small>см</small></strong>
            <p>{target === null ? 'Задай цель' : current === undefined ? 'Цель '+target+' см' : current>=target ? 'Цель достигнута' : 'Ещё '+number(target-current)+' см до цели'}</p>
          </div>
          <div className="target-line">
            <button onClick={()=>onNavigate('profile')}>{target===null?'Задать цель':'Цель '+number(target)+' см'} <ChevronRight size={16}/></button>
            {progress!==null && <div className="goal-track" role="progressbar" aria-label="Прогресс от старта к цели" aria-valuenow={Math.round(Math.max(0,Math.min(1,progress))*100)}>
              <span style={{width:Math.max(0,Math.min(1,progress))*100+'%'}}/>
            </div>}
          </div>
        </section>
        <button className="button secondary full" onClick={()=>onNavigate('measure')}><Plus size={17}/> Новый замер</button>
      </aside>
    </div>
  </>;
}

export function Measure({ profile, attempts, onSave }: { profile: Profile; attempts: JumpAttempt[]; onSave: (input: JumpInput) => Promise<JumpAttempt> }) {
  const [clip,setClip]=useState<Clip|null>(null);
  const [reset,clear]=useState(0);
  const [videoError,setVideoError]=useState('');
  const [method, setMethod] = useState<JumpMethod>('reach');
  const [jumpType, setType] = useState<JumpType>('approach');
  const [standing, setStanding] = useState(String(profile.standingReachCm ?? ''));
  const [touch, setTouch] = useState('');
  const [flight, setFlight] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const input: JumpInput = { method, jumpType, note, ...(method === 'reach' ? { standingReachCm: Number(standing), jumpTouchCm: Number(touch) } : { flightTimeS: clip ? clip.duration : Number(flight) }) };
  let height: number | null = null;
  try { if (method === 'reach' ? standing && touch : clip ? clip.duration : flight) height = calcJump(input).heightCm; } catch { /* Validation is shown on submit. */ }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setSaved(false);
    try {
      if(clip && method==='flight' && !clip.duration) throw Error(clip.error||'Проверь метки');
      calcJump(input); setSaving(true);setVideoError('');
      const attempt=await onSave(input);
      if(clip) {
        try {
          await videoStore.put({id:crypto.randomUUID(),attemptId:attempt.id,name:clip.file.name,file:clip.file,marks:clip.marks,attemptSnapshot:attempt,ownerId:profile.id});
        } catch {setVideoError('Замер сохранён, но для видео не хватило места или браузер запретил запись. Прикрепи его в разделе «Прогресс».')}
      }
      setSaved(true);
    }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Не удалось сохранить замер'); }
    finally { setSaving(false); }
  }
  return <><header className="page-header"><div><h1>Замер прыжка</h1></div></header><div className="measure-layout"><form className="panel stack measure-form" onSubmit={submit} onChange={e=>{if(!(e.target as HTMLElement).closest('.clip-editor'))setSaved(false)}}>
    <Suspense fallback={<p role="status">Открываем плеер…</p>}><ClipEditor key={reset} locked={saving||saved} change={value=>{
      setClip(value);setError('');setSaved(false);if(value)setMethod('flight');
    }}/></Suspense>
    <div className="segmented" aria-label="Метод замера">{([['reach', 'По касанию'], ['flight', 'Время полёта']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={method === value} onClick={() => { setMethod(value); setError(''); setSaved(false); }}>{label}</button>)}</div><label className="field">Тест<select value={jumpType} onChange={event => setType(event.target.value as JumpType)}><option value="approach">С разбега</option><option value="standing">С места</option></select></label>{method === 'reach' ? <div className="split-fields"><label className="field">Касание стоя, см<input type="number" required min="1" max="500" step="0.1" value={standing} onChange={event => setStanding(event.target.value)} /></label><label className="field">В прыжке, см<input type="number" required min="1" max="500" step="0.1" value={touch} onChange={event => setTouch(event.target.value)} placeholder="312" /></label></div> : clip ? null : <label className="field">Время полёта, с<input type="number" required min="0.001" max="2" step="0.001" value={flight} onChange={event => setFlight(event.target.value)} placeholder="0,650" /></label>}<div className="measurement-result"><JumpSequence /><span className="muted small">{method === 'reach' ? 'Разница касаний' : 'Расчётная высота'}</span><strong key={height}>{height === null ? '—' : number(height)} <span>см</span></strong></div><Attempts attempts={attempts} timezone={profile.timezone} method={method} type={jumpType} saved={saved} /><label className="field">Заметка<textarea maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></label>{error ? <p className="error" role="alert">{error}</p> : null}{videoError&&<p role="alert" className="error">{videoError}</p>}
    {saved ? <p className="success row" role="status"><Check size={17} /> Замер сохранён{clip&&!videoError?' · видео в «Прогрессе»':''}</p> : null}{saved ? <button className="button" key="again" type="button" onClick={event=>{
    setClip(null);clear(n=>n+1);setVideoError('');setTouch(''); setFlight(''); setNote(''); setSaved(false);
    event.currentTarget.form?.querySelector<HTMLInputElement>('input[placeholder]')?.focus();
  }}>Следующая попытка</button> : <button className="button" key="save" disabled={saving||!!(clip&&method==='flight'&&!clip.duration)}>{saving ? 'Сохраняем…' : saved ? 'Сохранено' : 'Сохранить замер'}</button>}</form><aside className="measurement-help"><h2>{method === 'reach' ? 'Как измерить' : 'Про время полёта'}</h2>{method === 'reach' ? <ol><li>Встань рядом с разметкой, пятки на полу. Вытяни руку и запиши касание стоя</li><li>Выполни выбранный тест и запиши самое высокое касание</li><li>Используй ту же руку, обувь и поверхность при повторном тесте</li></ol> : <><p className="muted">Введи реальное время между отрывом и приземлением. Скорость плеера и FPS замедленного экспорта для этого не подходят</p><p className="muted small">Формула предполагает одинаковую высоту центра масс при отрыве и приземлении. Метод не измеряет силу и мощность.</p></>}<p className="small muted">Замеры по касанию и времени полёта показываются раздельно</p></aside></div></>;
}

export function Progress({ data }: { data: AppData }) {
  const [method, setMethod] = useState<JumpMethod>('reach');
  const [jumpType, setType] = useState<JumpType>('approach');
  const attempts = data.attempts.filter(item => item.method === method && item.jumpType === jumpType).sort(byTime);
  const first = attempts[0]; const latest = attempts.at(-1);
  const best = attempts.length ? Math.max(...attempts.map(item => item.heightCm)) : null;
  const low = attempts.length ? Math.floor(Math.min(...attempts.map(item => item.heightCm)) / 5) * 5 - 2 : 0;
  const high = attempts.length ? Math.ceil(Math.max(...attempts.map(item => item.heightCm)) / 5) * 5 + 2 : 100;
  const [pointId, selectPoint] = useState('');
  const selected = attempts.find(a=>a.id===pointId) ?? latest;
  const points = attempts.map((item,index) => ({ x: attempts.length>1 ? 48 + index / (attempts.length-1) * 560 : 328, y: 198 - (item.heightCm - low) / (high - low) * 150, item }));
  return <><div className="progress-filters"><label className="field">Метод<select value={method} onChange={event => setMethod(event.target.value as JumpMethod)}><option value="reach">По касанию</option><option value="flight">Время полёта</option></select></label><label className="field">Тест<select value={jumpType} onChange={event => setType(event.target.value as JumpType)}><option value="approach">С разбега</option><option value="standing">С места</option></select></label></div><section className="panel progress-panel"><div className="section-title"><h2>Высота прыжка</h2><span className="muted small">Замеров — {attempts.length}</span></div><div key={method+jumpType} className="progress-stats"><div><span className="muted small">Последний</span><strong>{latest ? number(latest.heightCm) : '—'} <small>см</small></strong></div><div><span className="muted small">Лучший</span><strong>{best === null ? '—' : number(best)} <small>см</small></strong></div><div><span className="muted small">С первого замера</span><strong>{first && latest && attempts.length > 1 ? `${latest.heightCm >= first.heightCm ? '+' : ''}${number(latest.heightCm - first.heightCm)}` : '—'} <small>см</small></strong></div></div>{points.length ? <svg className="progress-chart" viewBox="0 0 656 250" role="img" aria-label={`Высота прыжка: ${attempts.map(item => `${formatDate(item.occurredAt, data.profile.timezone)} — ${number(item.heightCm)} см`).join('; ')}`}>{[low, (low + high) / 2, high].map(value => { const y = 198 - (value - low) / (high - low) * 150; return <g key={value}><line x1="48" x2="608" y1={y} y2={y} className="chart-grid" /><text x="8" y={y + 4}>{number(value, 0)}</text></g>; })}<polyline pathLength="1" key={method + jumpType} points={points.map(point => `${point.x},${point.y}`).join(' ')} className="chart-line" />{points.map(({ x, y, item }) => <circle key={item.id} cx={x} cy={y} r={item===selected?10:6} onClick={()=>selectPoint(item.id)} className="chart-dot"><title>{number(item.heightCm)} см</title></circle>)}<text x="48" y="233">{formatDate(first.occurredAt, data.profile.timezone)}</text>{attempts.length > 1 ? <text x="608" y="233" textAnchor="end">{formatDate(latest!.occurredAt, data.profile.timezone)}</text> : null}</svg> : <p className="empty">Для этого теста пока нет замеров</p>}
    {selected && <div className="point-picker">
      <div className="section-title"><span>Попытка {attempts.indexOf(selected)+1} · {formatDate(selected.occurredAt,data.profile.timezone)}</span><strong>{number(selected.heightCm)} см</strong></div>
      {attempts.length>1 && <input aria-label="Попытка на графике" type="range" min="0" max={attempts.length-1} value={attempts.indexOf(selected)} onChange={event=>selectPoint(attempts[Number(event.target.value)].id)} />}
      <ResultCard attempt={selected} timezone={data.profile.timezone}/>
    </div>}</section><Approach data={data} method={method} /><section className="history-section"><div className="section-title"><h2>История замеров</h2></div>{[...attempts].reverse().map(attempt => <div className="history-row" key={attempt.id}><div><strong>{formatDate(attempt.occurredAt, data.profile.timezone)}</strong><p className="muted small">{attempt.note || 'Без заметки'}</p></div>{method === 'reach' ? <span className="muted small">{attempt.jumpTouchCm} − {attempt.standingReachCm} см</span> : <span className="muted small">{number(attempt.flightTimeS!, 3)} с</span>}<strong>{number(attempt.heightCm)} см</strong></div>)}<p className="muted small history-note">Изменения в профиле не влияют на прошлые замеры</p></section></>;
}

export function ProfileScreen({ profile, onSave, onAdmin, onLogout }: { profile: Profile; onSave: (profile: Profile) => Promise<void>; onAdmin: () => void; onLogout: () => Promise<void> }) {
  const [draft, setDraft] = useState(profile); const [error, setError] = useState(''); const [saving, setSaving] = useState(false); const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setSaved(false);
    try {
      if (!draft.displayName.trim()) throw new Error('Укажи имя');
      new Intl.DateTimeFormat('ru-RU', { timeZone: draft.timezone }).format();
      if (draft.standingReachCm !== null && (!Number.isFinite(draft.standingReachCm) || draft.standingReachCm <= 0 || draft.standingReachCm > 500)) throw new Error('Касание стоя должно быть от 1 до 500 см');
      if (draft.targetTouchCm !== null && draft.baselineTouchCm !== null) goalProgress(draft.baselineTouchCm, draft.baselineTouchCm, draft.targetTouchCm);
      setSaving(true); await onSave({ ...draft, displayName: draft.displayName.trim() }); setSaved(true);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Профиль не сохранён'); } finally { setSaving(false); }
  }
  function numeric(key: 'standingReachCm' | 'baselineTouchCm' | 'targetTouchCm', value: string) { setDraft({ ...draft, [key]: value === '' ? null : Number(value) }); }
  return <><header className="page-header"><div><h1>Профиль</h1></div></header><form className="panel stack profile-form" onSubmit={submit} onChange={() => setSaved(false)}><label className="field">Имя<input required maxLength={80} value={draft.displayName} onChange={event => setDraft({ ...draft, displayName: event.target.value })} /></label><label className="field">Касание стоя, см<input type="number" min="1" max="500" step="0.1" value={draft.standingReachCm ?? ''} onChange={event => numeric('standingReachCm', event.target.value)} /></label><div className="split-fields"><label className="field">Стартовое касание, см<input type="number" min="1" max="500" step="0.1" value={draft.baselineTouchCm ?? ''} onChange={event => numeric('baselineTouchCm', event.target.value)} /></label><label className="field">Цель по касанию, см<input type="number" min="1" max="500" step="0.1" value={draft.targetTouchCm ?? ''} onChange={event => numeric('targetTouchCm', event.target.value)} /></label></div><p className="muted small">Цель относится к касанию с разбега. Стартовое значение — начало этого пути к цели</p><label className="field">Часовой пояс<input required value={draft.timezone} onChange={event => setDraft({ ...draft, timezone: event.target.value })} placeholder="Europe/Moscow" /></label>{error ? <p role="alert" className="error">{error}</p> : null}{saved ? <p className="success" role="status">Профиль сохранён</p> : null}<button className="button" disabled={saving}>{saving ? 'Сохраняем…' : 'Сохранить'}</button></form><div className="profile-actions">{profile.role === 'admin' ? <button className="button secondary" onClick={onAdmin}>Управление приложением</button> : null}<button className="button quiet" onClick={() => void onLogout().catch(failure => setError(failure.message))}>Выйти</button></div></>;
}

type ChatTurn={question:string;answer:string;chart?:boolean};

export function AIScreen({data}:{data:AppData}){
  const jumps=data.attempts.filter(a=>a.jumpType==='approach'&&a.method==='reach').sort(byTime);
  const recent=jumps.slice(-5);
  const best=jumps.reduce((v,j)=>Math.max(v,j.heightCm),0);
  const sample=recent.length<2;
  const values=sample?[64,67,66,69,72]:recent.map(j=>j.heightCm);
  const delta=Number((values.at(-1)!-values[0]).toFixed(1));
  const low=Math.min(...values),range=Math.max(...values)-low;
  const points=values.map((v,i)=>[15+i*250/(values.length-1),range?62-43*(v-low)/range:40]);
  const path=points.map(([x,y],i)=>(i?'L':'M')+x+' '+y).join(' ');
  const initial:ChatTurn={
    question:'Как изменился мой прыжок с разбега?',
    answer:(sample?'Пример разбора. ':'')+'За '+values.length+' '+(values.length===5?'замеров':'замера')+' высота '+(delta===0?'осталась на уровне '+number(values[0])+' см.':(delta>0?'выросла':'снизилась')+' с '+number(values[0])+' до '+number(values.at(-1)!)+' см.'),
    chart:true
  };
  const prompts=[
    {label:'Мой рекорд',question:'Какой мой лучший прыжок с разбега?',answer:jumps.length?number(best)+' см по разнице касаний.':'В дневнике пока нет прыжков с разбега по касанию.'},
    {label:'Тренировки',question:'Сколько тренировок я завершил?',answer:'Завершено тренировок за всё время — '+data.workouts.length+'.'},
    {label:'Динамика',question:'Сравни последние два замера',answer:sample?'Для сравнения добавь два замера с разбега по касанию.':recent.slice(-2).map(j=>formatDate(j.occurredAt,data.profile.timezone)+' — '+number(j.heightCm)+' см').join(' · ')}
  ];
  const [turns,setTurns]=useState<ChatTurn[]>([]);
  const [draft,setDraft]=useState('');
  const log=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(log.current)log.current.scrollTop=turns.length?log.current.scrollHeight:0},[turns]);
  function send(turn:ChatTurn){
    setTurns(prev=>[...prev,turn]);
    setDraft('');
  }
  return <section className="jump-chat" aria-label="Чат с ассистентом">
    <header><h1>Мой AI</h1><span>Демо</span>
      <button aria-label="Начать заново" title="Начать заново" disabled={!turns.length&&!draft} onClick={()=>{setTurns([]);setDraft('')}}><RotateCcw size={18}/></button>
    </header>
    <div className="chat-log" ref={log} role="log" aria-label="Переписка">
      {[initial,...turns].map((turn,i)=><article key={i}>
        <p className="chat-question">{turn.question}</p>
        <div className="chat-sign"><i aria-hidden="true"/>Lyokha AI</div>
        <p>{turn.answer}</p>
        {turn.chart&&<figure>
          <figcaption>{sample?'Пример':'С разбега'} · по касанию</figcaption>
          <div className="chat-score">{number(values.at(-1)!)} см <small>{delta>0?'+':''}{number(delta)} см</small></div>
          <svg preserveAspectRatio="none" viewBox="0 0 280 78" role="img" aria-label={'Высота в сантиметрах — '+values.join(', ')}>
            <defs><linearGradient id="jump-fill" x2="0" y2="100%"><stop stopColor="currentColor" stopOpacity=".19"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
            <path d="M15 20H265M15 41H265M15 62H265" stroke="currentColor" strokeOpacity=".15" strokeDasharray="3 4"/>
            <path d={path+' V78 H15 Z'} fill="url(#jump-fill)"/>
            <path d={path} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round"/>
            {points.map(([x,y],k)=><circle key={k} cx={x} cy={y} r={k===points.length-1?5:3.5} fill="currentColor" stroke="var(--surface)" strokeWidth="1.5"/>)}
          </svg>
          <footer><span>Первый замер</span><span>Последний</span></footer>
        </figure>}
      </article>)}
    </div>
    <div className="chat-shortcuts">{prompts.map(p=><button key={p.label} onClick={()=>send(p)}>{p.label}</button>)}</div>
    <form onSubmit={e=>{e.preventDefault();if(draft.trim())send({question:draft.trim(),answer:'Это демо чата. Пока могу показать рекорд, динамику и число тренировок по кнопкам ниже.'})}}>
      <input aria-label="Сообщение" placeholder="Спроси про свой прыжок…" value={draft} maxLength={500} onChange={e=>setDraft(e.target.value)}/>
      <button aria-label="Отправить" disabled={!draft.trim()}><ArrowUp size={21}/></button>
    </form>
  </section>
}
