import React from 'react';
import { useApp } from '../hooks/useApp';
import { Icon } from './Icon';

export const ServicesList: React.FC = () => {
  const { t, tableNumber, openSheet } = useApp();

  return (
    <>
      <h2 className="sec-h reveal" id="secTable" style={{ '--i': 1 } as React.CSSProperties}>
        {t('table', { n: tableNumber })}
      </h2>
      <nav className="list" aria-label={t('atTable')}>
        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 2 } as React.CSSProperties}
          onClick={() => openSheet('review')}
        >
          <span className="tile">
            <Icon name="i-star" />
          </span>
          <span className="cell-text">
            <span className="cell-title">{t('review')}</span>
            <span className="cell-sub">{t('reviewSub')}</span>
          </span>
          <Icon name="i-chev" className="ico chev" />
        </button>

        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 3 } as React.CSSProperties}
          onClick={() => openSheet('menu')}
        >
          <span className="tile">
            <Icon name="i-book" />
          </span>
          <span className="cell-text">
            <span className="cell-title">{t('menu')}</span>
            <span className="cell-sub">{t('menuSub')}</span>
          </span>
          <Icon name="i-chev" className="ico chev" />
        </button>

        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 4 } as React.CSSProperties}
          onClick={() => openSheet('wifi')}
        >
          <span className="tile">
            <Icon name="i-wifi" />
          </span>
          <span className="cell-text">
            <span className="cell-title">{t('wifi')}</span>
            <span className="cell-sub">{t('wifiSub')}</span>
          </span>
          <Icon name="i-chev" className="ico chev" />
        </button>

        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 5 } as React.CSSProperties}
          onClick={() => openSheet('feedback')}
        >
          <span className="tile">
            <Icon name="i-box" />
          </span>
          <span className="cell-text">
            <span className="cell-title">{t('feedback')}</span>
            <span className="cell-sub">{t('feedbackSub')}</span>
          </span>
          <Icon name="i-chev" className="ico chev" />
        </button>

        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 6 } as React.CSSProperties}
          onClick={() => openSheet('games')}
        >
          <span className="tile">
            <Icon name="i-dice" />
          </span>
          <span className="cell-text">
            <span className="cell-title">{t('games')}</span>
            <span className="cell-sub">{t('gamesSub')}</span>
          </span>
          <Icon name="i-chev" className="ico chev" />
        </button>
      </nav>
    </>
  );
};
