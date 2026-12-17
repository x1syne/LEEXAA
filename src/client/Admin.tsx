import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Archive, Play, Plus, Upload, X } from 'lucide-react';
import type { Exercise, ExerciseDraft, MediaAsset } from '../shared/contracts';
import './training-admin.css';

interface AdminProps {
  exercises: Exercise[];
  media: MediaAsset[];
  onSave: (id: string | null, draft: ExerciseDraft) => Promise<void>;
  onPublish: (id: string) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
  onUpload?: (file: File) => Promise<void>;
  onMedia: (mediaId: string) => Promise<string | null>;
}

const emptyDraft = (): ExerciseDraft => ({ title: '', category: 'jump', cues: '', mediaId: null });
const categoryNames = { strength: 'Сила', jump: 'Прыжки', mobility: 'Мобильность' };
const maxVideoBytes = 100 * 1024 * 1024;

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : 'Не удалось выполнить действие. Попробуйте ещё раз';
}

export function Admin({ exercises, media, onSave, onPublish, onArchive, onUpload, onMedia }: AdminProps) {
  const [tab, setTab] = useState<'exercises' | 'media'>('exercises');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExerciseDraft>(emptyDraft);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [video, setVideo] = useState<{ title: string; url: string } | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const mediaRequest = useRef(0);
  const videoRef = useRef<HTMLElement>(null);
  const selected = exercises.find(exercise => exercise.id === selectedId);
  const current = selected?.current;
  const dirty = !!current && (draft.title !== current.title || draft.category !== current.category || draft.cues !== current.cues || draft.mediaId !== current.mediaId);

  useEffect(() => {
    if (video) videoRef.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [video]);

  useEffect(() => {
    if (!file) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function select(exercise: Exercise | null) {
    setSelectedId(exercise?.id ?? null);
    setDraft(exercise ? { title: exercise.current.title, category: exercise.current.category, cues: exercise.current.cues, mediaId: exercise.current.mediaId } : emptyDraft());
    setError('');
    setSuccess('');
  }

  async function perform(name: string, action: () => Promise<void>, done: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(name);
    setError('');
    setSuccess('');
    try { await action(); setSuccess(done); }
    catch (reason) { setError(message(reason)); }
    finally { busyRef.current = false; setBusy(null); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) { setError('Укажите название упражнения'); return; }
    await perform('save', async () => {
      await onSave(selectedId, { ...draft, title: draft.title.trim(), cues: draft.cues.trim() });
      if (!selectedId) setDraft(emptyDraft());
    }, selectedId ? 'Черновик сохранён' : 'Упражнение создано. Выберите его в списке для публикации');
  }

  async function showVideo(id: string, title: string) {
    const request = ++mediaRequest.current;
    setVideoBusy(true);
    setVideoError('');
    setVideo(null);
    try {
      const url = await onMedia(id);
      if (request !== mediaRequest.current) return;
      if (url) setVideo({ title, url });
      else setVideoError('Видео пока недоступно');
    } catch (reason) {
      if (request === mediaRequest.current) setVideoError(message(reason));
    } finally { if (request === mediaRequest.current) setVideoBusy(false); }
  }

  function chooseFile(next: File | null) {
    setError('');
    setSuccess('');
    setFile(null);
    if (!next) return;
    const allowedExtension = /\.(mp4|webm|mov)$/i.test(next.name);
    const allowedMime = !next.type || ['video/mp4', 'video/webm', 'video/quicktime'].includes(next.type);
    if (!allowedExtension || !allowedMime) { setError('Выберите видео MP4, WebM или MOV'); return; }
    if (next.size === 0 || next.size > maxVideoBytes) { setError('Размер видео должен быть больше 0 и не превышать 100 МБ'); return; }
    setFile(next);
  }

  return <div className="stack">
    <header className="page-header"><div><h1>Управление</h1><p className="muted">Упражнения, версии и видеотека</p></div></header>
    <nav className="admin-tabs" aria-label="Разделы управления"><button className="admin-tab" type="button" aria-pressed={tab === 'exercises'} onClick={() => setTab('exercises')}>Упражнения <span>{exercises.length}</span></button><button className="admin-tab" type="button" aria-pressed={tab === 'media'} onClick={() => setTab('media')}>Видеотека <span>{media.length}</span></button></nav>
    {error && <p className="error" role="alert">{error}</p>}
    {success && <p className="success" role="status">{success}</p>}

    {tab === 'exercises' && <div className="admin-editor-layout">
      <section className="admin-library" aria-label="Список упражнений">
        <button className="button secondary admin-create" type="button" onClick={() => select(null)} disabled={!!busy}><Plus size={18} />Добавить упражнение</button>
        {!exercises.length ? <p className="empty">Добавьте первое упражнение, затем прикрепите видео и опубликуйте его</p> : <div className="admin-exercise-list">{exercises.map(exercise => <button type="button" key={exercise.id} className="admin-exercise-item" aria-pressed={selectedId === exercise.id} disabled={!!busy} onClick={() => select(exercise)}><span className="admin-exercise-title">{exercise.current.title}</span><span className="muted small">{categoryNames[exercise.current.category]} · v{exercise.current.version}</span><span className="admin-exercise-state">{exercise.archived ? 'В архиве' : exercise.current.publishedAt ? 'Опубликовано' : 'Черновик'}</span></button>)}</div>}
      </section>
      <form className="panel stack admin-editor" onSubmit={event => void save(event)}>
        <div className="section-title"><h2>{selected ? 'Редактор упражнения' : 'Новое упражнение'}</h2>{current && <span className="muted small">Версия {current.version}</span>}</div>
        <label className="field"><span>Название</span><input value={draft.title} maxLength={120} required disabled={!!busy || selected?.archived} onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="Название упражнения" /></label>
        <label className="field"><span>Категория</span><select value={draft.category} disabled={!!busy || selected?.archived} onChange={event => setDraft({ ...draft, category: event.target.value as ExerciseDraft['category'] })}><option value="jump">Прыжки</option><option value="strength">Сила</option><option value="mobility">Мобильность</option></select></label>
        <label className="field"><span>Техника и подсказки</span><textarea value={draft.cues} maxLength={5000} disabled={!!busy || selected?.archived} onChange={event => setDraft({ ...draft, cues: event.target.value })} placeholder="Опишите выполнение и основные ориентиры" /></label>
        <div className="admin-video-field">
          <label className="field"><span>Видео из медиатеки</span><select value={draft.mediaId ?? ''} disabled={!!busy || selected?.archived} onChange={event => setDraft({ ...draft, mediaId: event.target.value || null })}><option value="">Без видео</option>{media.map(asset => <option value={asset.id} key={asset.id}>{asset.filename}</option>)}{draft.mediaId && !media.some(asset => asset.id === draft.mediaId) && <option value={draft.mediaId}>Ранее прикреплённое видео</option>}</select></label>
          {draft.mediaId && <button className="button secondary" type="button" disabled={videoBusy} onClick={() => void showVideo(draft.mediaId!, draft.title || 'Видео упражнения')}><Play size={16} />Посмотреть</button>}
        </div>
        {selected?.archived ? <p className="muted small">Упражнение в архиве. Его опубликованные версии остаются в истории тренировок</p> : <>
          <button className="button" type="submit" disabled={!!busy}>{busy === 'save' ? 'Сохраняем…' : 'Сохранить черновик'}</button>
          <p className="muted small">{current?.publishedAt ? 'Изменения создадут новый черновик. Опубликованная версия сохранится' : 'Черновик появится у спортсменов после публикации'}</p>
          {selected && <div className="admin-publish-row"><button className="button secondary" type="button" disabled={!!busy || !!current?.publishedAt || dirty} onClick={() => void perform('publish', () => onPublish(selected.id), 'Версия опубликована')}>{busy === 'publish' ? 'Публикуем…' : current?.publishedAt ? 'Версия опубликована' : 'Опубликовать версию'}</button><button className="button danger" type="button" disabled={!!busy} onClick={() => void perform('archive', () => onArchive(selected.id), 'Упражнение перемещено в архив')}><Archive size={16} />В архив</button></div>}
          {dirty && selected && <p className="muted small">Сохраните изменения перед публикацией</p>}
        </>}
      </form>
    </div>}

    {tab === 'media' && <>
      <section className="panel stack">
        <div><h2>Добавить видео</h2><p className="muted small admin-upload-help">MP4, WebM или MOV · до 100 МБ</p></div>
        {!onUpload && <p className="muted">В демо загрузка видео недоступна</p>}
        <label className="field"><span>Видеофайл</span><input ref={inputRef} className="admin-file-input" type="file" accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime" disabled={!onUpload || !!busy} onChange={event => chooseFile(event.target.files?.[0] ?? null)} /></label>
        {file && <div className="admin-local-preview"><p className="small">{file.name} · {(file.size / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ</p>{previewUrl && <video src={previewUrl} controls playsInline preload="metadata" />}</div>}
        <button className="button admin-upload-button" type="button" disabled={!onUpload || !file || !!busy} onClick={() => { if (!onUpload || !file) return; void perform('upload', async () => { await onUpload(file); setFile(null); if (inputRef.current) inputRef.current.value = ''; }, 'Видео загружено. Его можно прикрепить к упражнению'); }}><Upload size={18} />{busy === 'upload' ? 'Загружаем видео…' : 'Загрузить в медиатеку'}</button>
        <p className="muted small">Замена видео в упражнении создаёт новую версию. Предыдущий файл остаётся доступен в истории</p>
      </section>
      <section><div className="section-title"><h2>Медиатека</h2><span className="muted small">{media.length} файлов</span></div>{!media.length ? <p className="empty">Видео пока не добавлены</p> : <div className="admin-media-list">{media.map(asset => <article className="admin-media-row" key={asset.id}><div><h3>{asset.filename}</h3><p className="muted small">{(asset.bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ · {new Date(asset.createdAt).toLocaleDateString('ru-RU')}</p></div><button className="button secondary" type="button" disabled={videoBusy} onClick={() => void showVideo(asset.id, asset.filename)} aria-label={`Просмотреть: ${asset.filename}`}><Play size={16} /><span>Смотреть</span></button></article>)}</div>}</section>
    </>}

    {videoBusy && <p className="muted small" role="status">Открываем видео…</p>}
    {videoError && <p className="error" role="alert">{videoError}</p>}
    {video && <section ref={videoRef} className="panel admin-video-preview"><div className="section-title"><h2>{video.title}</h2><button className="button secondary" type="button" onClick={() => setVideo(null)} aria-label="Закрыть видео"><X size={18} /></button></div><video controls playsInline preload="metadata" src={video.url} onError={() => setVideoError('Не удалось воспроизвести видео. Откройте его ещё раз')} /></section>}
  </div>;
}

