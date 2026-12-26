import React from 'react';
import { useApp } from '../hooks/useApp';
import { itemLabel, euro } from './menu/model';
import { buzz } from '../utils/helpers';

/**
 * A phone that joined this table after you ordered: "New order at your table: 2 latte, pizza. Is it yours?"
 * One "yes" seats that phone (its next orders are not asked about); "no" cancels the order before the
 * kitchen sees it. With no answer the cashier decides after two minutes.
 */
export const TableAsk: React.FC = () => {
  const { t, server, prefs } = useApp();
  const ar = prefs.lang === 'ar';
  const ask = server.asks[0];
  if (!ask) return null;
  const answer = (yes: boolean) => { buzz(8, prefs.vib); void server.vouch(ask.id, yes); };
  return (
    <div className="tq" role="alertdialog" aria-modal="true" aria-labelledby="tq-h">
      <div className="tq-card">
        <p className="tq-kicker">{t('ask_title')}</p>
        <h2 id="tq-h" className="tq-h">{t('ask_q')}</h2>
        <p className="tq-from">{ask.name ? t('ask_from', { name: ask.name }) : t('ask_someone')}</p>
        <ul className="tq-lines">
          {ask.lines.map((l, i) => (
            <li key={i}><b dir="ltr">{l.qty}×</b> <span dir="auto">{itemLabel(server.menu, l.id, ar)}{l.size && l.size !== 'M' ? ` (${l.size})` : ''}</span></li>
          ))}
        </ul>
        <p className="tq-total"><span>{ar ? 'المجموع' : 'Total'}</span><b dir="ltr">{euro(ask.total)}</b></p>
        <div className="tq-btns">
          <button type="button" className="tq-btn yes" onClick={() => answer(true)}>{t('ask_yes')}</button>
          <button type="button" className="tq-btn no" onClick={() => answer(false)}>{t('ask_no')}</button>
        </div>
      </div>
    </div>
  );
};
