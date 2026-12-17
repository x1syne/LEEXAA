import {JumpSequence} from './Athlete';
import {Builder} from './Builder';
import {types,type Planner} from './planner';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Play, Timer, X } from 'lucide-react';
import type { TrainingPlan, Workout, WorkoutInput } from '../shared/contracts';
import './training-admin.css';

type SetEntry = { exerciseVersionId: string; setIndex: number; reps: string; loadKg: string; done: boolean };
type Session = { id: string; plan: TrainingPlan; sets: SetEntry[] };

interface TrainingProps {
  publish:(id:string)=>void; reports:()=>void; planner:Planner; library:string[];
  plans: TrainingPlan[];
  workouts: Workout[];
  onSave: (input: WorkoutInput) => Promise<void>;
  onMedia: (mediaId: string) => Promise<string | null>;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Не удалось сохранить тренировку. Попробуйте ещё раз';
}

export function Training({ publish,reports, planner, library, plans, workouts, onSave, onMedia }: TrainingProps) {
  const selectedId=planner.selection, setSelectedId=planner.select;
  const [session, setSession] = useState<Session | null>(null);
  const [rpe, setRpe] = useState('');
  const [note, setNote] = useState('');
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [pendingSave, setPendingSave] = useState<WorkoutInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [video, setVideo] = useState<{ title: string; url: string } | null>(null);
  const [videoLoading, setVideoLoading] = useState<string | null>(null);
  const [videoError, setVideoError] = useState('');
  const savingRef = useRef(false);
  const mediaRequest = useRef(0);
  const videoRef = useRef<HTMLElement>(null);
  const selected = plans.find(plan => plan.id === selectedId) ?? plans[0];

  useEffect(() => {
    if (video) videoRef.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    const player = videoRef.current?.querySelector('video');
    return () => player?.pause();
  }, [video]);

  useEffect(() => {
    if (deadline === null) return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) setDeadline(null);
    };
    update();
    const interval = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [deadline]);

  async function showVideo(mediaId: string, title: string) {
    const request = ++mediaRequest.current;
    setVideoLoading(mediaId);
    setVideoError('');
    setVideo(null);
    try {
      const url = await onMedia(mediaId);
      if (request !== mediaRequest.current) return;
      if (url) setVideo({ title, url });
      else setVideoError('Видео пока недоступно');
    } catch (reason) {
      if (request === mediaRequest.current) setVideoError(errorText(reason));
    } finally {
      if (request === mediaRequest.current) setVideoLoading(null);
    }
  }

  function start(plan: TrainingPlan) {
    const snapshot = structuredClone(plan);
    setSession({
      id: crypto.randomUUID(), plan: snapshot,
      sets: snapshot.exercises.flatMap(exercise => Array.from({ length: exercise.sets }, (_, setIndex) => ({
        exerciseVersionId: exercise.exerciseVersionId, setIndex,
        reps: String(exercise.reps), loadKg: '0', done: false,
      }))),
    });
    setRpe('');
    setNote('');
    setPendingSave(null);
    setError('');
    setSuccess('');
    setRemaining(0);
    setDeadline(null);
  }

  function updateSet(index: number, patch: Partial<SetEntry>, restS?: number) {
    if (pendingSave || !session) return;
    setSession({ ...session, sets: session.sets.map((set, i) => i === index ? { ...set, ...patch } : set) });
    if (patch.done && restS && restS > 0) {
      setRemaining(restS);
      setDeadline(Date.now() + restS * 1000);
    }
    setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || savingRef.current) return;
    let input = pendingSave;
    if (!input) {
      const completed = session.sets.filter(set => set.done);
      if (!completed.length) { setError('Отметьте хотя бы один выполненный подход'); return; }
      const valid = completed.every(set => set.reps.trim() !== '' && set.loadKg.trim() !== ''
        && Number.isInteger(Number(set.reps)) && Number(set.reps) >= 1 && Number(set.reps) <= 1_000
        && Number.isFinite(Number(set.loadKg)) && Number(set.loadKg) >= 0 && Number(set.loadKg) <= 1_000);
      if (!valid) { setError('В выполненных подходах укажите целые повторы от 1 до 1 000 и внешний вес от 0 до 1 000 кг'); return; }
      if (!rpe || !Number.isInteger(Number(rpe)) || Number(rpe) < 1 || Number(rpe) > 10) { setError('Оцените нагрузку от 1 до 10'); return; }
      input = {
        id: session.id, planId: session.plan.id, planVersion: session.plan.version,
        sets: completed.map(({ exerciseVersionId, setIndex, reps, loadKg }) => ({
          exerciseVersionId, setIndex, reps: Number(reps), loadKg: Number(loadKg),
        })), note: note.trim(), rpe: Number(rpe),
      };
      setPendingSave(input);
    }
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(input);
      setSession(null);
      setPendingSave(null);
      setDeadline(null);
      setRemaining(0);
      setSuccess('Тренировка сохранена в дневнике');
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const done = session?.sets.filter(s=>s.done).length ?? 0;
  const personal=planner.plans.find(p=>p.id===(session?.plan.id??selected?.id));
  const [unavailable,missing]=useState('');
  const technique=personal?.clubVideo && /^\/(club-api|api\/club)\/posts\/[a-f0-9-]+\/video$/.test(personal.clubVideo)
    ? <details className="plan-clip" onToggle={e=>{if(!e.currentTarget.open)e.currentTarget.querySelector('video')?.pause()}}>
      <summary>Видео техники от автора</summary>{unavailable===personal.clubVideo?<p className="muted small">Видео недоступно. Упражнения сохранены в плане.</p>:<video preload="none" controls playsInline src={personal.clubVideo} onError={()=>missing(personal.clubVideo!)}/>}
    </details>:null;
  const videoView = <>
    {videoLoading && <p className="muted small" role="status">Открываем видео…</p>}
    {videoError && <p className="error" role="alert">{videoError}</p>}
    {video && <section ref={videoRef} className="training-video panel" aria-label={`Видео: ${video.title}`}>
      <div className="section-title"><h2>{video.title}</h2><button className="button secondary" type="button" onClick={() => setVideo(null)} aria-label="Закрыть видео"><X size={18} /></button></div>
      <video src={video.url} controls playsInline preload="metadata" onError={() => setVideoError('Не удалось воспроизвести видео. Откройте его ещё раз')} />
    </section>}
  </>;

  return <div className="stack">
    <header className="page-header">
      <div><h1>{session ? 'Тренировка' : 'Мой план'}</h1>{session && <p className="muted">{session.plan.title}</p>}</div>
      {!session && <button className="text-button" onClick={reports}>Отчёты</button>}
      {session && <button className="button secondary" type="button" disabled={!!pendingSave} onClick={() => { setSession(null); setDeadline(null); setRemaining(0); setError(''); }}><ArrowLeft size={18} />К плану</button>}
    </header>

    {success && <p className="success" role="status">{success}</p>}

    {!session && <>
      {planner.error && <p role="alert" className="error">{planner.error}</p>}
      <Builder planner={planner} selected={selected} library={[...library,...plans.flatMap(p=>p.exercises.map(x=>x.title))]} />
      {plans.length > 1 && <div className="training-plan-tabs" aria-label="Программы">{plans.map(plan => <button key={plan.id} className="training-plan-tab" type="button" aria-pressed={selected?.id === plan.id} onClick={() => setSelectedId(plan.id)}>{plan.title}</button>)}</div>}
      {!selected ? <div className="empty">План тренировок пока не назначен</div> : <section className="panel">
        <div className="plan-title" data-kind={planner.plans.find(p=>p.id===selected.id)?.kind}><JumpSequence/><h2>{selected.title}</h2>{planner.plans.filter(p=>p.id===selected.id).map(p=><p key={p.id}><i data-kind={p.kind}/>{types[p.kind]} · {p.dates.filter(d=>d>=planner.today).slice(0,3).map(d=>new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'})).join(', ')||'Без ближайших дат'}</p>)}<p>{selected.exercises.length} упр. · {selected.exercises.reduce((total,x)=>total+x.sets,0)} подх.</p></div>
        {selected.id !== 'demo-plan' && selected.description && <p className="muted training-description">{selected.description}</p>}
        {technique}
        <div className="training-exercise-list">{selected.exercises.map((exercise, index) => <article className="training-exercise" key={`${exercise.exerciseVersionId}-${index}`}>
          <div className="training-exercise-number">{String(index + 1).padStart(2, '0')}</div>
          <div className="training-exercise-content"><h3>{exercise.title}</h3><p className="muted small">{exercise.sets} подх. × {exercise.reps} повт. · отдых {exercise.restS} с</p>{exercise.cues && exercise.cues !== "Описание и видео добавляет тренер" && <p className="muted small training-cues">{exercise.cues}</p>}</div>
          {exercise.mediaId ? <button className="button secondary training-video-action" type="button" disabled={videoLoading === exercise.mediaId} onClick={() => void showVideo(exercise.mediaId!, exercise.title)} aria-label={`Видео: ${exercise.title}`}><Play size={16} /><span>Видео</span></button> : null}
        </article>)}</div>
        <button className="button training-start" type="button" disabled={!selected.exercises.length} onClick={() => start(selected)}>Начать тренировку</button>
        {personal&&!personal.sourceId&&<button className="text-button publish-plan" type="button" onClick={()=>publish(selected.id)}>Поделиться в клубе</button>}
      </section>}
    </>}

    {session && <form className="stack" onSubmit={event => void save(event)} noValidate>
      {technique}
      <div className="set-meter"><div className="section-title"><b>Подходы</b><strong>{done} из {session.sets.length}</strong></div>
        <div className="goal-track"><span style={{width:100*done/session.sets.length+'%'}}/></div>
        <p className="small muted">Без дополнительного веса укажи 0 кг</p>
      </div>
      {session.plan.exercises.map((exercise, exerciseIndex) => <section className="panel" key={`${exercise.exerciseVersionId}-${exerciseIndex}`}>
        <div className="section-title"><h2>{exercise.title}</h2>{exercise.mediaId && <button className="button quiet" type="button" onClick={() => void showVideo(exercise.mediaId!, exercise.title)}><Play size={16} />Видео</button>}</div>
        {exercise.cues && exercise.cues !== "Описание и видео добавляет тренер" && <p className="muted small training-cues">{exercise.cues}</p>}
        <div className="training-set-labels" aria-hidden="true"><span>Подход</span><span>Повторы</span><span>Вес, кг</span><span>Готово</span></div>
        {session.sets.map((set, index) => set.exerciseVersionId !== exercise.exerciseVersionId ? null : <div className="training-set-row" key={`${set.exerciseVersionId}-${set.setIndex}`}>
          <span className="training-set-index">{set.setIndex + 1}</span>
          <label className="field"><span className="training-sr-only">{exercise.title}, подход {set.setIndex + 1}, повторы</span><input type="number" inputMode="numeric" min="1" max="1000" step="1" value={set.reps} disabled={!!pendingSave} onChange={event => updateSet(index, { reps: event.target.value })} /></label>
          <label className="field"><span className="training-sr-only">{exercise.title}, подход {set.setIndex + 1}, внешний вес в кг</span><input type="number" inputMode="decimal" min="0" max="1000" step="any" value={set.loadKg} disabled={!!pendingSave} onChange={event => updateSet(index, { loadKg: event.target.value })} /></label>
          <button type="button" className="training-set-done" aria-pressed={set.done} aria-label={`${set.done ? 'Снять отметку' : 'Отметить выполненным'}: ${exercise.title}, подход ${set.setIndex + 1}`} disabled={!!pendingSave} onClick={() => updateSet(index, { done: !set.done }, exercise.restS)}><Check size={18} strokeWidth={1.8} /></button>
        </div>)}
      </section>)}
      {(deadline !== null || remaining > 0) && <div className="training-rest" role="timer" aria-label="Оставшееся время отдыха"><div className="row"><Timer size={20} /><span>Отдых</span><strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong></div>
        <button className="button quiet" type="button" onClick={()=>setDeadline(t=>t===null?t:t+15000)}>+15 с</button>
        <button className="button quiet" type="button" onClick={() => { setDeadline(null); setRemaining(0); }}>Готово</button></div>}
      <section className="panel stack">
        <h2>Как прошла тренировка</h2>
        <label className="field"><span>Нагрузка по ощущениям, RPE</span><select value={rpe} onChange={event => setRpe(event.target.value)} disabled={!!pendingSave}><option value="">Выберите от 1 до 10</option>{Array.from({ length: 10 }, (_, index) => <option value={index + 1} key={index}>{index + 1}{index === 0 ? ' — очень легко' : index === 9 ? ' — максимальное усилие' : ''}</option>)}</select></label>
        <label className="field"><span>Заметка</span><textarea value={note} maxLength={2000} onChange={event => setNote(event.target.value)} disabled={!!pendingSave} placeholder="Что получилось, что было сложно" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        {pendingSave && !saving && error && <p className="muted small">Повтор отправит ту же запись, чтобы не создать дубликат</p>}
        <button className="button" type="submit" disabled={saving}>{saving ? 'Сохраняем…' : pendingSave ? 'Повторить сохранение' : 'Завершить тренировку'}</button>
      </section>
    </form>}

    {videoView}

    {!session && <section>
      <div className="section-title"><h2>Последние тренировки</h2><span className="muted small">{workouts.length} всего</span></div>
      {!workouts.length ? <p className="empty">Здесь появятся завершённые тренировки</p> : <div className="training-history">{[...workouts].sort((a, b) => b.completedAt.localeCompare(a.completedAt)).slice(0, 3).map(workout => <article key={workout.id} className="training-history-row"><div><h3>{workout.planTitle}</h3><p className="muted small">{new Date(workout.completedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })} · {workout.sets.length} подх. · RPE {workout.rpe}</p></div><span className="small">{workout.volumeKgReps.toLocaleString('ru-RU')} кг·повт.</span></article>)}</div>}
    </section>}
  </div>;
}
