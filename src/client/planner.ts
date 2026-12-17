import {useState} from 'react';
import {dayKey} from '../domain/jumpStats';
import {volumeKgReps} from '../domain/metrics';
import type {TrainingPlan, Workout, WorkoutInput} from '../shared/contracts';

export const types = {
  strength:'Силовая', plyo:'Плиометрика', technique:'Техника прыжка',
  mobility:'Мобильность', game:'Игра', mixed:'Смешанная', test:'Замер'
};
export type Kind = keyof typeof types;
export type Personal = TrainingPlan & {kind:Kind; dates:string[]; sourceId?:string; clubVideo?:string};
type Journal = {plans:Personal[], workouts:(Workout & {snapshot:Personal})[]};
export function shift(date:string,n:number) {
  return new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
}
export function usePlanner(id:string, timezone:string) {
  const key='lj-planner-v1:'+id;
  const [stored,setStored]=useState<{key:string,value:Journal}>();
  const [reportDate,report]=useState('');
  const [selection,select]=useState('');
  const [error,setError]=useState('');
  const today=dayKey(timezone)(new Date());
  let value:Journal={plans:[],workouts:[]};
  let unreadable=false;
  try {
    value=stored?.key===key ? stored.value : JSON.parse(localStorage.getItem(key) || 'null') ?? value;
    if(!Array.isArray(value.plans)||!Array.isArray(value.workouts)) throw Error();
  } catch { unreadable=true; value={plans:[],workouts:[]}; }
  function commit(next:Journal) {
    try {
      if(unreadable) throw Error();
      localStorage.setItem(key,JSON.stringify(next));
      setStored({key,value:next}); setError(''); return true;
    } catch { setError('Не удалось записать план. Проверь доступ к хранилищу браузера и свободное место.'); return false; }
  }
  function put(plan:Personal) {
    const updated=value.plans.some(p=>p.id===plan.id)?value.plans.map(p=>p.id===plan.id?plan:p):[plan,...value.plans];
    return commit({...value,plans:updated});
  }
  function finish(input:WorkoutInput,plan:Personal) {
    if(value.workouts.some(w=>w.id===input.id)) return;
    const workout={...input,completedAt:new Date().toISOString(),planTitle:plan.title,volumeKgReps:volumeKgReps(input.sets),snapshot:plan};
    if(!commit({...value,workouts:[workout,...value.workouts]})) throw Error('Не удалось сохранить тренировку на устройстве');
  }
  return {...value,today,reportDate,report,selection,select,put,finish,error,remove:(id:string)=>commit({...value,plans:value.plans.filter(p=>p.id!==id)})};
}
export type Planner=ReturnType<typeof usePlanner>;
