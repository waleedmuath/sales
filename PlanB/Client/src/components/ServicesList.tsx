import React, { useState } from 'react';
import { useApp } from '../hooks/useApp';
import { ApiError } from '../services/api';
import { buzz } from '../utils/helpers';
import { presenceKey } from '../utils/presence';
import { Icon } from './Icon';
import { getBrand } from '../constants/cafe';

type Ask = 'waiter' | 'bill' | 'water' | 'cutlery';
const ASKS: Ask[] = ['waiter', 'bill', 'water', 'cutlery'];

export const ServicesList: React.FC = () => {
  const { t, tableNumber, openSheet, server, showToast, prefs } = useApp();
  const [asked, setAsked] = useState<Ask | null>(null);
  const branch = server.config?.branch;

  // the table's quick buttons: they reach the waiter's screen with the table number
  const ask = async (kind: Ask) => {
    buzz(8, prefs.vib);
    // a guest who is not at the table (or not signed in) is sent to confirm that first
    if (server.presence !== 'ok') { await confirmHere(); return; }
    // the bill opens the table's shared bill: the guests split it there and each asks for theirs
    if (kind === 'bill') { openSheet('bill'); return; }
    setAsked(kind);
    try {
      const r = await server.requestService(kind);
      showToast(r.already ? t('askAlready') : t(`asked_${kind}`));
    } catch (e) {
      showToast(e instanceof ApiError && e.status === 429 ? t('errTooMany') : t('errGeneric'));
    } finally {
      setTimeout(() => setAsked(null), 1500);
    }
  };

  const why = presenceKey(server.presence);
  const confirmHere = async () => {
    if (!server.signedIn) { openSheet('login'); return; }
    const p = await server.join();
    if (p === 'ok') showToast(t('pres_joined'));
    else showToast(t(`pres_${p}`, { m: server.away ?? 0 }));
  };

  return (
    <>
      <h2 className="sec-h reveal" id="secTable" style={{ '--i': 1 } as React.CSSProperties}>
        {tableNumber ? t('table', { n: tableNumber }) : branch ? (prefs.lang === 'ar' ? branch.ar : branch.en) : t('atMarouf')}
      </h2>

      {why && server.signedIn && (
        <div className="presence reveal" role="status" style={{ '--i': 1 } as React.CSSProperties}>
          <span>{t(why, { m: server.away ?? 0 })}</span>
          {server.presence !== 'blocked' && server.presence !== 'closed' && server.presence !== 'refused' && server.presence !== 'wait' && <button type="button" className="btn sm" onClick={() => { void confirmHere(); }}>{tableNumber ? t('pres_btn') : t('pres_btn_cafe')}</button>}
        </div>
      )}

      {tableNumber && (
        <div className="quick reveal" role="group" aria-label={t('quickTitle')} style={{ '--i': 1 } as React.CSSProperties}>
          {ASKS.map(k => (
            <button key={k} type="button" className={`quick-btn${asked === k ? ' on' : ''}`} disabled={!!asked} onClick={() => { void ask(k); }}>
              <span>{t(`ask_${k}`)}</span>
            </button>
          ))}
        </div>
      )}

      <nav className="list" aria-label={t('atTable')}>
        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 2 } as React.CSSProperties}
          onClick={e => openSheet('menu', {}, e.currentTarget)}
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

        {getBrand().wifi !== false && <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 4 } as React.CSSProperties}
          onClick={e => openSheet('wifi', {}, e.currentTarget)}
        >
          <span className="tile">
            <Icon name="i-wifi" />
          </span>
          <span className="cell-text">
            <span className="cell-title">{t('wifi')}</span>
            <span className="cell-sub">{branch?.wifi?.ssid || t('wifiSub')}</span>
          </span>
          <Icon name="i-chev" className="ico chev" />
        </button>}

        <button
          className="cell card reveal"
          type="button"
          style={{ '--i': 5 } as React.CSSProperties}
          onClick={e => openSheet('review', {}, e.currentTarget)}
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
          style={{ '--i': 6 } as React.CSSProperties}
          onClick={e => openSheet('feedback', {}, e.currentTarget)}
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
          style={{ '--i': 7 } as React.CSSProperties}
          onClick={e => openSheet('games', {}, e.currentTarget)}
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
