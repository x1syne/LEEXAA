import type { Bootstrap, Exercise, ExerciseDraft, JumpAttempt, JumpInput, MediaAsset, Profile, Workout, WorkoutInput } from '../shared/contracts';

declare global {
  interface Window { Telegram?: { WebApp?: { initData: string; ready: () => void; expand: () => void } } }
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || (response.status === 401 ? 'Откройте приложение через Telegram' : 'Сервер пока недоступен. Попробуйте позже'));
  return payload as T;
}

export const api = {
  bootstrap: () => request<Bootstrap>('/bootstrap'),
  login: (initData: string) => request<{device?:boolean;id:string;displayName:string}>('/session', 'POST', { initData }),
  logout: () => request('/logout', 'POST'),
  profile: (profile: Pick<Profile, 'displayName' | 'standingReachCm' | 'baselineTouchCm' | 'targetTouchCm' | 'timezone'>) => request<Profile>('/profile', 'PATCH', profile),
  attempt: (input: JumpInput) => request<JumpAttempt>('/attempts', 'POST', input),
  workout: (input: WorkoutInput) => request<Workout>('/workouts', 'POST', input),
  exercises: () => request<Exercise[]>('/admin/exercises'),
  media: () => request<MediaAsset[]>('/admin/media'),
  saveExercise: (id: string | null, draft: ExerciseDraft) => request<Exercise>(id ? `/admin/exercises/${id}` : '/admin/exercises', id ? 'PUT' : 'POST', draft),
  publish: (id: string) => request<Exercise>(`/admin/exercises/${id}/publish`, 'POST'),
  archive: (id: string) => request<Exercise>(`/admin/exercises/${id}/archive`, 'POST'),
  upload: (file: File) => { const body = new FormData(); body.append('file', file); return request<MediaAsset>('/admin/media', 'POST', body); },
  mediaUrl: (id: string) => request<{ url: string }>(`/media/${id}`),
};
