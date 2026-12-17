import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { JumpAttempt } from '../shared/contracts';
import { videoStore, type JumpVideo, type Mark, type Shape } from './videoStore';
import { nextFrameTime, readFrameTimes } from './frameNavigation';
import { createReviewFile, readReviewFile } from './reviewTransfer';
import './videoCompare.css';

type Phase = 'Разбег' | 'Отрыв' | 'Предпоследний шаг' | 'Постановка' | 'Приземление' | 'Другое';
const phases: Phase[] = ['Отрыв','Разбег', 'Предпоследний шаг', 'Постановка', 'Приземление', 'Другое'];
const message = (error: unknown) => error instanceof Error ? error.message : 'Операция не выполнена';

export function VideoCompare({ attempts,ownerId }: { ownerId:string; attempts: JumpAttempt[] }) {
  const [videos, setVideos] = useState<JumpVideo[]>([]);
  const [selected, setSelected] = useState(['', '']);
  const [urls, setUrls] = useState(['', '']);
  const [anchor, setAnchor] = useState<(number | null)[]>([null, null]);
  const [times, setTimes] = useState([0, 0]);
  const [aspectRatios, setAspectRatios] = useState([1, 1]);
  const [speed, setSpeed] = useState(0.5);
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const transferInput = useRef<HTMLInputElement>(null);
  const [attemptId, setAttemptId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const [phase, setPhase] = useState<Phase>('Отрыв');
  const [comment, setComment] = useState('');
  const [editingMark, setEditingMark] = useState<string | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [drawingTime, setDrawingTime] = useState<number | null>(null);
  const [tool, setTool] = useState<Shape['kind']>('arrow');
  const [drawingEnabled, setDrawingEnabled] = useState(false);
  const [loop, setLoop] = useState(false);
  const [bounds, setBounds] = useState([0, 0]);
  const [frameTimes, setFrameTimes] = useState<number[][]>([[], []]);
  const [frameStatus, setFrameStatus] = useState(['', '']);
  const leftRef = useRef<HTMLVideoElement>(null);
  const rightRef = useRef<HTMLVideoElement>(null);
  const players = [leftRef, rightRef];
  const drawing = useRef<Shape | null>(null);
  const loaded = selected.map(id => videos.find(video => video.id === id));
  const current = loaded[active];

  async function refresh() { setVideos((await videoStore.list()).filter(v=>v.ownerId?v.ownerId===ownerId:attempts.some(a=>a.id===v.attemptId))); }
  useEffect(() => { void refresh().catch(reason => setError(message(reason))); }, []);
  useEffect(() => {
    const next = selected.map(id => { const video = videos.find(item => item.id === id); return video ? URL.createObjectURL(video.file) : ''; });
    setUrls(next);
    return () => next.forEach(url => { if (url) URL.revokeObjectURL(url); });
  }, [selected]);
  useEffect(() => {
    let active = true;
    setFrameTimes([[], []]);
    setFrameStatus(selected.map(id => id ? 'Читаем кадры…' : ''));
    selected.forEach((id, index) => {
      const video = videos.find(item => item.id === id);
      if (!video) return;
      void readFrameTimes(video.file).then(times => {
        if (!active) return;
        setFrameTimes(previous => previous.map((value, i) => i === index ? times : value));
        setFrameStatus(previous => previous.map((value, i) => i === index ? `Кадров: ${times.length}` : value));
      }).catch(() => {
        if (active) setFrameStatus(previous => previous.map((value, i) => i === index ? 'Не удалось прочитать кадры этого файла' : value));
      });
    });
    return () => { active = false; };
  }, [selected]);
  async function upload() {
    if (!file || !attemptId || busy) return;
    setBusy(true); setError('');
    try {
      await videoStore.put({ ownerId,id: crypto.randomUUID(), attemptId, name: file.name, file, marks: [] });
      await refresh(); setFile(null); if (fileInput.current) fileInput.current.value = '';
    } catch (reason) { setError(`Не удалось сохранить видео: ${message(reason)}. Проверьте свободное место`); }
    finally { setBusy(false); }
  }
  async function importReview(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    if (!chosen || busy) return;
    setBusy(true); setError('');
    try { const video = await readReviewFile(chosen); await videoStore.put({...video,ownerId}); await refresh(); }
    catch (reason) { setError(`Не удалось открыть разбор: ${message(reason)}`); }
    finally { setBusy(false); if (transferInput.current) transferInput.current.value = ''; }
  }
  async function exportReview() {
    if (!current || busy) return;
    const attempt = current.attemptSnapshot ?? attempts.find(item => item.id === current.attemptId);
    if (!attempt) { setError('Замер для этого видео не найден'); return; }
    setBusy(true); setError('');
    try {
      const archive = await createReviewFile(current, attempt);
      const url = URL.createObjectURL(archive);
      const link = document.createElement('a'); link.href = url; link.download = 'lyokha-jump-review.ljump'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (reason) { setError(`Не удалось подготовить файл: ${message(reason)}`); }
    finally { setBusy(false); }
  }
  function choose(index: number, id: string) {
    players.forEach(ref => ref.current?.pause());
    setSelected(previous => previous.map((value, i) => i === index ? id : value));
    const launch=videos.find(v=>v.id===id)?.marks.find(m=>m.phase==='Отрыв');
    setAnchor(previous => previous.map((value, i) => i === index ? launch?.time??null : value));
    setShapes([]); setDrawingTime(null); setComment(''); setEditingMark(null); setLoop(false); setDrawingEnabled(false);
  }
  function pause() { players.forEach(ref => ref.current?.pause()); }
  function align() {
    if (anchor.some(value => value === null)) return;
    pause(); players.forEach((ref, i) => { if (ref.current) ref.current.currentTime = anchor[i]!; });
  }
  function alignPhase(value: Phase) {
    const left = loaded[0]?.marks.find(mark => mark.phase === value);
    const right = loaded[1]?.marks.find(mark => mark.phase === value);
    if (!left || !right) return;
    pause();
    if (leftRef.current) leftRef.current.currentTime = left.time;
    if (rightRef.current) rightRef.current.currentTime = right.time;
    setAnchor([left.time, right.time]);
  }
  async function play() {
    const left = leftRef.current; const right = rightRef.current;
    if (!left || !right) return;
    left.playbackRate = speed; right.playbackRate = speed;
    try { await Promise.all([left.play(), right.play()]); } catch { pause(); setError('Не удалось воспроизвести оба видео. Проверьте формат файлов'); }
  }
  function point(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)), y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) };
  }
  function startDrawing(event: PointerEvent<SVGSVGElement>) {
    pause(); event.currentTarget.setPointerCapture(event.pointerId);
    const time = players[active].current?.currentTime ?? 0;
    if (drawingTime === null || Math.abs(drawingTime - time) > 0.05) { setShapes([]); setDrawingTime(time); }
    const p = point(event); drawing.current = { id: crypto.randomUUID(), kind: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  }
  function endDrawing(event: PointerEvent<SVGSVGElement>) {
    if (!drawing.current) return;
    const p = point(event); setShapes(previous => [...previous, { ...drawing.current!, x2: p.x, y2: p.y }]); drawing.current = null;
  }
  async function saveMark() {
    const player = players[active].current;
    if (!current || !player || busy) return;
    if (shapes.length && drawingTime !== null && Math.abs(player.currentTime - drawingTime) > 0.05) { setError('Вернитесь к кадру с рисунком или очистите его перед сохранением'); return; }
    const mark: Mark = { id: editingMark ?? crypto.randomUUID(), time: player.currentTime, phase, comment: comment.trim(), shapes };
    setBusy(true); setError('');
    try { await videoStore.put({ ...current, marks: editingMark ? current.marks.map(item => item.id === editingMark ? mark : item) : [...current.marks, mark] }); await refresh(); setShapes([]); setDrawingTime(null); setComment(''); setEditingMark(null); setDrawingEnabled(false); }
    catch (reason) { setError(`Не удалось сохранить отметку: ${message(reason)}`); }
    finally { setBusy(false); }
  }
  async function deleteMark(markId: string) {
    if (!current || busy) return;
    setBusy(true);
    try { await videoStore.put({ ...current, marks: current.marks.filter(mark => mark.id !== markId) }); await refresh(); if (editingMark === markId) { setEditingMark(null); setShapes([]); setComment(''); setDrawingTime(null); } }
    catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  }
  function openMark(mark: Mark) {
    pause(); const player = players[active].current;
    if (player) player.currentTime = mark.time;
    setPhase(phases.includes(mark.phase as Phase) ? mark.phase as Phase : 'Другое'); setComment(mark.comment); setShapes(mark.shapes); setDrawingTime(mark.time); setEditingMark(mark.id); setDrawingEnabled(false);
  }
  return <section className="stack">
    <header className="page-header"><div><h1>Разбор прыжка</h1><p className="muted">Сравните видео и сохраните заметки к моментам</p></div></header>
    <p className="muted small">Видео и пометки хранятся в этом браузере. Для обмена с тренером сохраните файл разбора и передайте его лично.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="panel stack"><h2>Добавить видео к замеру</h2>
      <label className="field">Замер<select value={attemptId} onChange={event => setAttemptId(event.target.value)}><option value="">Выберите замер</option>{attempts.map(item => <option key={item.id} value={item.id}>{new Date(item.occurredAt).toLocaleDateString('ru-RU')} · {item.jumpType === 'approach' ? 'с разбега' : 'с места'} · {item.heightCm.toFixed(1)} см · {item.method === 'reach' ? 'по касанию' : 'время полёта'}</option>)}</select></label>
      <label className="field">Видео<input ref={fileInput} type="file" accept="video/*" onChange={event => setFile(event.target.files?.[0] ?? null)} /></label>
      <button className="button" disabled={!attemptId || !file || busy} onClick={() => void upload()}>{busy ? 'Сохраняем…' : 'Сохранить видео'}</button>
    </section>
    <section className="panel stack"><h2>Разбор от тренера или спортсмена</h2><p className="small muted">Откройте файл .ljump, чтобы увидеть видео, замер и пометки. Он содержит личные данные и исходное видео.</p><label className="field">Файл разбора<input ref={transferInput} type="file" accept=".ljump" disabled={busy} onChange={event => void importReview(event)} /></label></section>
    <div className="compare-grid">{[0, 1].map(index => {
      const clip = loaded[index]; const attempt = clip?.attemptSnapshot ?? attempts.find(item => item.id === clip?.attemptId);
      return <section className="panel stack compare-panel" key={index}><h2>{index === 0 ? 'Раньше' : 'Сейчас'}</h2>
        <label className="field">Видео<select value={selected[index]} onChange={event => choose(index, event.target.value)}><option value="">Выберите видео</option>{videos.map(video => <option key={video.id} value={video.id}>{video.name}</option>)}</select></label>
        {attempt && <p className="small muted">{new Date(attempt.occurredAt).toLocaleDateString('ru-RU')} · {attempt.jumpType === 'approach' ? 'с разбега' : 'с места'} · {attempt.heightCm.toFixed(1)} см · {attempt.method === 'reach' ? 'по касанию' : 'время полёта'}</p>}
        {urls[index] && <><div className="compare-frame" style={{ maxWidth: `${420 * aspectRatios[index]}px` }}><video ref={players[index]} src={urls[index]} playsInline onLoadedMetadata={event => { const player = event.currentTarget; if (player.videoWidth && player.videoHeight) setAspectRatios(previous => previous.map((value, i) => i === index ? player.videoWidth / player.videoHeight : value)); setTimes(previous => [...previous]); }} onTimeUpdate={event => {
          const time = event.currentTarget.currentTime; setTimes(previous => previous.map((value, i) => i === index ? time : value));
          if (index === active && loop && bounds[1] > bounds[0] && time >= bounds[1]) event.currentTarget.currentTime = bounds[0];
          if (index === 0 && !event.currentTarget.paused && anchor[0] !== null && anchor[1] !== null && rightRef.current && !rightRef.current.paused) {
            const target = time - anchor[0] + anchor[1];
            if (target >= 0 && target <= rightRef.current.duration && Math.abs(rightRef.current.currentTime - target) > 0.15) rightRef.current.currentTime = target;
          }
        }} onError={() => setError('Видео не удалось воспроизвести на этом устройстве')} />
        {active === index && <svg className={`compare-drawing${drawingEnabled ? ' is-editing' : ''}`} viewBox="0 0 1 1" preserveAspectRatio="none" onPointerDown={startDrawing} onPointerUp={endDrawing} aria-label="Область рисования">
          {(drawingTime === null || Math.abs(times[index] - drawingTime) < 0.05 ? shapes : []).map(shape => shape.kind === 'circle' ? <ellipse key={shape.id} cx={(shape.x1 + shape.x2) / 2} cy={(shape.y1 + shape.y2) / 2} rx={Math.abs(shape.x2 - shape.x1) / 2} ry={Math.abs(shape.y2 - shape.y1) / 2} /> : <line key={shape.id} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} markerEnd={shape.kind === 'arrow' ? 'url(#arrowhead)' : undefined} />)}
          <defs><marker id="arrowhead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" stroke="none" /></marker></defs>
        </svg>}</div>
        <label className="field">Положение видео<input type="range" min="0" max={players[index].current?.duration || 0} step="0.01" value={times[index]} onChange={event => { pause(); if (players[index].current) players[index].current!.currentTime = Number(event.target.value); }} /></label>
        <div className="compare-actions"><button className="button secondary" onClick={() => { const player = players[index].current; if (player) { player.playbackRate = speed; if (player.paused) void player.play().catch(() => setError('Не удалось воспроизвести видео')); else player.pause(); } }}>Пуск / пауза</button><button className="button secondary" onClick={() => { pause(); setActive(index); setShapes([]); setDrawingTime(null); setComment(''); setEditingMark(null); setDrawingEnabled(false); }}>Разметить</button><button className="button secondary" onClick={() => setAnchor(previous => previous.map((value, i) => i === index ? players[i].current?.currentTime ?? 0 : value))}>Отметить отрыв</button></div>
        <p className="small muted">Время {times[index].toFixed(2)} с · отрыв {anchor[index] === null ? 'не отмечен' : `${anchor[index]!.toFixed(2)} с`}</p></>}
      </section>;
    })}</div>
    <div className="panel stack"><h2>Просмотр</h2><label className="field">Скорость<select value={speed} onChange={event => setSpeed(Number(event.target.value))}><option value={0.25}>0,25×</option><option value={0.5}>0,5×</option><option value={1}>1×</option></select></label>
      <div className="compare-actions"><button className="button secondary" disabled={anchor.some(value => value === null)} onClick={align}>Совместить по отрыву</button><button className="button" disabled={!urls.every(Boolean)} onClick={() => void play()}>Смотреть вместе</button><button className="button secondary" onClick={pause}>Пауза</button></div>
      <div className="compare-actions">{phases.filter(value => loaded[0]?.marks.some(mark => mark.phase === value) && loaded[1]?.marks.some(mark => mark.phase === value)).map(value => <button className="button secondary" key={value} onClick={() => alignPhase(value)}>{value}</button>)}</div>
      {anchor.every(value => value !== null) && <label className="field">Общая прокрутка относительно отрыва, секунд<input type="range" min={-Math.min(anchor[0]!, anchor[1]!)} max={Math.max(0, Math.min((leftRef.current?.duration || 0) - anchor[0]!, (rightRef.current?.duration || 0) - anchor[1]!))} step="0.01" value={Math.max(-Math.min(anchor[0]!, anchor[1]!), Math.min(Math.max(0, Math.min((leftRef.current?.duration || 0) - anchor[0]!, (rightRef.current?.duration || 0) - anchor[1]!)), times[0] - anchor[0]!))} onChange={event => { pause(); const offset = Number(event.target.value); players.forEach((ref, i) => { if (ref.current) ref.current.currentTime = Math.max(0, anchor[i]! + offset); }); }} /></label>}
      <div className="compare-actions">{([-1, 1] as const).map(direction => <button className="button secondary" key={direction} disabled={!frameTimes[active].length} onClick={() => { const player = players[active].current; if (player) { pause(); player.currentTime = nextFrameTime(frameTimes[active], player.currentTime, direction) + 0.00001; } }}>{direction < 0 ? 'Предыдущий кадр' : 'Следующий кадр'}</button>)}</div>
      <p className="small muted">{frameStatus[active]} · Шаги используют временные метки файла. Отображение кадров зависит от браузера; замедленный экспорт может использовать изменённую шкалу времени.</p>
      <div className="compare-actions"><button className="button secondary" onClick={() => setBounds([players[active].current?.currentTime ?? 0, bounds[1]])}>Начало фрагмента</button><button className="button secondary" onClick={() => setBounds([bounds[0], players[active].current?.currentTime ?? 0])}>Конец фрагмента</button><button className="button secondary" disabled={bounds[1] <= bounds[0]} aria-pressed={loop} onClick={() => setLoop(!loop)}>{loop ? 'Выключить повтор' : 'Повторять'}</button></div>
      <p className="small muted">Фрагмент {bounds[0].toFixed(2)}–{bounds[1].toFixed(2)} с в выбранном видео</p>
    </div>
    {current && <section className="panel stack"><h2>Пометки · {active === 0 ? 'Раньше' : 'Сейчас'}</h2><p className="small muted">Поставьте видео на паузу и проведите пальцем или мышью по кадру.</p>
      <button className="button secondary" disabled={busy} onClick={() => void exportReview()}>Сохранить файл для тренера</button>
      <button className="button secondary" aria-pressed={drawingEnabled} onClick={() => { pause(); setDrawingEnabled(!drawingEnabled); }}>{drawingEnabled ? 'Закончить рисование' : 'Рисовать на кадре'}</button>
      <label className="field">Инструмент<select value={tool} onChange={event => setTool(event.target.value as Shape['kind'])}><option value="arrow">Стрелка</option><option value="line">Линия</option><option value="circle">Круг</option></select></label>
      <div className="compare-actions"><button className="button secondary" onClick={() => setShapes(previous => previous.slice(0, -1))} disabled={!shapes.length}>Отменить линию</button><button className="button secondary" onClick={() => setShapes([])} disabled={!shapes.length}>Очистить рисунок</button></div>
      <label className="field">Фаза<select value={phase} onChange={event => setPhase(event.target.value as Phase)}>{phases.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="field">Комментарий<textarea maxLength={1000} value={comment} onChange={event => setComment(event.target.value)} /></label><button className="button" disabled={busy} onClick={() => void saveMark()}>{editingMark ? 'Сохранить изменения' : 'Сохранить отметку'}</button>
      {current.marks.map(mark => <div className="compare-mark" key={mark.id}><button className="button secondary" onClick={() => openMark(mark)}>{mark.phase} · {mark.time.toFixed(2)} с{mark.comment ? ` · ${mark.comment}` : ''}</button><button className="button quiet" disabled={busy} onClick={() => void deleteMark(mark.id)}>Удалить</button></div>)}
    </section>}
  </section>;
}


