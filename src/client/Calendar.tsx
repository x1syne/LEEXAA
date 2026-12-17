import {useState} from 'react';
import {dayKey} from '../domain/jumpStats';
import {shift,types,type Planner,type Kind} from './planner';
import type {AppData} from '../shared/contracts';
import {ChevronLeft, ChevronRight} from 'lucide-react';

export function Calendar({data,planner,open}:{data:AppData,planner:Planner,open:(id:string)=>void}) {
  const {today}=planner;
  const picked=planner.reportDate;
  const [cursor,go]=useState(picked||today);
  const [month,expand]=useState(false);
  const key=dayKey(data.profile.timezone);
  const start=month?cursor.slice(0,7)+'-01':cursor;
  const first=shift(start,-((new Date(start).getUTCDay()+6)%7));
  const move=(n:number)=>{
    const date=new Date(start);date.setUTCMonth(date.getUTCMonth()+n);
    go(month?date.toISOString().slice(0,10):shift(cursor,n*7));
  };
  type EventMark={kind:Kind;scheduled:boolean};
  const events=new Map<string,EventMark[]>();
  function add(date:string,kind:Kind,scheduled=false){
    if(!events.has(date))events.set(date,[]);
    events.get(date)!.push({kind,scheduled});
  }
  const done=new Set<string>();
  const kinds=new Map(planner.workouts.map(w=>[w.id,w.snapshot.kind]));
  for(const w of data.workouts){
    const date=key(w.completedAt);
    done.add(date+w.planId);
    add(date,kinds.get(w.id)??'mixed');
  }
  for(const p of planner.plans)for(const d of p.dates)if(!done.has(d+p.id))add(d,p.kind,true);
  for(const a of data.attempts)add(key(a.occurredAt),'test');
  const label=new Date(cursor).toLocaleDateString('ru-RU',{month:'long',year:'numeric',timeZone:'UTC'});
  const dates=Array.from({length:month?42:7},(_,i)=>shift(first,i));
  return <section className="calendar">
    <div className="cal-nav">
      <button aria-label="Назад по календарю" onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
      <button onClick={()=>expand(!month)} aria-expanded={month}>{label} · {month?'Неделя':'Месяц'}</button>
      <button aria-label="Вперёд по календарю" onClick={()=>move(1)}><ChevronRight size={18}/></button>
    </div>
    <div className="week-strip">{['пн','вт','ср','чт','пт','сб','вс'].map(d=><span className="dow" key={d}>{d}</span>)}
      {dates.map(d=>{
        const items=events.get(d)??[];
        const marks=[...new Map(items.map(item=>[item.kind+!!item.scheduled,item])).values()];
        return <button key={d} data-out={month&&d.slice(0,7)!==start.slice(0,7)} className="week-day" aria-label={d+' · записей '+items.length} aria-current={d===today?'date':undefined} aria-pressed={d===picked} onClick={()=>open(d)}>
          <strong>{Number(d.slice(-2))}</strong><span className="marks">{marks.map((m,i)=><i key={i} data-kind={m.kind} data-plan={!!m.scheduled}/>)}</span>
        </button>
      })}
    </div>
    <button className="text-button reports-link" onClick={()=>open('')}>Все отчёты</button>
    {month&&<div className="legend">{Object.entries(types).map(([k,t])=><span key={k}><i data-kind={k}/>{t}</span>)}<span><i data-plan="true"/>План</span></div>}
    {!dates.includes(today)&&<button className="text-button" onClick={()=>{go(today);open(today)}}>Вернуться к сегодня</button>}
  </section>;
}
