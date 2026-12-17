import { z } from 'zod';
import { calcJump } from '../domain/metrics';
import type { AppData, Exercise, ExerciseDraft } from '../shared/contracts';

const storageKey = 'lyokha-jump-demo-v1';
const category = z.enum(['strength', 'jump', 'mobility']);
const version = z.object({ id: z.string(), exerciseId: z.string(), version: z.number().int().positive(), title: z.string(), category, cues: z.string(), mediaId: z.string().nullable(), publishedAt: z.string().nullable() });
const set = z.object({ exerciseVersionId: z.string(), setIndex: z.number().int().nonnegative(), reps: z.number().int().nonnegative(), loadKg: z.number().nonnegative() });
const schema = z.object({
  profile: z.object({ id: z.string(), displayName: z.string(), role: z.enum(['admin', 'athlete']), standingReachCm: z.number().positive().nullable(), baselineTouchCm: z.number().nullable(), targetTouchCm: z.number().nullable(), timezone: z.string() }),
  attempts: z.array(z.object({ id: z.string(), method: z.enum(['reach', 'flight']), jumpType: z.enum(['standing', 'approach']), standingReachCm: z.number().optional(), jumpTouchCm: z.number().optional(), flightTimeS: z.number().optional(), note: z.string(), occurredAt: z.string(), heightCm: z.number().nonnegative(), calculationVersion: z.string(), protocol: z.string() })),
  workouts: z.array(z.object({ id: z.string(), planId: z.string(), planVersion: z.number(), sets: z.array(set), note: z.string(), rpe: z.number(), completedAt: z.string(), planTitle: z.string(), volumeKgReps: z.number() })),
  plans: z.array(z.object({ id: z.string(), title: z.string(), description: z.string(), version: z.number(), exercises: z.array(z.object({ exerciseVersionId: z.string(), title: z.string(), sets: z.number().int().positive(), reps: z.number().int().positive(), restS: z.number().nonnegative(), cues: z.string(), mediaId: z.string().nullable() })) })),
  exercises: z.array(z.object({ id: z.string(), archived: z.boolean(), current: version })),
  media: z.array(z.object({ id: z.string(), filename: z.string(), mimeType: z.string(), bytes: z.number(), createdAt: z.string() })),
  aiAvailable: z.boolean(),
});

export function makeDemoData(): AppData {
  const exercises: Exercise[] = [
    { title: 'Приседание', category: 'strength', cues: 'Описание и видео добавляет тренер' },
    { title: 'Прыжки на месте', category: 'jump', cues: 'Описание и видео добавляет тренер' },
    { title: 'Подвижность голеностопа', category: 'mobility', cues: 'Описание и видео добавляет тренер' },
  ].map((item, index) => ({ id: `demo-exercise-${index}`, archived: false, current: { ...item, category: item.category as ExerciseDraft['category'], id: `demo-version-${index}`, exerciseId: `demo-exercise-${index}`, version: 1, mediaId: null, publishedAt: '2026-12-01T10:00:00Z' } }));
  return {
    profile: { id: 'demo-athlete', displayName: 'Алексей', role: 'admin', standingReachCm: 240, baselineTouchCm: 308, targetTouchCm: 320, timezone: 'Europe/Moscow' },
    attempts: [
      { id: 'demo-jump-1', occurredAt: '2026-11-08T10:00:00Z', jumpTouchCm: 308 },
      { id: 'demo-jump-2', occurredAt: '2026-11-22T10:00:00Z', jumpTouchCm: 310 },
      { id: 'demo-jump-3', occurredAt: '2026-12-03T10:00:00Z', jumpTouchCm: 312 },
    ].map(item => { const input = { method: 'reach' as const, jumpType: 'approach' as const, standingReachCm: 240, jumpTouchCm: item.jumpTouchCm, note: 'Пример данных' }; return { ...input, ...item, ...calcJump(input) }; }),
    workouts: [],
    plans: [{ id: 'demo-plan', title: 'Сила и прыжок', description: 'Пример для знакомства с дневником. Это демонстрационные данные, а не индивидуальное назначение', version: 1, exercises: exercises.map((exercise, index) => ({ exerciseVersionId: exercise.current.id, title: exercise.current.title, sets: index === 2 ? 2 : 3, reps: index === 1 ? 5 : 8, restS: index === 1 ? 90 : 60, cues: exercise.current.cues, mediaId: null })) }],
    exercises, media: [], aiAvailable: false,
  };
}

export function readDemoData(key=storageKey): AppData {
  try { const saved = localStorage.getItem(key); if (saved) return schema.parse(JSON.parse(saved)); } catch { /* An invalid local demo snapshot is replaced with the example. */ }
  return makeDemoData();
}

export function writeDemoData(data: AppData,key=storageKey) { localStorage.setItem(key, JSON.stringify(schema.parse(data))); }

export function saveDemoExercise(data: AppData, id: string | null, draft: ExerciseDraft): AppData {
  const previous = data.exercises.find(item => item.id === id);
  const exerciseId = id ?? crypto.randomUUID();
  const exercise: Exercise = { id: exerciseId, archived: previous?.archived ?? false, current: { ...draft, exerciseId, id: crypto.randomUUID(), version: (previous?.current.version ?? 0) + 1, publishedAt: null } };
  return { ...data, exercises: previous ? data.exercises.map(item => item.id === id ? exercise : item) : [...data.exercises, exercise] };
}
