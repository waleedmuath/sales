import React from 'react';
import { useApp } from '../../hooks/useApp';
import { Icon } from '../Icon';

export const GamesSheet: React.FC = () => {
  const { t, openSheet } = useApp();

  return (
      <>
        <nav className="list">
          <button
            className="cell card"
            type="button"
            onClick={() => openSheet('match')}
          >
            <span className="tile">
              <Icon name="g-cup" />
            </span>
            <span className="cell-text">
              <span className="cell-title">{t('gMatch')}</span>
              <span className="cell-sub">{t('gMatchSub')}</span>
            </span>
            <Icon name="i-chev" className="ico chev" />
          </button>

          <button
            className="cell card"
            type="button"
            onClick={() => openSheet('catch')}
          >
            <span className="tile">
              <Icon name="g-bean" />
            </span>
            <span className="cell-text">
              <span className="cell-title">{t('gCatch')}</span>
              <span className="cell-sub">{t('gCatchSub')}</span>
            </span>
            <Icon name="i-chev" className="ico chev" />
          </button>

          <button
            className="cell card"
            type="button"
            onClick={() => openSheet('sudoku')}
          >
            <span className="tile">
              <Icon name="g-grid" />
            </span>
            <span className="cell-text">
              <span className="cell-title">{t('gSudoku')}</span>
              <span className="cell-sub">{t('gSudokuSub')}</span>
            </span>
            <Icon name="i-chev" className="ico chev" />
          </button>
        </nav>
    </>
  );
};
