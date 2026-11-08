import React, { useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { CAFE, ALLERGENS } from '../../constants/cafe';
import { listWords } from '../../utils/helpers';
import { Icon } from '../Icon';

export const MenuSheet: React.FC = () => {
  const { t, L, isAr, profile, openSheet } = useApp();
  const [activeTab, setActiveTab] = useState(0);

  const categories = CAFE.menu;
  const userAllergies = new Set(profile.allergies);

  const dir = isAr ? -1 : 1;

  const allergyNames = profile.allergies.map(id => {
    const a = ALLERGENS.find(x => x.id === id);
    return a ? (isAr ? a.wAr : a.wEn) : id;
  });

  const getHits = (alList: string[]) => {
    return (alList || []).filter(a => userAllergies.has(a));
  };

  return (
    <div className="sheet-content-inner">
      <div
        className="seg menu-seg"
        role="tablist"
        aria-label={t('menuSections')}
        style={{ '--n': categories.length } as React.CSSProperties}
      >
        <span
          className="seg-ind"
          aria-hidden="true"
          style={{ transform: `translateX(${activeTab * 100 * dir}%)` }}
        />
        {categories.map((c, i) => (
          <button
            key={c.id}
            className="seg-btn"
            role="tab"
            type="button"
            aria-selected={activeTab === i}
            tabIndex={activeTab === i ? 0 : -1}
            onClick={() => setActiveTab(i)}
          >
            {L(c)}
          </button>
        ))}
      </div>

      {userAllergies.size > 0 && (
        <div className="flag">
          <Icon name="i-alert" />
          <span>{t('flagging', { list: listWords(allergyNames, isAr ? 'ar' : 'en') })}</span>
          <button
            className="link-btn"
            type="button"
            onClick={() => openSheet('allergies', { from: 'menu' })}
          >
            {t('change')}
          </button>
        </div>
      )}

      <div className="group">
        <ul className="mn-list" role="tabpanel">
          {categories[activeTab].items.map((it, k) => {
            const hits = getHits(it.al);
            const hitNames = hits.map(id => {
              const a = ALLERGENS.find(x => x.id === id);
              return a ? (isAr ? a.wAr : a.wEn) : id;
            });

            return (
              <li key={it.id} className="mn-item" style={{ '--k': k } as React.CSSProperties}>
                <div className="mn-main">
                  <span className="mn-name">{L(it)}</span>
                  <span className="mn-desc">{isAr ? it.dAr : it.dEn}</span>
                  {hits.length > 0 && (
                    <span className="mn-warn">
                      <Icon name="i-alert" />
                      {t('contains', { list: listWords(hitNames, isAr ? 'ar' : 'en') })}
                    </span>
                  )}
                </div>
                <span className="mn-price">{it.price.toFixed(2)}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="sec-f">{t('menuFine')}</p>

      <a
        className="link-row"
        href={CAFE.links.menu}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('fullMenu')}
        <Icon name="i-ext" />
      </a>
    </div>
  );
};
