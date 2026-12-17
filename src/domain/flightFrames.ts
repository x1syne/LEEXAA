export type Points = {start?:number; up?:number; down?:number};
export function timing(frames:number[], {start,up,down}:Points) {
  if(start!==undefined && up!==undefined && start>=up) return {error:'Начало разбега должно быть раньше отрыва.'};
  if(up===undefined||down===undefined)return {error:'Отметь отрыв и приземление.'};
  if(down<=up)return {error:'Приземление должно быть после отрыва.'};
  const duration=frames[down]-frames[up];
  if(!Number.isFinite(duration)||duration<.001||duration>2)return {error:'Проверь метки и скорость исходной записи. Допустимое время полёта до 2 с.'};
  return {duration:Number(duration.toFixed(6))};
}
export function frameAt(times:number[],t:number){
  let low=0,high=times.length;
  while(low<high){
    const mid=(low+high)>>>1;
    if(times[mid]<=t+.000001)low=mid+1;else high=mid;
  }
  return Math.max(0,low-1);
}
