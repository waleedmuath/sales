import React, { useState } from 'react';
import { useApp } from '../hooks/useApp';
import { useLoyalty } from '../hooks/useLoyalty';
import { CAFE, THEMES, ALLERGENS, MILKS, SWEETS, ORDERS, MENU_ITEMS_MAP } from '../constants/cafe';
import { sfx } from '../utils/sfx';
import { buzz, pad2, countWord, joinList } from '../utils/helpers';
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
    restartDemoOrder,
    markOrderCollected,
    showToast
  } = useApp();

  const loyalty = useLoyalty();
  const [cardFlipped, setCardFlipped] = useState(false);
  const [openOrderIdx, setOpenOrderIdx] = useState<number | null>(null);

  if (!profileModalOpen) return null;

  const { stamps, goal, member, qr } = loyalty;
  const { since } = CAFE.loyalty;
  const dir = isAr ? -1 : 1;

  const handleCardFlip = () => {
    setCardFlipped(prev => !prev);
    sfx.flip();
    buzz(10);
  };

  const stampsLeft = Math.max(0, goal - stamps);
  const stampsNote = () => {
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
      className={`view open ${profileModalClosing ? 'closing' : ''}`}
      id="profile"
      role="dialog"
      aria-modal="true"
      aria-label={t('myProfile')}
      style={{
        '--ox': `${profileOrigin.x.toFixed(1)}px`,
        '--oy': `${profileOrigin.y.toFixed(1)}px`,
        '--or': `${profileOrigin.r}px`
      } as React.CSSProperties}
    >
      <header className="nav" id="pfNav">
        <div className="nav-in">
          <button
            className="nav-btn nav-back"
            type="button"
            id="pfBack"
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
            onClick={() => openSheet('editProfile')}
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
          <p className="pf-meta">{t('memberMeta', { m: member, s: since })}</p>
        </div>

        {/* Loyalty Section */}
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
                <span>{t('everyNth', { g: goal })}</span>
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
                <div className="qr" dangerouslySetInnerHTML={{ __html: qr }} />
                <div className="lc-code">{member}</div>
              </div>
            </div>
          </div>
        </div>

        <p className="lc-note">{stampsNote()}</p>
        <p className="sec-f center">{t('shareCard')}</p>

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
                id="pgDemo"
                onClick={restartDemoOrder}
              >
                {t('demoOrder')}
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
                  <b className="pg-status">
                    {pagerStatus === 'received'
                      ? t('stReceived')
                      : pagerStatus === 'preparing'
                        ? t('stPreparing')
                        : t('stReady')}
                  </b>
                  <span className="pg-sub">
                    {pagerStatus === 'received'
                      ? t('subReceived')
                      : pagerStatus === 'preparing'
                        ? t('subPreparing')
                        : t('subReady')}
                  </span>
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
              {pagerStatus === 'ready' && (
                <button
                  className="btn"
                  type="button"
                  id="pgDone"
                  onClick={() => {
                    markOrderCollected();
                    showToast(t('enjoy'));
                  }}
                >
                  <Icon name="i-check" />
                  <span>{t('collected')}</span>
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
          {ORDERS.map((o, i) => {
            const isOpen = openOrderIdx === i;
            const items = o.items.map(([id, q]) => {
              const it = MENU_ITEMS_MAP[id];
              return {
                name: it ? L(it) : id,
                price: it ? it.price : 0,
                q
              };
            });
            const total = items.reduce((sum, item) => sum + item.price * item.q, 0);
            const summary = items.map(item => (item.q > 1 ? `${item.name} ×${item.q}` : item.name)).join(', ');
            const day = o.ago === 0 ? t('today') : o.ago === 1 ? t('yesterday') : `${o.ago}d ago`;
            const time = `${o.h}:${pad2(o.m)}`;

            return (
              <div key={i} className={`order ${isOpen ? 'open' : ''}`}>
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
                    <small>{summary}</small>
                  </span>
                  <span className="order-r">
                    <b>{total.toFixed(2)}</b>
                    <small>{t('plusStamp')}</small>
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
                    <div className="li li-t">
                      <span>{t('total')}</span>
                      <span>
                        {total.toFixed(2)} {t('jod')}
                      </span>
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

        <p className="sample">{t('sample')}</p>
      </div>
    </section>
  );
};
