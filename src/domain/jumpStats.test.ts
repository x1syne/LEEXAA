import { expect, it } from 'vitest';
import { compareDays, series } from './jumpStats';
import type { JumpAttempt, JumpType, JumpMethod } from '../shared/contracts';
const tz = 'Europe/Moscow';
const entry = (heightCm:number, jumpType:JumpType, occurredAt:string, method:JumpMethod='reach') =>
  ({heightCm,jumpType,occurredAt,method} as JumpAttempt);
const list = [
  entry(64,'approach','2026-12-17T02:00Z'),
  entry(80,'approach','2026-12-17T01:00Z','flight'),
  entry(60,'standing','2026-12-16T22:00Z'),
  entry(62,'approach','2026-12-16T23:00Z'),
  entry(70,'standing','2026-12-16T20:00Z')
];
it('pairs best heights by local day and method',()=>{
  expect(compareDays(list,tz,'reach')).toEqual([{date:'2026-12-17',standing:60,approach:64,delta:4}]);
  expect(compareDays(list,tz,'flight')).toEqual([]);
});
it('summarises only today in time order',()=>{
  expect(series(list,tz,'reach','approach',new Date('2026-12-17T04:00Z'))).toEqual({values:[62,64],best:64,mean:63,record:true});
});
it('does not celebrate first marks, ties or empty days',()=>{
  const now=new Date('2026-12-17T04:00Z');
  expect(series(list,tz,'flight','approach',now).record).toBe(false);
  expect(series([...list,entry(64,'approach','2026-12-17T03:00Z')],tz,'reach','approach',now).record).toBe(false);
  expect(series([],tz,'reach','standing',now).mean).toBeNull();
});
