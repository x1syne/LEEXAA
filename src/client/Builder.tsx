import {useState} from 'react';
import {shift,types,type Personal,type Planner,type Kind} from './planner';
import type {TrainingPlan} from '../shared/contracts';
import './planner.css';

const exercise=()=>({exerciseVersionId:crypto.randomUUID(),title:'',sets:3,reps:5,restS:90,cues:'',mediaId:null});
const fmt=(d:string)=>new Date(d).toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});

export function Builder({planner,selected,library}:{planner:Planner,selected?:TrainingPlan,library:string[]}) {
  const [draft,setDraft]=useState<Personal|null>(null);
  const [date,setDate]=useState(planner.today);
  const [weeks,setWeeks]=useState(1);
  const [confirm,ask]=useState(false);
  const own=planner.plans.find(p=>p.id===selected?.id);
  function open(source?:Personal) {
    ask(false);setWeeks(1);setDate(planner.today);
    setDraft(source??{id:crypto.randomUUID(),title:'',description:'',version:0,kind:'strength',dates:[],exercises:[exercise()]});
  }
  if(!draft) return <div className="build-tools">
    <button className="button secondary" onClick={()=>open()}>Создать тренировку</button>
    {own && <button className="text-button" onClick={()=>open(own)}>Изменить план</button>}
  </div>;
  const update=(patch:Partial<Personal>)=>setDraft({...draft,...patch});
  const editing=draft.version>0;
  return <form className="panel planner-form" onSubmit={e=>{
    e.preventDefault();
    const next={...draft,title:draft.title.trim(),version:draft.version+1,exercises:draft.exercises.map(x=>({...x,title:x.title.trim()}))};
    if(planner.put(next)){planner.select(next.id);setDraft(null)}
  }}>
    <div className="section-title"><h2>{editing?'Изменить тренировку':'Своя тренировка'}</h2><button type="button" className="text-button" onClick={()=>setDraft(null)}>Отмена</button></div>
    <label className="field">Название тренировки<input required pattern=".*\S.*" maxLength={70} placeholder="Например, взрывная сила" value={draft.title} onChange={e=>update({title:e.target.value})}/></label>
    <label className="field">Тип тренировки<select value={draft.kind} onChange={e=>update({kind:e.target.value as Kind})}>
      {Object.entries(types).filter(([id])=>id!=='test').map(([id,title])=><option value={id} key={id}>{title}</option>)}
    </select></label>
    <label className="field">Описание тренировки<textarea maxLength={1200} placeholder="Цель, оборудование, техника" value={draft.description} onChange={e=>update({description:e.target.value})}/></label>
    <h3>Упражнения</h3>
    <datalist id="exercise-library">{[...new Set(library)].map(t=><option key={t} value={t}/>)}</datalist>
    {draft.exercises.map((x,i)=>{
      const change=(patch:Partial<typeof x>)=>update({exercises:draft.exercises.map((y,j)=>j===i?{...y,...patch}:y)});
      return <div className="builder-ex" key={x.exerciseVersionId}>
        <div className="section-title"><b>№ {i+1}</b>{draft.exercises.length>1&&<button type="button" className="text-button" onClick={()=>update({exercises:draft.exercises.filter((_,j)=>i!==j)})}>Убрать</button>}</div>
        <input aria-label={'Упражнение '+(i+1)} list="exercise-library" placeholder="Выбери или впиши своё" required pattern=".*\S.*" maxLength={90} value={x.title} onChange={e=>change({title:e.target.value})}/>
        <div className="prescription">{([['sets','Подходы',50],['reps','Повторы',1000],['restS','Отдых, с',3600]] as const).map(([field,label,max])=>
          <label key={field}>{label}<input required type="number" inputMode="numeric" min={field==='restS'?0:1} max={max} value={Number.isNaN(x[field])?'':x[field]} onChange={e=>change({[field]:e.target.valueAsNumber})}/></label>)}</div>
        <input aria-label={'Заметка к упражнению '+(i+1)} placeholder="Вес, техника, инвентарь" maxLength={400} value={x.cues} onChange={e=>change({cues:e.target.value})}/>
      </div>
    })}
    <button type="button" className="button secondary" onClick={()=>update({exercises:[...draft.exercises,exercise()]})}>Добавить упражнение</button>
    <h3>Расписание</h3>
    <div className="date-chips">{draft.dates.map(d=><button key={d} type="button" aria-label={'Убрать дату '+d} onClick={()=>update({dates:draft.dates.filter(item=>item!==d)})}>{fmt(d)} ×</button>)}</div>
    {!draft.dates.length&&<p className="muted small">Без дат сохранится как шаблон</p>}
    <div className="split-fields"><label className="field">Дата<input type="date" min="2000-01-01" max="2099-01-01" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="field">Повтор<select value={weeks} onChange={e=>setWeeks(Number(e.target.value))}>{[1,2,4,8].map(n=><option value={n} key={n}>{n===1?'Один раз':n+' нед.'}</option>)}</select></label></div>
    <button type="button" className="button secondary" disabled={!date||date<'2000-01-01'||date>'2099-01-01'} onClick={()=>update({dates:[...new Set([...draft.dates,...Array.from({length:weeks},(_,i)=>shift(date,i*7))])].sort()})}>Добавить в расписание</button>
    <p className="small muted">Сохраняются даты из списка выше. План и история доступны в этом браузере.</p>
    <button className="button">Сохранить тренировку</button>
    {editing && <button type="button" className="button quiet" onClick={()=>{
      if(!confirm)ask(true);else if(planner.remove(draft.id)){planner.select('');setDraft(null)}
    }}>{confirm?'Удалить план и расписание, оставить историю':'Удалить план'}</button>}
  </form>;
}
