import React from 'react';
import { useApp } from '../../hooks/useApp';
import { CAFE } from '../../constants/cafe';
import { Icon } from '../Icon';

export const ReviewSheet: React.FC = () => {
  const { t, closeSheet } = useApp();

  return (
      <>
        <div className="rv-stars" aria-hidden="true">
          {[0, 1, 2, 3, 4].map(k => (
            <svg key={k} style={{ '--k': k } as React.CSSProperties}>
              <use href="#i-star-fill" />
            </svg>
          ))}
        </div>
        <p className="rv-text">{t('reviewText')}</p>
        <div className="stack">
          <a
            className="btn"
            href={CAFE.links.review}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('writeReview')}
            <Icon name="i-ext" />
          </a>
          <button className="btn btn-plain" type="button" onClick={closeSheet}>
            {t('notNow')}
          </button>
        </div>
    </>
  );
};
