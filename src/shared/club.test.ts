import {it,expect} from 'vitest';
import {ranking,type Member, type Score} from './club';
const mark=(day:number,cm:number):Score=>({day:'2026-12-'+day,method:'reach',type:'approach',cm});
const member=(name:string,...scores:Score[]):Member=>({name,id:name,bio:'',sport:'',scores});
const sample=[
  member('Лиза',mark(15,86),mark(12,80),mark(16,78),mark(16,77),{...mark(16,100),method:'flight'}),
  member('Лев',mark(11,71),mark(14,73.2)),
  member('Иван',mark(12,78)),
];
it('sorts by latest daily best even below an older record',()=>{
  const board=ranking(sample,'2026-12-17',30,'reach','approach','current');
  expect(board.map(r=>[r.place,r.value,r.delta])).toEqual([[1,78,null],[1,78,-2],[3,73.2,2.2]]);
});
it('sorts by gain without replacing current height, keeps losses and skips single dates',()=>{
  const board=ranking(sample,'2026-12-17',30,'reach','approach','gain');
  expect(board.map(r=>[r.last[1],r.value,r.days])).toEqual([[73.2,2.2,3],[78,-2,4]]);
  expect(ranking(sample,'2026-12-17',2,'reach','approach','gain')).toEqual([]);
});
