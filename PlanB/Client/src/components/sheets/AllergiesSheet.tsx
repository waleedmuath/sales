import React, { useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { ALLERGENS, DIETS, MILKS, SWEETS } from '../../constants/cafe';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';

export const AllergiesSheet: React.FC = () => {
  const { t, L, isAr, profile, server, showToast, sheetContext, openSheet, closeSheet } = useApp();
  const [diets, setDiets] = useState<string[]>(profile.diets);
  const [filter, setFilter] = useState<'warn' | 'hide'>(profile.filter);
  const [saving, setSaving] = useState(false);
  const [allergies, setAllergies] = useState<string[]>(profile.allergies);
  const [milk, setMilk] = useState<string>(profile.milk);
  const [sweet, setSweet] = useState<string>(profile.sweet);

  const dir = isAr ? -1 : 1;

  const toggleAllergen = (id: string) => {
    setAllergies(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
    buzz(6);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await server.saveProfile({ allergies, diets, filter, milk, sweet });
    } catch {
      setSaving(false);
      showToast(t('errGeneric'));
      return;
    }
    setSaving(false);
    sfx.success();
    buzz(10);
    showToast(t('alSaved'));

    if (sheetContext.from === 'menu') {
      openSheet('menu');
    } else {
      closeSheet();
    }
  };

  const milkIndex = MILKS.findIndex(m => m.id === milk);
  const sweetIndex = SWEETS.findIndex(s => s.id === sweet);

  return (
    <>
      <p className="sheet-lead">{t('alLead')}</p>

      <div className="group">
        {ALLERGENS.map(a => {
          const checked = allergies.includes(a.id);
          return (
            <label key={a.id} className="sw-row">
              <span>{L(a)}</span>
              <input
                className="switch"
                type="checkbox"
                role="switch"
                checked={checked}
                onChange={() => toggleAllergen(a.id)}
              />
            </label>
          );
        })}
      </div>

      <h3 className="sec-h">{t('diets')}</h3>
      <div className="group">
        {DIETS.map(d => (
          <label key={d.id} className="sw-row">
            <span>{L(d)}</span>
            <input className="switch" type="checkbox" role="switch" checked={diets.includes(d.id)} onChange={() => setDiets(p => (p.includes(d.id) ? p.filter(x => x !== d.id) : [...p, d.id]))} />
          </label>
        ))}
      </div>

      <h3 className="sec-h">{t('menuFilter')}</h3>
      <div className="seg" role="radiogroup" aria-label={t('menuFilter')} style={{ '--n': 2 } as React.CSSProperties}>
        <span className="seg-ind" aria-hidden="true" style={{ transform: `translateX(${(filter === 'hide' ? 1 : 0) * 100 * dir}%)` }} />
        <button className="seg-btn" type="button" role="radio" aria-checked={filter === 'warn'} onClick={() => setFilter('warn')}>{t('filterWarn')}</button>
        <button className="seg-btn" type="button" role="radio" aria-checked={filter === 'hide'} onClick={() => setFilter('hide')}>{t('filterHide')}</button>
      </div>

      <h3 className="sec-h">{t('milk')}</h3>
      <div
        className="seg"
        role="radiogroup"
        aria-label={t('milk')}
        style={{ '--n': MILKS.length } as React.CSSProperties}
      >
        <span
          className="seg-ind"
          aria-hidden="true"
          style={{ transform: `translateX(${(milkIndex >= 0 ? milkIndex : 0) * 100 * dir}%)` }}
        />
        {MILKS.map(m => (
          <button
            key={m.id}
            className="seg-btn"
            type="button"
            role="radio"
            aria-checked={milk === m.id}
            onClick={() => {
              setMilk(m.id);
              buzz(5);
            }}
          >
            {L(m)}
          </button>
        ))}
      </div>

      <h3 className="sec-h">{t('sweetness')}</h3>
      <div
        className="seg"
        role="radiogroup"
        aria-label={t('sweetness')}
        style={{ '--n': SWEETS.length } as React.CSSProperties}
      >
        <span
          className="seg-ind"
          aria-hidden="true"
          style={{ transform: `translateX(${(sweetIndex >= 0 ? sweetIndex : 0) * 100 * dir}%)` }}
        />
        {SWEETS.map(s => (
          <button
            key={s.id}
            className="seg-btn"
            type="button"
            role="radio"
            aria-checked={sweet === s.id}
            onClick={() => {
              setSweet(s.id);
              buzz(5);
            }}
          >
            {L(s)}
          </button>
        ))}
      </div>

      <div className="stack mt">
        <button className="btn" type="button" disabled={saving} onClick={() => { void handleSave(); }}>
          {t('save')}
        </button>
      </div>
    </>
  );
};
