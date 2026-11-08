import React, { useState } from 'react';
import { FEEDBACK_TAGS } from '@shared/feedback.ts';
import { useApp } from '../../hooks/useApp';
import { itemLabel } from '../menu/model';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';

/* A rating of the guest's own order, asked once after they have it. The owner sees it in Admin. */
export const RateSheet: React.FC = () => {
  const { t, L, isAr, server, sheetContext, closeSheet, showToast, prefs } = useApp();
  const order = server.toRate && (!sheetContext.orderId || server.toRate.id === sheetContext.orderId) ? server.toRate : null;
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  if (!order) return <p className="sheet-lead">{t('nothingToRate')}</p>;

  const send = async () => {
    setBusy(true);
    try {
      await server.rate(order.id, rating, tags, text.trim());
      sfx.success();
      buzz(12, prefs.vib);
      showToast(t('thanks'));
      closeSheet();
    } catch {
      showToast(t('errGeneric'));
    } finally { setBusy(false); }
  };

  return (
    <>
      <p className="sheet-lead">{t('rateLead', { what: order.lines.map(l => itemLabel(server.menu, l.id, isAr)).join(isAr ? '، ' : ', ') })}</p>
      <div className="rv-stars rate-pick" role="radiogroup" aria-label={t('rateTitle')}>
        {[1, 2, 3, 4, 5].map(k => (
          <button key={k} type="button" role="radio" aria-checked={rating === k} className={`star${k <= rating ? ' on' : ''}`} onClick={() => { setRating(k); buzz(5, prefs.vib); }}>
            <svg><use href={k <= rating ? '#i-star-fill' : '#i-star'} /></svg>
          </button>
        ))}
      </div>
      <h3 className="sec-h">{t('fbStood')}</h3>
      <div className="chips">
        {FEEDBACK_TAGS.map(tag => (
          <button key={tag.id} type="button" className="chip" aria-pressed={tags.includes(tag.id)} onClick={() => setTags(p => (p.includes(tag.id) ? p.filter(x => x !== tag.id) : [...p, tag.id]))}>{L(tag)}</button>
        ))}
      </div>
      <div className="group">
        <label className="field"><span>{t('fbElse')}</span><input type="text" maxLength={600} value={text} placeholder={t('optional')} onChange={e => setText(e.target.value)} /></label>
      </div>
      <div className="stack mt">
        <button className="btn" type="button" disabled={busy || !rating} onClick={() => { void send(); }}>{t('send')}</button>
        <button className="btn btn-plain" type="button" onClick={closeSheet}>{t('notNow')}</button>
      </div>
    </>
  );
};
