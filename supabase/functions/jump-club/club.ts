import type { JumpAttempt, JumpMethod, JumpType } from './contracts.ts';

export const categories = ['strength','plyo','technique','mobility','game','mixed'] as const;
export type ClubPlan = {
  title:string; kind:typeof categories[number]; description:string;
  exercises:{title:string; sets:number; reps:number; restS:number; cues:string}[];
};
export type Score = { day:string; method:JumpMethod; type:JumpType; cm:number };
export type Member = { id:string; name:string; sport:string; bio:string; scores:Score[]; example?:boolean };
export type Review = { author:string; text:string; stars:number };
export type Publication = {
  id:string; author:string; created:string; text:string; kind:'quote'|'plan'|'video'|'note';
  plan?:ClubPlan; video?:boolean; reviews:Review[]; likes:string[];
};
export type ClubData = { me:string; members:Member[]; posts:Publication[] };

export function publicScores(attempts:JumpAttempt[],zone:string) {
  const format=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});
  const scores=new Map<string,Score>();
  for(const a of attempts) {
    if(a.id.startsWith('demo-jump-')) continue;
    const day=format.format(new Date(a.occurredAt));
    const key=day+a.method+a.jumpType;
    const cm=Math.round(a.heightCm*10)/10;
    if((scores.get(key)?.cm??-1)<cm)scores.set(key,{day,cm,method:a.method,type:a.jumpType});
  }
  return [...scores.values()].sort((a,b)=>a.day.localeCompare(b.day)).slice(-500);
}

export function ranking(members:Member[],today:string,period:number,method:JumpMethod,type:JumpType,mode:'gain'|'best') {
  const end=Date.parse(today);
  const rows=members.flatMap(member=>{
    const byDay=new Map<string,number>();
    for(const s of member.scores) {
      const t=Date.parse(s.day);
      if(s.method!==method||s.type!==type||t>end||(period&&t<=end-period*86400000))continue;
      byDay.set(s.day,Math.max(byDay.get(s.day)??0,s.cm));
    }
    const sorted=[...byDay].sort(([a],[b])=>a.localeCompare(b));
    if(!sorted.length||(mode==='gain'&&sorted.length<2))return [];
    const first=sorted[0],last=sorted.at(-1)!;
    const best=sorted.reduce((a,b)=>a[1]>=b[1]?a:b);
    const value=mode==='best'?best[1]:Math.round((last[1]-first[1])*10)/10;
    return [{member,first,last,best,value,days:(Date.parse(last[0])-Date.parse(first[0]))/86400000}];
  }).sort((a,b)=>b.value-a.value||a.member.name.localeCompare(b.member.name,'ru'));
  let place=0;
  return rows.map((r,i)=>{if(!i||r.value!==rows[i-1].value)place=i+1;return {...r,place}});
}
