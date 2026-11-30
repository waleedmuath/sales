import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { indexMenu } from '@shared/menu/logic.ts';
import { shareOf, SPLIT_MODES, MAX_PEOPLE, type BillShare, type SplitMode, type TableBill } from '@shared/bills/logic.ts';
import { useApp } from '../../hooks/useApp';
import { ApiError } from '../../services/api';
import { buzz, initials } from '../../utils/helpers';
import { sfx } from '../../utils/sfx';
import { getBrand } from '../../constants/cafe';

/*
  The table's shared bill, on every guest's phone at that table. Four friends scan the same table and
  each orders from their own phone; here they see one bill and agree how to split it:
    - each pays what they ordered,
    - equally between N people,
    - or each taps what they had (a shared plate is halved between those who tapped it).
  Then each one asks for the bill, cash or card, and the waiter's screen shows every share to collect.
*/
export const TableBillSheet: React.FC = () => {
  const { t, isAr, L, server, showToast, prefs } = useApp();
  const [bill, setBill] = useState<TableBill | null>(null);
  const [me, setMe] = useState('');
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<'cash' | 'card' | 'room'>('card');
  // a hotel guest may also put it on the room
  const methods: ('card' | 'cash' | 'room')[] = getBrand().kind === 'hotel' ? ['room', 'card', 'cash'] : ['card', 'cash'];
  const payName = (m: string) => t(m === 'card' ? 'payCard' : m === 'room' ? 'payRoom' : 'payCash');
  const [err, setErr] = useState(false);
  const currency = server.config?.settings.currency ?? '';
  // isolated, so an amount reads the same inside an Arabic sentence
  const money = (n: number) => `\u2066${`${n.toFixed(2)} ${currency}`.trim()}\u2069`;
  const menu = useMemo(() => (server.menu ? indexMenu(server.menu, server.menu.retired) : null), [server.menu]);
  const nameOf = (id: string) => { const it = menu?.items.get(id); return it ? L(it) : id; };

  const load = useCallback(async () => {
    try {
      const r = await server.loadBill();
      setBill(r.bill);
      setMe(r.me);
      setErr(false);
    } catch { setErr(true); }
  }, [server]);

  useEffect(() => {
    void load();
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, 4000);
    return () => clearInterval(id);
  }, [load]);

  const change = async (c: Parameters<typeof server.updateBill>[0]) => {
    setBusy(true);
    buzz(6, prefs.vib);
    try {
      const r = await server.updateBill(c);
      setBill(r.bill);
      setMe(r.me);
      return true;
    } catch (e) {
      showToast(e instanceof ApiError && e.status === 429 ? t('errTooMany') : t('errGeneric'));
      return false;
    } finally { setBusy(false); }
  };

  if (!bill) return <p className="sheet-lead">{err ? t('billErr') : t('billLoading')}</p>;
  if (!bill.orders) return <p className="sheet-lead">{t('billEmpty')}</p>;

  const mine = shareOf(bill, me);
  const label = (s: BillShare) => (s.member === me ? t('billMe') : s.key === 'rest' ? t('billRest') : s.key === 'staff' ? t('billStaff') : /^p\d+$/.test(s.key) ? t('billPerson', { n: s.key.slice(1) }) : s.label);
  const asked = bill.requests.find(r => r.member === me);
  const modeIdx = SPLIT_MODES.indexOf(bill.mode);
  const dir = isAr ? -1 : 1;
  const realName = (m: string) => bill.guests.find(g => g.member === m)?.name || '';
  const guestName = (m: string) => (m === me ? t('billMe') : realName(m) || t('billStaff'));

  return (
    <>
      <div className="tb-hero">
        <span className="tb-cap">{bill.mode === 'equal' ? t('billEach') : t('billYours')}</span>
        <b className="tb-amt">{money(mine?.left ?? 0)}</b>
        <span className="tb-sub">{t('billTable', { total: money(bill.total), n: bill.guests.length || 1 })}{bill.paid > 0 ? ` · ${t('billPaidSoFar', { amt: money(bill.paid) })}` : ''}</span>
      </div>

      {!!server.config?.settings.cliqAlias && (
        <p className="sec-f tb-cliq">{t('billCliq', { alias: server.config.settings.cliqAlias })}</p>
      )}
      <h3 className="sec-h">{t('billHow')}</h3>
      <div className="seg" role="radiogroup" aria-label={t('billHow')} style={{ '--n': 3 } as React.CSSProperties}>
        <span className="seg-ind" aria-hidden="true" style={{ transform: `translateX(${modeIdx * 100 * dir}%)` }} />
        {SPLIT_MODES.map((m: SplitMode) => (
          <button key={m} className="seg-btn" type="button" role="radio" aria-checked={bill.mode === m} disabled={busy} onClick={() => { void change({ mode: m }); }}>{t(`split_${m}`)}</button>
        ))}
      </div>
      <p className="sec-f">{t(`splitHint_${bill.mode}`)}</p>

      {bill.mode === 'equal' && (
        <div className="tb-people">
          <button type="button" className="round-btn" disabled={busy || bill.people <= 1} onClick={() => { void change({ people: bill.people - 1 }); }} aria-label={t('billFewer')}>−</button>
          <span>{t('billPeople', { n: bill.people })}</span>
          <button type="button" className="round-btn" disabled={busy || bill.people >= MAX_PEOPLE} onClick={() => { void change({ people: bill.people + 1 }); }} aria-label={t('billMore')}>+</button>
        </div>
      )}

      {bill.mode === 'items' && (
        <>
          <h3 className="sec-h">{t('billTap')}</h3>
          <ul className="group tb-units">
            {bill.units.map(u => {
              const on = u.claimedBy.includes(me);
              return (
                <li key={u.key}>
                  <button type="button" className={`tb-unit${on ? ' on' : ''}`} aria-pressed={on} disabled={busy} onClick={() => { void change({ claim: { unit: u.key, on: !on } }); }}>
                    <span className="tb-check" aria-hidden="true">{on ? '✓' : ''}</span>
                    <span className="tb-u-text">
                      <span className="tb-u-name">{nameOf(u.line.id)}{u.line.size ? ` · ${u.line.size}` : ''}</span>
                      <span className="tb-u-by">{t('billOrderedBy', { name: guestName(u.by) })}</span>
                    </span>
                    <span className="tb-who">{u.claimedBy.map(m => <i key={m} className={m === me ? 'me' : ''} title={guestName(m)}>{initials(realName(m) || guestName(m))}</i>)}</span>
                    <span className="tb-u-amt">{money(u.claimedBy.length > 1 && on ? u.amount / u.claimedBy.length : u.amount)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <h3 className="sec-h">{t('billShares')}</h3>
      <ul className="group tb-shares">
        {bill.shares.map(s => (
          <li key={s.key} className={`${s === mine ? 'mine' : ''}${s.left <= 0 ? ' paid' : ''}`}>
            <span className="tb-av">{s.key.startsWith('m:') ? initials(s.member ? realName(s.member) || s.label : s.label) : s.key === 'rest' ? '?' : s.key.replace('p', '')}</span>
            <span className="tb-s-name">{label(s)}{bill.mode !== 'equal' && s.count > 0 ? <small> · {t('billItems', { n: s.count })}</small> : null}</span>
            <span className="tb-s-amt">{s.left <= 0 ? `✓ ${t('billPaid')}` : money(s.left)}</span>
          </li>
        ))}
      </ul>

      <h3 className="sec-h">{t('billPayHow')}</h3>
      <div className="seg" role="radiogroup" aria-label={t('billPayHow')} style={{ '--n': methods.length } as React.CSSProperties}>
        <span className="seg-ind" aria-hidden="true" style={{ transform: `translateX(${Math.max(0, methods.indexOf(method)) * 100 * dir}%)` }} />
        {methods.map(m => <button key={m} className="seg-btn" type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}>{payName(m)}</button>)}
      </div>

      <div className="stack mt">
        <button className={`btn${asked ? ' is-done' : ''}`} type="button" disabled={busy || (mine?.left ?? 0) <= 0}
          onClick={async () => { if (await change({ request: method })) { sfx.success(); showToast(t('billAsked')); } }}>
          {asked ? t('billAskedBtn', { how: payName(asked.method) }) : t('billAsk', { amt: money(mine?.left ?? 0) })}
        </button>
      </div>
    </>
  );
};
