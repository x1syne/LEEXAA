import type { JumpAttempt, JumpMethod, JumpType } from '../shared/contracts';

export function dayKey(timezone: string) {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  return (time: string | Date) => format.format(new Date(time));
}

export function series(attempts: JumpAttempt[], timezone: string, method: JumpMethod, type: JumpType, now = new Date()) {
  const day = dayKey(timezone);
  const today = day(now);
  const history = attempts.filter(a => a.method === method && a.jumpType === type)
    .sort((a,b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  const values = history.filter(a => day(a.occurredAt) === today).map(a => a.heightCm);
  const best = values.length ? Math.max(...values) : null;
  const mean = values.length ? values.reduce((a,b) => a+b, 0) / values.length : null;
  const previous = history.slice(0,-1).map(a => a.heightCm);
  const record = values.length > 0 && previous.length > 0 &&
    Math.round(values.at(-1)! * 10) > Math.round(Math.max(...previous)*10);
  return { values, best, mean, record };
}

export function compareDays(attempts: JumpAttempt[], timezone: string, method: JumpMethod) {
  const day = dayKey(timezone);
  const rows = new Map<string, Partial<Record<JumpType, number>>>();
  for (const a of attempts) {
    if (a.method !== method) continue;
    const date = day(a.occurredAt);
    const row = rows.get(date) ?? {};
    row[a.jumpType] = Math.max(row[a.jumpType] ?? 0, a.heightCm);
    rows.set(date,row);
  }
  return [...rows].sort(([a],[b]) => b.localeCompare(a)).flatMap(([date,{standing,approach}]) =>
    standing === undefined || approach === undefined ? [] : [{date,standing,approach,delta:approach-standing}]);
}
