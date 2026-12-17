import {MediaController,MediaControlBar,MediaPlayButton,MediaTimeDisplay,MediaFullscreenButton,MediaTimeRange} from 'media-chrome/react';
import {exportJump} from './exportJump';
import {useEffect,useRef,useState} from 'react';
import {readFrameTimes} from './frameNavigation';
import {frameAt,timing,type Points} from '../domain/flightFrames';
import type {Mark} from './videoStore';
import './clip.css';

export type Clip={file:File; marks:Mark[]; duration?:number; error?:string};
const markers=[['start','Разбег'],['up','Отрыв'],['down','Приземление']] as const;
const seconds=(v:number)=>v.toFixed(3).replace('.',',')+' с';

export function ClipEditor({change,locked}:{change:(clip:Clip|null)=>void;locked:boolean}){
  const [cut,cutProgress]=useState<number|null>(null);
  const [cutError,cutFail]=useState('');
  const [file,setFile]=useState<File|null>(null);
  const [frames,setFrames]=useState<number[]>([]);
  const [index,setIndex]=useState(0);
  const [points,setPoints]=useState<Points>({});
  const [speed,rate]=useState(.5);
  const [loop,repeat]=useState(false);
  const [playing,play]=useState(false);
  const [zoom,setZoom]=useState(false);
  const [focus,setFocus]=useState('50% 75%');
  const [error,fail]=useState('');
  const ref=useRef<HTMLVideoElement>(null);
  const result=timing(frames,points);
  const from=points.start??points.up??0;
  const to=points.down??frames.length-1;
  useEffect(()=>{
    const v=ref.current;
    if(!file||!v)return;
    const url=URL.createObjectURL(file);
    v.src=url;v.playbackRate=speed;
    let live=true;
    readFrameTimes(file).then(times=>{
      if(!live)return;
      if(times.length<2)throw Error('Недостаточно кадров');
      setFrames(times);
    }).catch(()=>{if(live)fail('Не удалось прочитать кадры. Попробуй оригинал MP4 или MOV с H.264.')});
    return ()=>{live=false;v.pause();v.removeAttribute('src');URL.revokeObjectURL(url)};
  },[file]);
  useEffect(()=>{
    if(!playing)return;
    const v=ref.current!;
    let id=0;
    function tick(){
      if(loop&&to>from&&v.currentTime>=frames[to]) v.currentTime=frames[from];
      setIndex(frameAt(frames,v.currentTime));
      id=requestAnimationFrame(tick);
    }
    tick();return ()=>cancelAnimationFrame(id);
  },[playing,loop,from,to,frames]);
  function load(next:File|null){
    cutFail('');setFrames([]);setPoints({});setIndex(0);repeat(false);play(false);setZoom(false);fail('');
    if(next&&(!next.size||next.size>100*1024*1024)){fail('Выбери непустой ролик до 100 МБ.');next=null}
    setFile(next);change(next?{file:next,marks:[],error:'Отметь отрыв и приземление.'}:null);
  }
  function seek(i:number){
    const v=ref.current;
    if(!v||!frames.length||!Number.isFinite(v.duration))return;
    v.pause();play(false);
    const n=Math.max(0,Math.min(frames.length-1,i));
    setIndex(n);
    // Seek inside the chosen frame to avoid rounding to its predecessor.
    v.currentTime=frames[n]+Math.min(.001,((frames[n+1]??v.duration)-frames[n])/2);
  }
  function mark(next:Points){
    if(!file)return;
    seek(index);repeat(false);setPoints(next);
    const marks=markers.flatMap(([k,phase])=>next[k]===undefined?[]:[{
      id:crypto.randomUUID(),phase,time:frames[next[k]!],comment:'Кадр '+(next[k]!+1),shapes:[]
    }]);
    change({file,marks,...timing(frames,next)});
  }
  function toggle(){
    const v=ref.current!;
    if(!v.paused){v.pause();return}
    if(loop&&(index<from||index>=to))v.currentTime=frames[from];
    v.playbackRate=speed;
    void v.play().catch(()=>fail('Браузер не смог воспроизвести видео.'));
  }
  return <section className="clip-editor">
    {!file?<label className="add-clip">Добавить видео прыжка<input type="file" accept="video/*,.mov" disabled={locked} onChange={e=>{load(e.target.files?.[0]??null);e.target.value=''}}/></label>:
    <>
      <div className="clip-head"><b>{file.name}</b><button type="button" className="text-button" disabled={locked} onClick={()=>load(null)}>Убрать</button></div>
      <MediaController className="clip-view" gesturesDisabled>
        <video slot="media" onPointerDown={e=>{
        const r=e.currentTarget.getBoundingClientRect();
        setFocus((e.clientX-r.left)*100/r.width+'% '+(e.clientY-r.top)*100/r.height+'%');
      }} ref={ref} muted playsInline preload="auto" style={{transformOrigin:focus,transform:zoom?'scale(2)':'none'}}
          onSeeked={e=>{if(e.currentTarget.paused)setIndex(frameAt(frames,e.currentTarget.currentTime))}} onPlay={()=>play(true)} onPause={()=>play(false)} onEnded={()=>{if(loop){seek(from);toggle()}else setIndex(frames.length-1)}}
          onError={e=>{if(e.currentTarget.hasAttribute('src'))fail('Формат не воспроизводится. Попробуй MP4 с H.264.')}}/>
        {!!frames.length&&<output>{index+1} / {frames.length} · {seconds(frames[index])}</output>}
      <MediaControlBar>
        <MediaPlayButton/><MediaTimeRange/><MediaTimeDisplay/><MediaFullscreenButton/>
      </MediaControlBar>
      </MediaController>
      {!frames.length&&!error&&<p role="status">Читаем кадры…</p>}
      {!!frames.length&&!error&&<>
        <div className="scrub">
          {markers.map(([k,label])=>points[k]!==undefined&&<i key={k} title={label} style={{left:points[k]!/(frames.length-1)*100+'%'}}/>)}
          <input type="range" min="0" max={frames.length-1} value={index} aria-label="Кадр прыжка" onChange={e=>seek(Number(e.target.value))}/>
        </div>
        <div className="transport">
          <button type="button" aria-label="Назад на кадр" disabled={!index} onClick={()=>seek(index-1)}>−1</button>
          <button type="button" onClick={toggle}>{playing?'Пауза':'Старт'}</button>
          <button type="button" aria-label="Вперёд на кадр" disabled={index===frames.length-1} onClick={()=>seek(index+1)}>+1</button>
          <select aria-label="Скорость повтора" value={speed} onChange={e=>{const s=Number(e.target.value);rate(s);ref.current!.playbackRate=s}}>
            {[.1,.25,.5,1].map(n=><option key={n} value={n}>{n}×</option>)}
          </select>
        </div>
        <div className="clip-options">
          <button type="button" aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>Зум 2×</button>
          <button type="button" aria-pressed={loop} disabled={!result.duration} onClick={()=>{repeat(!loop);seek(from)}}>По кругу</button>
          <button type="button" disabled={locked} onClick={()=>mark({})}>Сбросить</button>
        </div>
        <p className="small muted">{zoom?'Коснись видео, чтобы переместить увеличение. ':''}Отрыв — первый кадр без опоры. Приземление — первое касание пола. Разбег отмечать необязательно.</p>
        <div className="phase-buttons">{markers.map(([k,label])=><div key={k}>
          <button type="button" disabled={locked} onClick={()=>mark({...points,[k]:index})}>{label}</button>
          {points[k]===undefined?<small>—</small>:<button type="button" className="text-button" onClick={()=>seek(points[k]!)}>{seconds(frames[points[k]!])}</button>}
        </div>)}</div>
        {result.duration?<p className="flight-readout">В полёте {seconds(result.duration)} · кадры {points.up!+1}–{points.down!+1}</p>:<p className="small muted">{result.error}</p>}
        {result.duration && <button className="button secondary" type="button" disabled={cut!==null} onClick={async()=>{
          ref.current?.pause();cutFail('');cutProgress(0);
          try {
            await exportJump(file,frames[from],(frames[to+1]??ref.current!.duration)-0.0001,cutProgress);
          } catch {cutFail('Браузер не смог вырезать MP4. Попробуй Chrome и исходник H.264. Замер можно сохранить отдельно.')}
          finally {cutProgress(null)}
        }}>{cut===null?'Скачать фрагмент без звука':('Нарезка '+cut+'%')}</button>}
        {cutError&&<p role="alert" className="error">{cutError}</p>}
        <p className="small muted">Используй оригинал без замедления. Скорость просмотра на расчёт не влияет.</p>
      </>}
    </>}
    {error&&<p className="error" role="alert">{error}</p>}
  </section>;
}
