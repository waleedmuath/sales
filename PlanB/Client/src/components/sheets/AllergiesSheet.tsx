import React, { useMemo, useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { ALLERGENS, DIETS, MILKS, SWEETS } from '../../constants/cafe';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';

/*
  Allergies & preferences: one page that says what the guest must avoid and what they like, and shows
  what the kitchen will see on their ticket.

    allergies   each one is off, mild (warn, kitchen told) or severe (always hidden, red "severe" ticket,
                clean separate tools)
    diets       vegetarian, vegan, halal: the menu warns or hides what does not suit
    dislikes    ingredients they do not want: taken out of a dish by themselves where the recipe allows
    milk/sugar  the defaults for every drink
    note        a standing note that goes with every order ("sauce on the side")
*/

type Level = 'off' | 'mild' | 'severe';

export const AllergiesSheet: React.FC = () => {
  const { t, L, isAr, profile, server, showToast, sheetContext, openSheet, closeSheet } = useApp();
  const [allergies, setAllergies] = useState<string[]>(profile.allergies);
  const [severe, setSevere] = useState<string[]>(profile.severe.filter(a => profile.allergies.includes(a)));
  const [diets, setDiets] = useState<string[]>(profile.diets);
  const [filter, setFilter] = useState<'warn' | 'hide'>(profile.filter);
  const [dislikes, setDislikes] = useState<string[]>(profile.dislikes);
  const [milk, setMilk] = useState<string>(profile.milk);
  const [sweet, setSweet] = useState<string>(profile.sweet);
  const [note, setNote] = useState<string>(profile.note);
  const [saving, setSaving] = useState(false);

  const dir = isAr ? -1 : 1;

  // what a guest can ask to leave out: the ingredients the owner's recipes allow to be removed
  const removable = useMemo(() => {
    const ids = new Set<string>();
    for (const c of server.menu?.categories ?? []) for (const it of c.items) for (const r of it.recipe ?? []) if (r.removable && r.ing !== 'milk') ids.add(r.ing);
    return (server.menu?.ingredients ?? []).filter(i => ids.has(i.id) || dislikes.includes(i.id));
  }, [server.menu, dislikes]);

  const levelOf = (id: string): Level => (severe.includes(id) ? 'severe' : allergies.includes(id) ? 'mild' : 'off');
  const setLevel = (id: string, l: Level) => {
    setAllergies(p => (l === 'off' ? p.filter(x => x !== id) : p.includes(id) ? p : [...p, id]));
    setSevere(p => (l === 'severe' ? (p.includes(id) ? p : [...p, id]) : p.filter(x => x !== id)));
    buzz(6);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await server.saveProfile({ allergies, severe, diets, filter, dislikes, milk, sweet, note: note.trim() });
    } catch {
      setSaving(false);
      showToast(t('errGeneric'));
      return;
    }
    setSaving(false);
    sfx.success();
    buzz(10);
    showToast(t('alSaved'));
    if (sheetContext.from === 'menu') openSheet('menu');
    else closeSheet();
  };

  const name = (list: readonly { id: string; en: string; ar: string }[], id: string) => { const x = list.find(i => i.id === id); return x ? L(x) : id; };
  const ingName = (id: string) => name(server.menu?.ingredients ?? [], id);
  // the ticket preview: the same facts the kitchen and the waiter get with this guest's order
  const preview = [
    ...severe.map(a => ({ k: `s-${a}`, cls: 'sev', txt: `${t('alSevere')}: ${name(ALLERGENS, a)}` })),
    ...allergies.filter(a => !severe.includes(a)).map(a => ({ k: `m-${a}`, cls: 'mild', txt: name(ALLERGENS, a) })),
    ...diets.map(d => ({ k: `d-${d}`, cls: '', txt: name(DIETS, d) })),
    ...dislikes.map(d => ({ k: `x-${d}`, cls: '', txt: `${isAr ? 'بدون' : 'No'} ${ingName(d)}` })),
    ...(note.trim() ? [{ k: 'note', cls: 'note', txt: `✎ ${note.trim()}` }] : [])
  ];

  return (
    <>
      <div className="al-ticket" aria-live="polite">
        <span className="al-ticket-h">{t('kitchenSees')}</span>
        {preview.length
          ? <div className="al-tags">{preview.map(p => <span key={p.k} className={`al-tag ${p.cls}`}>{p.txt}</span>)}</div>
          : <span className="al-ticket-empty">{t('kitchenNothing')}</span>}
      </div>

      <h3 className="sec-h">{t('allergies')}</h3>
      <p className="sec-f" role="note">{t('allergyDisclaimer')}</p>
      <div className="group">
        {ALLERGENS.map(a => {
          const lv = levelOf(a.id);
          const idx = lv === 'off' ? 0 : lv === 'mild' ? 1 : 2;
          return (
            <div key={a.id} className={`al-row lv-${lv}`}>
              <span className="al-name">{L(a)}</span>
              <div className="seg seg--dense al-seg" role="radiogroup" aria-label={L(a)} style={{ '--n': 3 } as React.CSSProperties}>
                <span className="seg-ind" aria-hidden="true" style={{ transform: `translateX(${idx * 100 * dir}%)` }} />
                {(['off', 'mild', 'severe'] as Level[]).map(l => (
                  <button key={l} className="seg-btn" type="button" role="radio" aria-checked={lv === l} onClick={() => setLevel(a.id, l)}>
                    {t(l === 'off' ? 'alOff' : l === 'mild' ? 'alMild' : 'alSevere')}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="sec-f">{t('alHowBad')}</p>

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

      {removable.length > 0 && (
        <>
          <h3 className="sec-h">{t('dislikesTitle')}</h3>
          <div className="al-chips" role="group" aria-label={t('dislikesTitle')}>
            {removable.map(i => {
              const on = dislikes.includes(i.id);
              return (
                <button key={i.id} type="button" className={`al-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => { setDislikes(p => (on ? p.filter(x => x !== i.id) : [...p, i.id])); buzz(5); }}>
                  {on ? '✕ ' : ''}{L(i)}
                </button>
              );
            })}
          </div>
          <p className="sec-f">{t('dislikesHint')}</p>
        </>
      )}

      <h3 className="sec-h">{t('milk')}</h3>
      <div className="seg" role="radiogroup" aria-label={t('milk')} style={{ '--n': MILKS.length } as React.CSSProperties}>
        <span className="seg-ind" aria-hidden="true" style={{ transform: `translateX(${Math.max(0, MILKS.findIndex(m => m.id === milk)) * 100 * dir}%)` }} />
        {MILKS.map(m => (
          <button key={m.id} className="seg-btn" type="button" role="radio" aria-checked={milk === m.id} onClick={() => { setMilk(m.id); buzz(5); }}>{L(m)}</button>
        ))}
      </div>

      <h3 className="sec-h">{t('sweetness')}</h3>
      <div className="seg" role="radiogroup" aria-label={t('sweetness')} style={{ '--n': SWEETS.length } as React.CSSProperties}>
        <span className="seg-ind" aria-hidden="true" style={{ transform: `translateX(${Math.max(0, SWEETS.findIndex(s => s.id === sweet)) * 100 * dir}%)` }} />
        {SWEETS.map(s => (
          <button key={s.id} className="seg-btn" type="button" role="radio" aria-checked={sweet === s.id} onClick={() => { setSweet(s.id); buzz(5); }}>{L(s)}</button>
        ))}
      </div>

      <h3 className="sec-h">{t('noteTitle')}</h3>
      <div className="group">
        <input className="al-note" type="text" maxLength={140} dir="auto" value={note} placeholder={t('notePh')} onChange={e => setNote(e.target.value)} />
      </div>

      <div className="stack mt">
        <button className="btn" type="button" disabled={saving} onClick={() => { void handleSave(); }}>{t('save')}</button>
      </div>
    </>
  );
};
