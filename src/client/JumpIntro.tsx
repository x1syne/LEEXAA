import { useEffect, useState } from 'react';
import './intro.css';

const assets = ['/intro/approach.webp', '/intro/spike.webp'];

export function JumpIntro() {
  const [stage, setStage] = useState<'loading' | 'playing' | 'done'>(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches ? 'done' : 'loading');

  useEffect(() => {
    if (stage === 'done') return;
    let active = true;
    const dismiss = () => setStage('done');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Tab') dismiss();
    };
    const timeout = window.setTimeout(dismiss, stage === 'loading' ? 850 : 2050);
    window.addEventListener('keydown', onKey);
    if (stage === 'loading') {
      Promise.all(assets.map(src => {
        const image = new Image();
        image.src = src;
        return image.decode();
      })).then(() => { if (active) setStage('playing'); })
        .catch(() => { if (active) dismiss(); });
    }
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.removeEventListener('keydown', onKey);
    };
  }, [stage]);

  if (stage === 'done') return null;
  return <button type="button" className="jump-intro" aria-label="Пропустить заставку" onClick={() => setStage('done')}>
    {stage === 'playing' && <span className="jump-poster" aria-hidden="true">
      <span className="jump-film"><img src={assets[0]} alt="" /></span>
      <span className="jump-ring" />
      <span className="jump-title">LYOKHA</span>
      <img className="jump-athlete" src={assets[1]} alt="" />
      <span className="jump-title jump-end">JUMP</span>
    </span>}
  </button>;
}
