import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../hooks/useApp';
import { code128Svg } from '@shared/loyalty/code128.ts';
import { getBrand, THEMES, ALLERGENS, DIETS, MILKS, SWEETS } from '../constants/cafe';
import { sfx } from '../utils/sfx';
import { buzz, pad2, countWord, joinList } from '../utils/helpers';
import { itemLabel, money } from './menu/model';
import { Icon } from './Icon';

export const ProfileModal: React.FC = () => {
  const {
    profileModalOpen,
    profileModalClosing,
    profileOrigin,
    closeProfileModal,
    displayName,
    userInitials,
    t,
    L,
    isAr,
    prefs,
    setTheme,
    setLang,
    setSound,
    setVib,
    profile,
    openSheet,
    pagerStatus,
    activeOrder,
    server,
    showToast,
    activeSheet
  } = useApp();

  const [cardFlipped, setCardFlipped] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [openOrderIdx, setOpenOrderIdx] = useState<number | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const viewRef = useRef<HTMLElement | null>(null);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const { loadHistory } = server;
  useEffect(() => { if (profileModalOpen) void loadHistory(); }, [profileModalOpen, loadHistory]);

  // every visit starts fresh: top of the page, card face up, orders folded
  if (profileModalOpen !== wasOpen) {
    setWasOpen(profileModalOpen);
    setScrolled(false);
    setCardFlipped(false);
    setOpenOrderIdx(null);
  }

  /* mounts as a dot at the tapped card; `open` is added once that dot is laid out so the circle grows.
     React drops the class again when className turns into "view closing" */
  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!profileModalOpen || profileModalClosing || !el) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.getBoundingClientRect();
    el.classList.add('open');
    const id = window.setTimeout(() => backRef.current?.focus({ preventScroll: true }), 80);
    return () => clearTimeout(id);
  }, [profileModalOpen, profileModalClosing]);

  useEffect(() => {
    if (!profileModalClosing) return;
    const o = openerRef.current;
    openerRef.current = null;
    if (o && o.isConnected) {
      try { o.focus({ preventScroll: true }); } catch {}
    }
  }, [profileModalClosing]);

  if (!profileModalOpen) return null;


  const sheetOnTop = activeSheet !== null && activeSheet !== 'menu';

  const card = server.card;
  const quick = !!server.customer?.quick;
  const stamps = card?.stamps ?? 0;
  const goal = card?.goal ?? 10;
  const member = card?.member ?? '';
  const since = card ? new Date(card.since).getFullYear() : '';
  const rewards = card?.rewards ?? 0;
  const dir = isAr ? -1 : 1;

  const handleCardFlip = () => {
    setCardFlipped(prev => !prev);
    sfx.flip();
    buzz(10);
  };

  const stampsLeft = Math.max(0, goal - stamps);
  const stampsNote = () => {
    if (rewards > 0) return <b>{t('rewardReady')}</b>;
    if (!stampsLeft) {
      return (
        <span
          dangerouslySetInnerHTML={{
            __html: t('nextFree')
          }}
        />
      );
    }
    const w = countWord(
      stampsLeft,
      '1 more stamp',
      '{n} more stamps',
      ['ختم واحد', 'ختمان', '{n} أختام', '{n} ختماً'],
      isAr ? 'ar' : 'en'
    );
    return isAr ? (
      <>
        <b>باقي {w}</b> ويصبح مشروبك القادم علينا.
      </>
    ) : (
      <>
        <b>{w}</b> and your next drink is on us.
      </>
    );
  };

  const allergyNames = profile.allergies.length
    ? joinList(
      profile.allergies.map(id => {
        const a = ALLERGENS.find(x => x.id === id);
        return a ? L(a) : id;
      }),
      isAr ? 'ar' : 'en'
    )
    : t('none');

  const selectedMilk = MILKS.find(m => m.id === profile.milk);
  const selectedSweet = SWEETS.find(s => s.id === profile.sweet);

  const themeIdx = THEMES.indexOf(prefs.theme as typeof THEMES[number]);
  const langIdx = prefs.lang === 'ar' ? 1 : 0;

  return (
    <section
      ref={viewRef}
      className={`view${profileModalClosing ? ' closing' : ''}`}
      id="profile"
      role="dialog"
      aria-modal="true"
      aria-label={t('myProfile')}
      inert={sheetOnTop}
      onScroll={e => {
        const s = e.currentTarget.scrollTop > 70;
        if (s !== scrolled) setScrolled(s);
      }}
      style={{
        '--ox': `${profileOrigin.x.toFixed(1)}px`,
        '--oy': `${profileOrigin.y.toFixed(1)}px`,
        '--or': `${profileOrigin.r}px`
      } as React.CSSProperties}
    >
      <header className={`nav${scrolled ? ' scrolled' : ''}`} id="pfNav">
        <div className="nav-in">
          <button
            className="nav-btn nav-back"
            type="button"
            id="pfBack"
            ref={backRef}
            onClick={closeProfileModal}
          >
            <Icon name="i-back" />
            <span>{t('back')}</span>
          </button>
          <span className="nav-title">{t('myProfile')}</span>
          <button
            className="nav-btn nav-edit"
            type="button"
            id="pfEdit"
            onClick={e => openSheet('editProfile', {}, e.currentTarget)}
          >
            {t('edit')}
          </button>
        </div>
      </header>

      <div className="view-inner" id="pfBody">
        <div className="pf-head">
          <span className="pf-av pf-av--lg" aria-hidden="true">
            {userInitials}
          </span>
          <h2 className="pf-name">{displayName}</h2>
          {!quick && <p className="pf-meta">{t('memberMeta', { m: member, s: since })}</p>}
        </div>

        {/* Loyalty Section: a guest who ordered without a number has no card */}
        {!quick && <>
        <h3 className="sec-h">{t('loyalty')}</h3>
        <div
          className={`lc ${cardFlipped ? 'flipped' : ''}`}
          id="lc"
          role="button"
          tabIndex={0}
          aria-label={t('cardAria', { s: stamps, g: goal })}
          onClick={handleCardFlip}
        >
          <div className="lc-inner">
            <div className="lc-face lc-front">
              <span className="lc-water" aria-hidden="true" />
              <div className="lc-top">
                <div className="lc-brand">
                  <span className="lc-mini" aria-hidden="true" />
                  <div>
                    <b>{t('brand')}</b>
                    <small>{t('loyaltyCard')}</small>
                  </div>
                </div>
                <div className="lc-count">
                  <b>{pad2(stamps)}</b>
                  <span>/{goal}</span>
                </div>
              </div>
              <div className="lc-stamps" aria-hidden="true">
                {Array.from({ length: goal }, (_, idx) => {
                  const k = idx + 1;
                  if (k <= stamps) {
                    return (
                      <span key={k} className="st on" style={{ '--k': k } as React.CSSProperties}>
                        <Icon name="bean" className="ico bean" />
                      </span>
                    );
                  }
                  if (k === goal) {
                    return (
                      <span key={k} className="st free">
                        {t('free')}
                      </span>
                    );
                  }
                  return (
                    <span key={k} className="st">
                      {k}
                    </span>
                  );
                })}
              </div>
              <div className="lc-bottom">
                <span>{t('memberNo', { m: member })}</span>
                <span>{(prefs.lang === 'ar' ? getBrand().loyaltyAr : getBrand().loyaltyEn) || t('everyNth', { g: goal })}</span>
              </div>
            </div>

            <div className="lc-face lc-back" aria-hidden="true">
              <div className="lc-top">
                <div className="lc-brand">
                  <span className="lc-mini" aria-hidden="true" />
                  <div>
                    <b>{t('brand')}</b>
                    <small>{t('scanAt')}</small>
                  </div>
                </div>
                <div className="lc-count">
                  <b>{pad2(stamps)}</b>
                  <span>/{goal}</span>
                </div>
              </div>
              <div className="lc-label">
                {member && (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: code128Svg(member)
                    }}
                  />
                )}
                <div className="lc-code">
                  MC {member} {pad2(stamps)}
                  {pad2(goal)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="lc-note">{stampsNote()}</p>

        <div className="lc-actions">
          <button
            className="btn"
            type="button"
            id="lcWallet"
            onClick={() => {
              buzz(8);
              openSheet('wallet');
            }}
          >
            <Icon name="i-wallet" />
            <span>{t('addWallet')}</span>
          </button>
          <button
            className="btn btn-tint"
            type="button"
            id="lcFlip"
            onClick={handleCardFlip}
          >
            <Icon name="i-barcode" />
            <span>{cardFlipped ? t('showStamps') : t('showCode')}</span>
          </button>
        </div>
        </>}

        {/* Pager Section */}
        <h3 className="sec-h">{t('pager')}</h3>
        <div id="pager">
          {pagerStatus === 'done' ? (
            <div className="pg-empty">
              <Icon name="i-bell" />
              <span>{t('noOrder')}</span>
              <button
                className="link-btn"
                type="button"
                id="pgMenu"
                onClick={() => openSheet('menu')}
              >
                {t('orderNow')}
              </button>
            </div>
          ) : (
            <div className={`pager is-${pagerStatus}`}>
              <div className="pg-top">
                <div className="pg-buzz" aria-hidden="true">
                  <span className="pg-ring" />
                  <span className="pg-ring r2" />
                  <span className="pg-core">
                    <Icon name="i-bell" />
                  </span>
                </div>
                <div className="pg-text" role="status" aria-live="polite">
                  {activeOrder && <small className="pg-no">{t('orderNo', { n: activeOrder.no })}</small>}
                  <b className="pg-status">
                    {activeOrder?.held
                      ? t('stHeld')
                      : pagerStatus === 'received'
                      ? t('stReceived')
                      : pagerStatus === 'preparing'
                        ? t('stPreparing')
                        : t('stReady')}
                  </b>
                  <span className="pg-sub">
                    {activeOrder?.held
                      ? t('subHeld')
                      : pagerStatus === 'received'
                      ? t('subReceived')
                      : pagerStatus === 'preparing'
                        ? t('subPreparing')
                        : t('subReady')}
                  </span>
                  {activeOrder && activeOrder.eta !== null && pagerStatus !== 'ready' && <span className="pg-sub">{t('eta', { n: activeOrder.eta })}</span>}
                </div>
              </div>
              <div className="pg-bar" aria-hidden="true">
                <i
                  style={{
                    width:
                      pagerStatus === 'received'
                        ? '22%'
                        : pagerStatus === 'preparing'
                          ? '62%'
                          : '100%'
                  }}
                />
              </div>
              <div className="pg-lbl" aria-hidden="true">
                <span className={pagerStatus === 'received' || pagerStatus === 'preparing' || pagerStatus === 'ready' ? 'on' : ''}>
                  {t('stepReceived')}
                </span>
                <span className={pagerStatus === 'preparing' || pagerStatus === 'ready' ? 'on' : ''}>
                  {t('stepPreparing')}
                </span>
                <span className={pagerStatus === 'ready' ? 'on' : ''}>
                  {t('stepReady')}
                </span>
              </div>
              {activeOrder && (
                <p className="pg-pay" role="status">
                  {activeOrder.paid ? t('payPaid') : activeOrder.table === 'counter' ? t('payAtCounter') : t('payWaiter', { n: activeOrder.table })}
                </p>
              )}
              {activeOrder && pagerStatus === 'received' && !activeOrder.paid && (
                <button className="btn btn-plain" type="button" id="pgCancel" onClick={() => { void server.cancelOrder(activeOrder.id).then(() => showToast(t('orderCancelled')), () => showToast(t('errGeneric'))); }}>
                  <span>{t('cancelOrder')}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Allergies & Preferences Section */}
        <div className="sec-row">
          <h3 className="sec-h">{t('allergiesPrefs')}</h3>
          <button
            className="link-btn"
            type="button"
            id="pfAl"
            onClick={() => openSheet('allergies')}
          >
            {t('edit')}
          </button>
        </div>
        <div className="group">
          <div className="kv">
            <span>{t('allergies')}</span>
            <span className="kv-v">{allergyNames}</span>
          </div>
          <div className="kv">
            <span>{t('diets')}</span>
            <span className="kv-v">{profile.diets.length ? joinList(profile.diets.map(id => L(DIETS.find(d => d.id === id))), isAr ? 'ar' : 'en') : t('none')}</span>
          </div>
          <div className="kv">
            <span>{t('menuFilter')}</span>
            <span className="kv-v">{profile.filter === 'hide' ? t('filterHide') : t('filterWarn')}</span>
          </div>
          <div className="kv">
            <span>{t('milk')}</span>
            <span className="kv-v">{L(selectedMilk)}</span>
          </div>
          <div className="kv">
            <span>{t('sweetness')}</span>
            <span className="kv-v">{L(selectedSweet)}</span>
          </div>
        </div>
        <p className="sec-f">{t('allergyNote')}</p>

        {/* Order History Section */}
        <h3 className="sec-h">{t('orderHistory')}</h3>
        <div className="group">
          {server.history.length === 0 && <p className="sec-f">{t('noHistory')}</p>}
          {server.history.slice(0, 20).map((o, i) => {
            const isOpen = openOrderIdx === i;
            const items = o.lines.map(l => ({ name: itemLabel(server.menu, l.id, isAr), price: l.price, q: l.qty }));
            const summary = items.map(item => (item.q > 1 ? `${item.name} ×${item.q}` : item.name)).join(', ');
            const d = new Date(o.ts);
            const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(o.ts).setHours(0, 0, 0, 0)) / 86_400_000);
            const day = days === 0 ? t('today') : days === 1 ? t('yesterday') : d.toLocaleDateString(isAr ? 'ar' : 'en-GB', { day: 'numeric', month: 'short' });
            const time = `${d.getHours()}:${pad2(d.getMinutes())}`;

            return (
              <div key={o.id} className={`order ${isOpen ? 'open' : ''}`}>
                <button
                  className="order-h"
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    setOpenOrderIdx(isOpen ? null : i);
                    buzz(5);
                  }}
                >
                  <span className="order-t">
                    <b>{t('dayTime', { d: day, t: time })}</b>
                    <small>{o.cancelled ? `${t('cancelledOrder')} · ` : ''}{summary}</small>
                  </span>
                  <span className="order-r">
                    <b>{o.total.toFixed(2)}</b>
                    {!o.cancelled && <small>{t('plusStamp')}</small>}
                  </span>
                  <Icon name="i-chev-down" className="ico chev-d" />
                </button>
                <div className="order-d">
                  <div className="order-in">
                    {items.map((it, idx) => (
                      <div key={idx} className="li">
                        <span>
                          {it.name}
                          {it.q > 1 && <em dir="ltr"> ×{it.q}</em>}
                        </span>
                        <span>{(it.price * it.q).toFixed(2)}</span>
                      </div>
                    ))}
                    {o.discount ? <div className="li"><span>{t('rewardLine')}</span><span>−{o.discount.toFixed(2)}</span></div> : null}
                    <div className="li li-t">
                      <span>{t('total')}</span>
                      <span>{money(server.config, o.total)}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Settings Section */}
        <h3 className="sec-h">{t('settings')}</h3>
        <div className="group">
          <div className="set-row">
            <span>{t('appearance')}</span>
            <div
              className="seg"
              role="radiogroup"
              aria-label={t('appearance')}
              style={{ '--n': THEMES.length } as React.CSSProperties}
            >
              <span
                className="seg-ind"
                aria-hidden="true"
                style={{ transform: `translateX(${themeIdx * 100 * dir}%)` }}
              />
              {THEMES.map(th => (
                <button
                  key={th}
                  className="seg-btn"
                  type="button"
                  role="radio"
                  aria-checked={prefs.theme === th}
                  onClick={e => setTheme(th, e.currentTarget)}
                >
                  {t('theme' + th[0].toUpperCase() + th.slice(1))}
                </button>
              ))}
            </div>
          </div>

          <div className="set-row">
            <span>{t('language')}</span>
            <div
              className="seg"
              role="radiogroup"
              aria-label={t('language')}
              style={{ '--n': 2 } as React.CSSProperties}
            >
              <span
                className="seg-ind"
                aria-hidden="true"
                style={{ transform: `translateX(${langIdx * 100 * dir}%)` }}
              />
              <button
                className="seg-btn"
                type="button"
                role="radio"
                aria-checked={prefs.lang === 'en'}
                onClick={() => setLang('en')}
              >
                English
              </button>
              <button
                className="seg-btn"
                type="button"
                role="radio"
                aria-checked={prefs.lang === 'ar'}
                onClick={() => setLang('ar')}
              >
                العربية
              </button>
            </div>
          </div>

          <label className="sw-row">
            <span>{t('sounds')}</span>
            <input
              className="switch"
              type="checkbox"
              role="switch"
              checked={prefs.sound}
              onChange={e => setSound(e.target.checked)}
            />
          </label>

          <label className="sw-row">
            <span>{t('vibration')}</span>
            <input
              className="switch"
              type="checkbox"
              role="switch"
              checked={prefs.vib}
              onChange={e => setVib(e.target.checked)}
            />
          </label>
        </div>

        <div className="stack mt">
          <button className="btn btn-plain" type="button" onClick={() => { void server.signOut(); closeProfileModal(); showToast(t('signedOut')); }}>{t('signOut')}</button>
          {confirmDelete
            ? <>
                <p className="sec-f" role="alert">{t('deleteConfirm')}</p>
                <button className="btn btn-plain danger" type="button" onClick={() => { void server.deleteAccount().then(() => { closeProfileModal(); showToast(t('accountDeleted')); }).catch(() => showToast(t('errOffline'))); }}>{t('deleteYes')}</button>
              </>
            : <button className="btn btn-plain" type="button" onClick={() => setConfirmDelete(true)}>{t('deleteAccount')}</button>}
        </div>
        <p className="sample">{t('phoneOnFile', { p: profile.phone })}</p>
      </div>
    </section>
  );
};
