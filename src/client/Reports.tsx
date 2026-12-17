import {useState} from 'react';
import {dayKey} from '../domain/jumpStats';
import {shift,types,type Planner,type Kind} from './planner';
import type {AppData} from '../shared/contracts';

export function Reports({planner,data,back,open}:{planner:Planner,data:AppData,back:()=>void,open:(id:string)=>void}) {
  const [filter,setFilter]=useState<Kind|''>('');
  const key=dayKey(data.profile.timezone);
  const date=planner.reportDate;
  const rows=[
    ...data.workouts.map(w=>{
      const snapshot=planner.workouts.find(x=>x.id===w.id)?.snapshot;
      const plan=snapshot??data.plans.find(p=>p.id===w.planId);
      const kind:Kind=snapshot?.kind??'mixed';
      return {id:w.id,kind,time:w.completedAt,title:w.planTitle,body:<>
        <p className="small">Подходов — {w.sets.length} · Нагрузка {w.rpe}/10</p>
        {[...new Set(w.sets.map(s=>s.exerciseVersionId))].map((id,i)=><div className="report-ex" key={id}>
          <b>{plan?.exercises.find(x=>x.exerciseVersionId===id)?.title??'Упражнение '+(i+1)}</b>
          {w.sets.filter(s=>s.exerciseVersionId===id).map(s=><p key={s.setIndex}>Подход {s.setIndex+1}<span>{s.reps} повт. · {s.loadKg?s.loadKg+' кг':'без веса'}</span></p>)}
        </div>)}
        {w.note&&<p className="report-note">{w.note}</p>}
      </>};
    }),
    ...data.attempts.map(a=>({id:a.id,kind:'test' as const,time:a.occurredAt,title:(a.jumpType==='approach'?'С разбега':'С места')+' · '+a.heightCm.toLocaleString('ru-RU',{maximumFractionDigits:1})+' см',
      body:<><p>{a.method==='reach'?'Касание '+a.jumpTouchCm+' см · стоя '+a.standingReachCm+' см':'Время полёта '+a.flightTimeS?.toFixed(3)+' с'}</p>{a.note&&<p className="report-note">{a.note}</p>}</>})),
  ].filter(r=>(!date||key(r.time)===date)&&(!filter||r.kind===filter)).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
  const planned=planner.plans.filter(p=>date&&p.dates.includes(date)&&(!filter||filter===p.kind)&&!data.workouts.some(w=>w.planId===p.id&&key(w.completedAt)===date));
  return <section className="reports">
    <button className="text-button" onClick={back}>К календарю</button>
    <h1>Отчёты</h1>
    <div className="split-fields">
      <label className="field">День<input type="date" value={date} onChange={e=>planner.report(e.target.value)}/></label>
      <label className="field">Тип записи<select value={filter} onChange={e=>setFilter(e.target.value as Kind|'')}><option value="">Все типы</option>{Object.entries(types).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
    </div>
    <div className="cal-nav">{date&&<button onClick={()=>planner.report(shift(date,-1))}>Назад</button>}<button className="text-button" onClick={()=>{planner.report('');setFilter('')}}>Вся история</button>{date&&<button onClick={()=>planner.report(shift(date,1))}>Вперёд</button>}</div>
    {planned.map(p=><article key={p.id} className="panel"><small><i data-plan="true" data-kind={p.kind}/>По плану · {types[p.kind]}</small><h2>{p.title}</h2><button className="text-button" onClick={()=>open(p.id)}>Открыть план</button></article>)}
    {!planned.length&&!rows.length&&<p className="empty">Нет записей. Выбери другой день или открой всю историю.</p>}
    {rows.map(r=><article key={r.id} className="panel"><small><i data-kind={r.kind}/>{types[r.kind]} · {new Date(r.time).toLocaleString('ru-RU',{timeZone:data.profile.timezone,dateStyle:'medium',timeStyle:'short'})}</small><h2>{r.title}</h2>{r.body}</article>)}
  </section>;
}
