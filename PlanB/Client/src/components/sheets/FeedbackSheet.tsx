import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';
import { Icon } from '../Icon';
import { FEEDBACK_TAGS } from '@shared/feedback.ts';

/* five cups that fill with coffee up to the one tapped, the chosen one steaming (same as the root page) */
const Cup: React.FC = () => (
  <svg viewBox="0 0 40 40" aria-hidden="true">
    <g className="steam">
      <path d="M16 4.5c-1.6 2 1.6 3 0 5" />
      <path d="M22 4.5c-1.6 2 1.6 3 0 5" />
    </g>
    <g clipPath="url(#cupClip)">
      <rect className="liquid" x="6" y="12" width="24" height="24" />
    </g>
    <path className="cup-line" d="M8 14h20v9a10 10 0 0 1-10 10 10 10 0 0 1-10-10z" />
    <path className="cup-line" d="M28 17h2.5a4 4 0 0 1 0 8H28" />
  </svg>
);

export const FeedbackSheet: React.FC = () => {
  const { t, isAr, prefs, closeSheet, server, showToast } = useApp();
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const cupRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const doneRef = useRef<HTMLHeadingElement | null>(null);

  const words = t('fbWords').split('|');
  const allTags = t('fbTags').split('|');
  const canSend = rating > 0 || text.trim().length >= 3;

  useEffect(() => {
    if (submitted) doneRef.current?.focus({ preventScroll: true });
  }, [submitted]);

  const rate = (i: number) => {
    setRating(i + 1);
    buzz(6, prefs.vib);
  };

  const onCupsKey = (e: React.KeyboardEvent) => {
    if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const fwd = (e.key === 'ArrowRight') !== isAr || e.key === 'ArrowUp';
    const bwd = (e.key === 'ArrowLeft') !== isAr || e.key === 'ArrowDown';
    let n: number | null = null;
    if (fwd && !bwd) n = rating ? Math.min(4, rating) : 0;
    else if (bwd && !fwd) n = Math.max(0, rating - 2);
    if (n === null) return;
    e.preventDefault();
    rate(n);
    cupRefs.current[n]?.focus();
  };

  const toggleTag = (tag: string) => {
    setTags(prev => (prev.includes(tag) ? prev.filter(x => x !== tag) : [...prev, tag]));
    buzz(4, prefs.vib);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    // the tags are sent as ids, whatever language they were tapped in
    const ids = tags.map(label => FEEDBACK_TAGS[allTags.indexOf(label)]?.id).filter((x): x is (typeof FEEDBACK_TAGS)[number]['id'] => !!x);
    try {
      await server.sendFeedback(rating || 3, ids, text.trim());
    } catch {
      showToast(t('errGeneric'));
      return;
    }
    sfx.success();
    buzz(16, prefs.vib);
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="done">
        <svg className="done-ico" viewBox="0 0 80 80" aria-hidden="true">
          <circle cx="40" cy="40" r="34" />
          <path d="M25 41l10 10 20-22" />
        </svg>
        <h3 className="done-t" tabIndex={-1} ref={doneRef}>
          {t('thanks')}
        </h3>
        <p>{t('fbDone')}</p>
        <button className="btn btn-tint" type="button" onClick={closeSheet}>
          {t('close')}
        </button>
      </div>
    );
  }

  return (
    <form className="fb" id="fbForm" noValidate onSubmit={e => { void handleSubmit(e); }}>
      <div className="group fb-rate">
        <p className="fb-q" id="fbQ">{t('fbQ')}</p>
        <div className="cups" role="radiogroup" aria-labelledby="fbQ" onKeyDown={onCupsKey}>
          {words.map((w, i) => (
            <button
              key={w}
              ref={el => { cupRefs.current[i] = el; }}
              type="button"
              className={`cup${i < rating ? ' filled' : ''}${i === rating - 1 ? ' sel' : ''}`}
              role="radio"
              aria-checked={i === rating - 1}
              aria-label={t('fbCup', { i: i + 1, w })}
              tabIndex={i === (rating ? rating - 1 : 0) ? 0 : -1}
              style={rating ? ({ '--d': `${i * 70}ms` } as React.CSSProperties) : undefined}
              onClick={() => rate(i)}
            >
              <Cup />
            </button>
          ))}
        </div>
        <p className={`cups-label${rating ? ' set' : ''}`} id="fbRate" aria-live="polite">
          {rating ? words[rating - 1] : t('fbTap')}
        </p>
      </div>

      <div className="sec-row">
        <h3 className="sec-h">{t('fbStood')}</h3>
        <span className="opt">{t('optional')}</span>
      </div>
      <div className="chips">
        {allTags.map(tag => (
          <button
            key={tag}
            type="button"
            className="chip"
            aria-pressed={tags.includes(tag)}
            onClick={() => toggleTag(tag)}
          >
            {tag}
          </button>
        ))}
      </div>

      <div className="sec-row">
        <label className="sec-h" htmlFor="fbText">{t('fbElse')}</label>
        <span className="opt">{t('optional')}</span>
      </div>
      <div className="group ta-wrap">
        <textarea
          className="ta"
          id="fbText"
          name="note"
          rows={3}
          maxLength={400}
          placeholder={t('fbPlaceholder')}
          value={text}
          onChange={e => setText(e.target.value)}
        />
        <span className="fb-count" id="fbCount" aria-hidden="true">{text.length}/400</span>
      </div>

      <div className="stack mt">
        <button className="btn" type="submit" id="fbSend" disabled={!canSend}>
          <Icon name="i-lock" />
          <span>{t('fbSend')}</span>
        </button>
      </div>
      <p className="sec-f center">{t('fbFine')}</p>
    </form>
  );
};
