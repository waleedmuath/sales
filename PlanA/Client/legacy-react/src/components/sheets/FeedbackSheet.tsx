import React, { useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';
import { bridge } from '../../services/bridge';
import { Icon } from '../Icon';

export const FeedbackSheet: React.FC = () => {
  const { t, closeSheet, tableNumber, prefs } = useApp();
  const [rating, setRating] = useState<number>(0);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [text, setText] = useState<string>('');
  const [submitted, setSubmitted] = useState<boolean>(false);

  const chips = (t('fbChips') || 'Coffee|Pastry|Service|Speed|Music|Seating').split('|');

  const toggleChip = (chip: string) => {
    setSelectedChips(prev =>
      prev.includes(chip) ? prev.filter(c => c !== chip) : [...prev, chip]
    );
    buzz(4);
  };

  const handleRating = (r: number) => {
    setRating(r);
    buzz(6);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating && !text.trim() && !selectedChips.length) return;

    bridge.emit('feedback', { table: tableNumber, rating, tags: selectedChips, text: text.trim(), lang: prefs.lang });
    sfx.success();
    buzz(16);
    setSubmitted(true);
  };

  if (submitted) {
    return (
      <div className="sheet-content-inner">
        <div className="done">
          <svg className="done-ico" viewBox="0 0 80 80" aria-hidden="true">
            <circle cx="40" cy="40" r="34" />
            <path d="M25 41l10 10 20-22" />
          </svg>
          <h3 className="done-t" tabIndex={-1}>
            {t('thanks')}
          </h3>
          <p>{t('fbDone')}</p>
          <button className="btn btn-tint" type="button" onClick={closeSheet}>
            {t('close')}
          </button>
        </div>
      </div>
    );
  }

  const canSubmit = rating > 0 || text.trim().length > 0 || selectedChips.length > 0;

  return (
    <div className="sheet-content-inner">
      <form id="fbForm" onSubmit={handleSubmit}>
        <div className="fb-anon">
          <Icon name="i-lock" />
          <span>{t('fbAnon')}</span>
        </div>

        <div className="fb-rate" role="radiogroup" aria-label={t('fbRating')}>
          {[1, 2, 3, 4, 5].map(r => (
            <button
              key={r}
              className={`fb-star ${rating >= r ? 'on' : ''}`}
              type="button"
              role="radio"
              aria-checked={rating === r}
              aria-label={`${r} stars`}
              onClick={() => handleRating(r)}
            >
              <Icon name="i-star-fill" />
            </button>
          ))}
        </div>

        <div className="chips">
          {chips.map(chip => (
            <button
              key={chip}
              className="chip"
              type="button"
              aria-pressed={selectedChips.includes(chip)}
              onClick={() => toggleChip(chip)}
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="group mt">
          <textarea
            className="fb-text"
            rows={4}
            maxLength={400}
            placeholder={t('fbPlaceholder')}
            value={text}
            onChange={e => setText(e.target.value)}
          />
          <div className="fb-count">{text.length}/400</div>
        </div>

        <div className="stack mt">
          <button className="btn" type="submit" disabled={!canSubmit}>
            {t('sendFeedback')}
          </button>
        </div>
      </form>
    </div>
  );
};
