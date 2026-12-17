import {useState} from 'react';
import {compareDays, series} from '../domain/jumpStats';
import type {AppData, JumpAttempt, JumpMethod, JumpType} from '../shared/contracts';


const cm = (n:number) => n.toLocaleString('ru-RU',{maximumFractionDigits:1}) + ' см';
const signed = (n:number) => (n >= .05 ? '+' : '') + cm(Math.abs(n)<.05?0:n);

export function Attempts({attempts,timezone,method,type,saved}:{attempts:JumpAttempt[],timezone:string,method:JumpMethod,type:JumpType,saved:boolean}) {
  const {values,best,mean,record}=series(attempts,timezone,method,type);
  if(best===null || mean===null) return null;
  return <section className="jump-series" aria-live="polite">
    <strong>{saved && record ? 'Новый максимум в дневнике' : 'Сегодня'} · попыток {values.length}</strong>
    <div className="attempt-values">{values.map((v,i)=><span className={v===best?'peak':''} key={i}>{cm(v)}</span>)}</div>
    <p>Лучший {cm(best)} · Среднее {cm(mean)}</p>
  </section>;
}

export function Approach({data,method}:{data:AppData,method:JumpMethod}) {
  const pairs=compareDays(data.attempts,data.profile.timezone,method);
  const [choice,choose]=useState('');
  const row=pairs.find(r=>r.date===choice)??pairs[0];
  const format=(date:string)=>new Date(date).toLocaleDateString('ru-RU',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
  return <section className="approach">
    <div className="section-title"><h2>Что даёт разбег</h2>{row && <strong>{signed(row.delta)}</strong>}</div>
    {!row ? <p className="muted">Запиши прыжок с места и с разбега за один день одним методом. Здесь появится разница.</p> : <>
      {pairs.length>1 ? <label className="field">День сравнения<select value={row.date} onChange={e=>choose(e.target.value)}>{pairs.map(r=><option key={r.date} value={r.date}>{format(r.date)}</option>)}</select></label> : <p>{format(row.date)}</p>}
      {([['С места',row.standing],['С разбега',row.approach]] as const).map(([name,value])=><div className="pair" key={name}>
        {name}<span><i style={{width:value/Math.max(1,row.approach,row.standing)*100+'%'}} /></span><b>{cm(value)}</b>
      </div>)}
      <p className="muted small">Лучшие за день · {method==='reach'?'по касанию':'по времени полёта'}</p>
    </>}
  </section>;
}

