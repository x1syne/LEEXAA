import {useState} from 'react';
import type {JumpAttempt} from '../shared/contracts';

export function ResultCard({attempt,timezone}:{attempt:JumpAttempt,timezone:string}) {
  const [failed,setFailed]=useState(false);
  async function download() {
    setFailed(false);
    try {
      const canvas=document.createElement('canvas');
      canvas.width=1080; canvas.height=1350;
      const ctx=canvas.getContext('2d')!;
      ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--brand').trim();
      ctx.fillRect(0,0,1080,1350);
      ctx.strokeStyle='#ffffff33'; ctx.lineWidth=4;
      for(let x=850;x<1700;x+=44){
        ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x-550,1350);ctx.stroke();
      }
      const photo=new Image();
      photo.src='/intro/spike.webp';
      await photo.decode();
      ctx.drawImage(photo,418,210,660,990);
      ctx.fillStyle='white';
      const text=(s:string,y:number,size:number,width=926)=>{
        ctx.font='bold '+size+'px Arial, sans-serif';
        ctx.fillText(s,68,y,width);
      };
      text('LYOKHA JUMP',118,56);
      text(attempt.jumpType==='standing'?'С МЕСТА':'С РАЗБЕГА',440,54);
      text(attempt.heightCm.toLocaleString('ru-RU',{maximumFractionDigits:1}),715,290,470);
      text('СМ',802,72);
      text(attempt.method==='reach'?'По касанию':'По времени полёта',946,40,385);
      text(new Date(attempt.occurredAt).toLocaleDateString('ru-RU',{timeZone:timezone}),1260,42);
      const link=document.createElement('a');
      link.download='lyokha-jump-'+attempt.occurredAt.slice(0,10)+'.png';
      link.href=canvas.toDataURL();link.click();
    } catch {setFailed(true)}
  }
  return <><button type="button" className="text-button save-card" onClick={download}>Скачать карточку результата</button>
    {failed && <p className="error" role="alert">Не удалось создать карточку. Попробуй ещё раз.</p>}</>;
}
