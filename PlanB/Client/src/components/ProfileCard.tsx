import React, { useRef } from 'react';
import { useApp } from '../hooks/useApp';
import { Icon } from './Icon';

export const ProfileCard: React.FC = () => {
  const { t, displayName, userInitials, openProfileModal, signedIn, openSheet } = useApp();
  const cardRef = useRef<HTMLButtonElement | null>(null);

  const handleClick = () => {
    if (signedIn) openProfileModal(cardRef.current);
    else openSheet('login', {}, cardRef.current);
  };

  return (
    <div className="list pf-list reveal" style={{ '--i': 0 } as React.CSSProperties}>
      <button
        ref={cardRef}
        className="cell card cell--pf"
        type="button"
        id="profileCell"
        onClick={handleClick}
      >
        <span className="pf-av" id="pcInitials" aria-hidden="true">
          {userInitials}
        </span>
        <span className="cell-text">
          <span className="cell-title">{t('myProfile')}</span>
          <span className="cell-sub" id="pcName">
            {signedIn ? displayName : t('signInPhone')}
          </span>
        </span>
        <Icon name="i-chev" className="ico chev" />
        <span className="feats">
          <span className="feat">
            <Icon name="i-card" />
            <span>{t('featLoyalty')}</span>
          </span>
          <span className="feat">
            <Icon name="i-shield" />
            <span>{t('featAllergies')}</span>
          </span>
          <span className="feat">
            <Icon name="i-receipt" />
            <span>{t('featOrders')}</span>
          </span>
          <span className="feat">
            <Icon name="i-bell" />
            <span>{t('featPager')}</span>
          </span>
        </span>
      </button>
    </div>
  );
};
