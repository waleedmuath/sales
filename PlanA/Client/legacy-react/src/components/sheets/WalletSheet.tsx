import React from 'react';
import { useApp } from '../../hooks/useApp';
import { useLoyalty } from '../../hooks/useLoyalty';
import { buzz } from '../../utils/helpers';
import { Icon } from '../Icon';

export const WalletSheet: React.FC = () => {
  const { t, showToast } = useApp();
  const { stamps, goal, member, qr } = useLoyalty();

  const handleWalletClick = () => {
    buzz(8);
    showToast(t('walletToast') || 'Pass added to Wallet');
  };

  return (
    <div className="sheet-content-inner">
      <div
        className="pass"
        role="img"
        aria-label={t('passAria', { s: stamps, g: goal, m: member })}
      >
        <div className="pass-top">
          <span className="lc-mini" aria-hidden="true" />
          <b>{t('brand')}</b>
          <span>{t('loyalty')}</span>
        </div>
        <div className="pass-row">
          <div>
            <small>{t('passStamps')}</small>
            <b>
              {stamps}/{goal}
            </b>
          </div>
          <div>
            <small>{t('passMember')}</small>
            <b>{member}</b>
          </div>
          <div>
            <small>{t('passReward')}</small>
            <b>{t('toGo', { n: Math.max(0, goal - stamps) })}</b>
          </div>
        </div>
        <div className="pass-code">
          <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} />
          <p>{member}</p>
        </div>
      </div>

      <p className="sheet-lead center">{t('walletLead')}</p>
      <p className="sec-f center">{t('shareCard')}</p>

      <div className="stack">
        <button
          className="btn"
          type="button"
          onClick={handleWalletClick}
        >
          <Icon name="i-wallet" />
          <span>{t('addTo', { w: 'Apple Wallet' })}</span>
        </button>
        <button
          className="btn btn-tint"
          type="button"
          onClick={handleWalletClick}
        >
          <Icon name="i-wallet" />
          <span>{t('addTo', { w: 'Google Wallet' })}</span>
        </button>
      </div>

      <p className="sec-f center">{t('walletNote')}</p>
    </div>
  );
};
