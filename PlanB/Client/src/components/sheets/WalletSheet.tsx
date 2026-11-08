import React from 'react';
import { code128Svg } from '@shared/loyalty/code128.ts';
import { useApp } from '../../hooks/useApp';
import { pad2, buzz } from '../../utils/helpers';
import { Icon } from '../Icon';

/* The card as it looks in the phone's wallet, and the links that add it: Apple Wallet and Google Wallet. */
export const WalletSheet: React.FC = () => {
  const { t, server } = useApp();
  const card = server.card;
  const stamps = card?.stamps ?? 0;
  const goal = card?.goal ?? 10;
  const member = card?.member ?? '';
  const { apple, google } = server.wallet;

  return (
    <>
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
            <b>{card?.rewards ? t('freeReady') : t('toGo', { n: Math.max(0, goal - stamps) })}</b>
          </div>
        </div>
        <div className="pass-code">
          {member && (
            <div
              dangerouslySetInnerHTML={{
                __html: code128Svg(member)
              }}
            />
          )}
          <p>
            MC {member} {pad2(stamps)}
            {pad2(goal)}
          </p>
        </div>
      </div>

      <p className="sheet-lead center">{t('walletLead')}</p>

      <div className="stack">
        {apple && (
          <a className="btn" href={apple} onClick={() => buzz(8)}>
            <Icon name="i-wallet" />
            <span>{t('addTo', { w: 'Apple Wallet' })}</span>
          </a>
        )}
        {google && (
          <a className="btn btn-tint" href={google} target="_blank" rel="noopener noreferrer" onClick={() => buzz(8)}>
            <Icon name="i-wallet" />
            <span>{t('addTo', { w: 'Google Wallet' })}</span>
          </a>
        )}
      </div>

      <p className="sec-f center">{apple || google ? t('walletNote') : t('walletOff')}</p>
    </>
  );
};
