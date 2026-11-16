import React, { useEffect, useRef, useState } from 'react';
import { mount3D } from '@shared/menu/viewer3d.ts';
import type { Model3D } from '@shared/menu/types.ts';
import { asset } from '../../utils/asset';

/* The item the owner turned into 3D (Admin → Menu → 3D), full screen: the guest turns it with a finger. */
export const View3D: React.FC<{ model: Model3D; name: string; ar: boolean; onClose: () => void }> = ({ model, name, ar, onClose }) => {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'on' | 'off'>('loading');
  const [apart, setApart] = useState(false);
  const [layers, setLayers] = useState(0);
  const viewer = useRef<{ explode: (on: boolean) => void } | null>(null);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    box.current!.append(canvas);
    let stop: (() => void) | null = null, gone = false;
    const src = model.src.startsWith('/') ? asset(model.src) : model.src;
    void mount3D(canvas, model, src).then(v => {
      if (gone) { if (v) v.stop(); return; }
      if (v) { stop = v.stop; viewer.current = v; setLayers(v.layers); setState('on'); } else setState('off');
    });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => { gone = true; viewer.current = null; stop?.(); canvas.remove(); window.removeEventListener('keydown', esc); };
  }, [model, onClose]);

  return (
    <div className="cm-3d" role="dialog" aria-modal="true" aria-label={name}>
      <div className="cm-3d-stage" ref={box} />
      {state === 'off' && <img className="cm-3d-flat" src={model.src.startsWith('/') ? asset(model.src) : model.src} alt="" />}
      <div className="cm-3d-top">
        <h2 dir="auto">{name}</h2>
        <button type="button" className="cm-3d-x" onClick={onClose} aria-label={ar ? 'إغلاق' : 'Close'}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </button>
      </div>
      {state === 'on' && layers > 0 && (
        <div className="cm-3d-parts" dir={ar ? 'rtl' : 'ltr'}>
          {apart && <ul>{(model.layers ?? []).map((l, i) => <li key={i}>{ar ? l.ar : l.en}</li>)}</ul>}
          <button type="button" onClick={() => { viewer.current?.explode(!apart); setApart(!apart); }}>
            {apart ? (ar ? 'ركّب الصنف' : 'Put it together') : (ar ? 'فكّك المكوّنات' : 'See what is inside')}
          </button>
        </div>
      )}
      <p className="cm-3d-hint" dir="auto">{state === 'off' ? (ar ? 'جهازك ما بيدعم العرض 3D' : 'Your device cannot show 3D') : (ar ? 'لفّه بإصبعك' : 'Turn it with your finger')}</p>
    </div>
  );
};
