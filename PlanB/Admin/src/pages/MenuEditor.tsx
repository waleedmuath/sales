import { useEffect, useState } from 'react'
import { shrinkImage } from '../lib/shrink'
import { ALLERGENS, DIETS } from '@shared/menu/catalog.ts'
import { DRINK_SIZES } from '@shared/menu/seed.ts'
import type { MenuCategory, MenuData, MenuItem, RecipeLine } from '@shared/menu/types.ts'
import { UNITS, type Ingredient } from '@shared/inventory/types.ts'
import { Badge, Card, PageHead, Seg } from '../components/ui'
import { Model3DEditor } from '../components/Model3DEditor'
import { api, ApiError } from '../lib/api'
import { useStore } from '../store/context'
import { menuCsv, mergeSheet, parseCsv, readSheet, type SheetProblem } from '@shared/menu/sheet.ts'
import { readXlsx } from '../lib/xlsx'

type Tab = 'menu' | 'ingredients'

const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)
const num = (v: string) => (v === '' ? 0 : Number(v))

/**
 * The menu of every branch: categories (which station makes them), items (prices, allergens and what
 * they may carry, diets, pictures, cup sizes, milk), and what each serving is made of. The recipe is
 * what the guest can change ("no onion", "extra cheese") and what the stock follows. Branches only mark
 * what ran out (Staff → Menu).
 */
export function MenuEditor() {
  const { t, lang, toast, money } = useStore()
  const [tab, setTab] = useState<Tab>('menu')
  const [menu, setMenu] = useState<MenuData | null>(null)
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState<{ text: string; problems: SheetProblem[] } | null>(null)
  const L = (x: { ar: string; en: string }) => (lang === 'ar' ? x.ar : x.en)

  useEffect(() => {
    void api<MenuData & { ingredients: Ingredient[] }>('/api/admin/menu').then(r => {
      setMenu({ categories: r.categories, stations: r.stations })
      setIngredients(r.ingredients)
    }).catch(() => toast(t('loadFailed')))
  }, [t, toast])

  if (!menu) return <p className="mute">{t('loading')}</p>

  const edit = (fn: (m: MenuData) => MenuData) => { setMenu(m => (m ? fn(structuredClone(m)) : m)); setDirty(true) }
  const editItem = (catId: string, itemId: string, fn: (it: MenuItem) => void) =>
    edit(m => { const it = m.categories.find(c => c.id === catId)?.items.find(i => i.id === itemId); if (it) fn(it); return m })
  const editCat = (catId: string, fn: (c: MenuCategory) => void) => edit(m => { const c = m.categories.find(x => x.id === catId); if (c) fn(c); return m })

  const saveMenu = async () => {
    setBusy(true)
    try { await api('/api/admin/menu', { method: 'PUT', body: menu }); setDirty(false); toast(t('menuSaved')) } catch (e) { toast(e instanceof ApiError && e.status === 400 ? t('menuInvalid') : t('saveFailed')) } finally { setBusy(false) }
  }
  const saveIngredients = async () => {
    setBusy(true)
    try { setIngredients((await api<{ ingredients: Ingredient[] }>('/api/admin/ingredients', { method: 'PUT', body: { ingredients } })).ingredients); toast(t('saved')) } catch (e) { toast(e instanceof ApiError && typeof e.body.id === 'string' ? `${t('saveFailed')}: ${e.body.id}` : t('saveFailed')) } finally { setBusy(false) }
  }

  const upload = async (catId: string, itemId: string, picked: File) => {
    try {
      const file = await shrinkImage(picked)
      const r = await api<{ src: string }>(`/api/admin/media?name=${encodeURIComponent(file.name)}`, { raw: file, type: file.type })
      const img = new Image()
      img.onload = () => editItem(catId, itemId, it => { it.image = r.src; it.w = img.naturalWidth; it.h = img.naturalHeight })
      img.src = r.src
    } catch { toast(t('saveFailed')) }
  }

  /** The menu as a CSV that Excel opens (Arabic headers when the console is in Arabic). */
  const downloadSheet = () => {
    const url = URL.createObjectURL(new Blob([menuCsv(menu, lang)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `menu-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const importSheet = async (file: File) => {
    try {
      const table = /\.xlsx$/i.test(file.name) ? readXlsx(await file.arrayBuffer()) : parseCsv(await file.text())
      const { rows, problems, missing } = readSheet(table)
      if (missing.length) { setSheet({ text: t('sheetMissing', { cols: missing.map(f => f === 'ar' ? t('nameAr') : t('price')).join('، ') }), problems: [] }); return }
      const r = mergeSheet(menu, rows, { ar: 'أصناف جديدة', en: 'New items' })
      edit(() => r.menu)
      setSheet({ text: t('sheetDone', { a: r.added, u: r.updated, c: r.categories }), problems })
    } catch {
      setSheet({ text: t('sheetBad'), problems: [] })
    }
  }

  const ingName = (id: string) => (id === 'milk' ? t('guestMilk') : L(ingredients.find(i => i.id === id) ?? { ar: id, en: id }))

  return (
    <>
      <PageHead title={t('nav_menu')} />
      <Seg<Tab> value={tab} onChange={setTab} options={[{ id: 'menu', label: t('menuItems') }, { id: 'ingredients', label: t('ingredients') }]} />

      {tab === 'menu' && (
        <>
          <p className="mute small">{t('menuHint')}</p>
          <Card title={t('sheetTitle')}>
            <p className="mute small">{t('sheetHint')}</p>
            <div className="row-gap">
              <button className="btn sm" type="button" onClick={downloadSheet}>{t('sheetDownload')}</button>
              <label className="btn sm">{t('sheetImport')}<input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void importSheet(f); e.target.value = '' }} /></label>
            </div>
            {sheet && (
              <div className="sheet-result" role="status">
                <p>{sheet.text}</p>
                {sheet.problems.length > 0 && (
                  <ul className="mute small">
                    {sheet.problems.slice(0, 20).map((p, n) => (
                      <li key={n}>{t('sheetLine', { n: p.line })}: {p.problem === 'no name' ? t('sheetNoName') : p.problem === 'bad price' ? t('sheetBadPrice', { v: p.value ?? '' }) : t('sheetBadAllergen', { v: p.value ?? '' })}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Card>
          <Card title={t('stations')}>
            <ul className="br-list">
              {menu.stations.map((s, n) => (
                <li key={n}>
                  <input className="input" dir="ltr" value={s.id} onChange={e => edit(m => { m.stations[n].id = slug(e.target.value); return m })} />
                  <input className="input" value={s.ar} placeholder="عربي" onChange={e => edit(m => { m.stations[n].ar = e.target.value; return m })} />
                  <input className="input" dir="ltr" value={s.en} placeholder="English" onChange={e => edit(m => { m.stations[n].en = e.target.value; return m })} />
                  {menu.stations.length > 1 && <button className="btn sm" type="button" onClick={() => edit(m => { m.stations.splice(n, 1); return m })}>{t('remove')}</button>}
                </li>
              ))}
            </ul>
            <button className="btn sm" type="button" onClick={() => edit(m => { m.stations.push({ id: `station${m.stations.length + 1}`, ar: '', en: '' }); return m })}>{t('addStation')}</button>
          </Card>

          {menu.categories.map(c => (
            <Card key={c.id} title={L(c)} action={<span className="row-gap">
              {/* the guest's menu shows the sections in this order, each as a chip to tap */}
              <button className="btn sm" type="button" aria-label={t('moveUp')} disabled={menu.categories[0].id === c.id} onClick={() => edit(m => { const i = m.categories.findIndex(x => x.id === c.id); if (i > 0) [m.categories[i - 1], m.categories[i]] = [m.categories[i], m.categories[i - 1]]; return m })}>↑</button>
              <button className="btn sm" type="button" aria-label={t('moveDown')} disabled={menu.categories[menu.categories.length - 1].id === c.id} onClick={() => edit(m => { const i = m.categories.findIndex(x => x.id === c.id); if (i >= 0 && i < m.categories.length - 1) [m.categories[i + 1], m.categories[i]] = [m.categories[i], m.categories[i + 1]]; return m })}>↓</button>
              <Badge tone="mute">{c.items.length}</Badge></span>}>
              <div className="form-grid">
                <label className="field"><span>{t('nameAr')}</span><input className="input" value={c.ar} onChange={e => editCat(c.id, x => { x.ar = e.target.value })} /></label>
                <label className="field"><span>{t('nameEn')}</span><input className="input" dir="ltr" value={c.en} onChange={e => editCat(c.id, x => { x.en = e.target.value })} /></label>
                <label className="field"><span>{t('catKind')}</span>
                  <select className="select" value={c.kind} onChange={e => editCat(c.id, x => { x.kind = e.target.value as 'drink' | 'food' })}><option value="drink">{t('kindDrink')}</option><option value="food">{t('kindFood')}</option></select>
                </label>
                <label className="field"><span>{t('station')}</span>
                  <select className="select" value={c.station} onChange={e => editCat(c.id, x => { x.station = e.target.value })}>{menu.stations.map(s => <option key={s.id} value={s.id}>{L(s)}</option>)}</select>
                </label>
              </div>
              <ul className="menu-items">
                {c.items.map(it => (
                  <li key={it.id} className={open === it.id ? 'open' : ''}>
                    <button className="menu-row" type="button" onClick={() => setOpen(open === it.id ? null : it.id)}>
                      {it.image ? <img src={it.image} alt="" /> : <span className="ph" />}
                      <b>{L(it)}</b>
                      {it.model3d && <Badge tone="ok">3D</Badge>}
                      <span className="mute small">{it.id}</span>
                      <span>{money(it.price)}</span>
                      {!it.recipe?.length && <Badge tone="warn">{t('noRecipe')}</Badge>}
                    </button>
                    {open === it.id && <ItemForm item={it} menu={menu} ingredients={ingredients} ingName={ingName}
                      onChange={fn => editItem(c.id, it.id, fn)}
                      onUpload={file => { void upload(c.id, it.id, file) }}
                      onRemove={() => edit(m => { const cat = m.categories.find(x => x.id === c.id)!; cat.items = cat.items.filter(x => x.id !== it.id); return m })} />}
                  </li>
                ))}
              </ul>
              <div className="row-gap">
                <button className="btn sm" type="button" onClick={() => {
                  const id = `item_${Date.now().toString(36)}`
                  edit(m => { m.categories.find(x => x.id === c.id)!.items.push({ id, ar: '', en: '', dAr: '', dEn: '', price: 0, al: [], ...(c.kind === 'drink' ? { sizes: DRINK_SIZES.map(s => ({ ...s })) } : {}) }); return m })
                  setOpen(id)
                }}>{t('addItem')}</button>
                {c.items.length === 0 && <button className="btn sm" type="button" onClick={() => edit(m => { m.categories = m.categories.filter(x => x.id !== c.id); return m })}>{t('removeCategory')}</button>}
              </div>
            </Card>
          ))}
          <div className="row-gap">
            <button className="btn" type="button" onClick={() => edit(m => { m.categories.push({ id: `cat_${Date.now().toString(36)}`, ar: '', en: '', kind: 'drink', station: m.stations[0].id, items: [] }); return m })}>{t('addCategory')}</button>
            <button className="btn primary" type="button" disabled={!dirty || busy} onClick={() => { void saveMenu() }}>{t('saveMenu')}</button>
          </div>
        </>
      )}

      {tab === 'ingredients' && (
        <Card title={t('ingredients')}>
          <p className="mute small">{t('ingHint')}</p>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('ingId')}</th><th>{t('nameAr')}</th><th>{t('nameEn')}</th><th>{t('unit')}</th><th className="num">{t('unitCost')}</th><th className="num">{t('minQty')}</th><th className="num">{t('parQty')}</th><th className="num">{t('shelfDays')}</th><th /></tr></thead>
              <tbody>
                {ingredients.map((ing, n) => {
                  const set = (patch: Partial<Ingredient>) => setIngredients(list => list.map((x, j) => (j === n ? { ...x, ...patch } : x)))
                  return (
                    <tr key={n}>
                      <td><input className="input" dir="ltr" value={ing.id} onChange={e => set({ id: slug(e.target.value) })} /></td>
                      <td><input className="input" value={ing.ar} onChange={e => set({ ar: e.target.value })} /></td>
                      <td><input className="input" dir="ltr" value={ing.en} onChange={e => set({ en: e.target.value })} /></td>
                      <td><select className="select" value={ing.unit} onChange={e => set({ unit: e.target.value as Ingredient['unit'] })}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></td>
                      <td><input className="input num" type="number" step="any" value={ing.cost} onChange={e => set({ cost: num(e.target.value) })} /></td>
                      <td><input className="input num" type="number" step="any" value={ing.min} onChange={e => set({ min: num(e.target.value) })} /></td>
                      <td><input className="input num" type="number" step="any" value={ing.par} onChange={e => set({ par: num(e.target.value) })} /></td>
                      <td><input className="input num" type="number" value={ing.shelfDays ?? ''} onChange={e => set({ shelfDays: e.target.value ? Number(e.target.value) : undefined })} /></td>
                      <td><button className="btn sm" type="button" onClick={() => setIngredients(list => list.filter((_, j) => j !== n))}>{t('remove')}</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="row-gap">
            <button className="btn sm" type="button" onClick={() => setIngredients(list => [...list, { id: '', ar: '', en: '', unit: 'g', cost: 0, min: 0, par: 0 }])}>{t('addIngredient')}</button>
            <button className="btn primary" type="button" disabled={busy} onClick={() => { void saveIngredients() }}>{t('save')}</button>
          </div>
        </Card>
      )}
    </>
  )
}

function ItemForm({ item, menu, ingredients, ingName, onChange, onUpload, onRemove }: {
  item: MenuItem
  menu: MenuData
  ingredients: Ingredient[]
  ingName: (id: string) => string
  onChange: (fn: (it: MenuItem) => void) => void
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const { t, lang } = useStore()
  const L = (x: { ar: string; en: string }) => (lang === 'ar' ? x.ar : x.en)
  const toggle = (key: 'al' | 'mayContain' | 'diet', id: string) => onChange(it => {
    const list = new Set(it[key] ?? [])
    if (list.has(id)) list.delete(id); else list.add(id)
    it[key] = [...list]
  })
  const setLine = (n: number, patch: Partial<RecipeLine>) => onChange(it => { it.recipe = (it.recipe ?? []).map((r, j) => (j === n ? { ...r, ...patch } : r)) })

  return (
    <div className="item-form">
      <div className="form-grid">
        <label className="field"><span>{t('itemId')}</span><input className="input" dir="ltr" value={item.id} onChange={e => onChange(it => { it.id = slug(e.target.value) })} /></label>
        <label className="field"><span>{t('price')}</span><input className="input num" type="number" step="0.01" value={item.price} onChange={e => onChange(it => { it.price = num(e.target.value) })} /></label>
        <label className="field"><span>{t('nameAr')}</span><input className="input" value={item.ar} onChange={e => onChange(it => { it.ar = e.target.value })} /></label>
        <label className="field"><span>{t('nameEn')}</span><input className="input" dir="ltr" value={item.en} onChange={e => onChange(it => { it.en = e.target.value })} /></label>
        <label className="field wide"><span>{t('descAr')}</span><textarea className="input" rows={2} value={item.dAr} onChange={e => onChange(it => { it.dAr = e.target.value })} /></label>
        <label className="field wide"><span>{t('descEn')}</span><textarea className="input" dir="ltr" rows={2} value={item.dEn} onChange={e => onChange(it => { it.dEn = e.target.value })} /></label>
        <label className="field"><span>{t('picture')}</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) onUpload(f) }} /></label>
        <label className="field"><span>{t('calories')}</span><input className="input" dir="ltr" value={item.calories ?? ''} onChange={e => onChange(it => { it.calories = e.target.value || undefined })} /></label>
      </div>

      <Model3DEditor item={item} onChange={onChange} />

      <fieldset><legend>{t('contains')}</legend>
        {ALLERGENS.map(a => <label key={a.id} className="check"><input type="checkbox" checked={item.al.includes(a.id)} onChange={() => toggle('al', a.id)} />{L(a)}</label>)}
      </fieldset>
      <fieldset><legend>{t('mayContain')}</legend>
        {ALLERGENS.map(a => <label key={a.id} className="check"><input type="checkbox" checked={!!item.mayContain?.includes(a.id)} onChange={() => toggle('mayContain', a.id)} />{L(a)}</label>)}
      </fieldset>
      <fieldset><legend>{t('suitsDiets')}</legend>
        {DIETS.map(d => <label key={d.id} className="check"><input type="checkbox" checked={!!item.diet?.includes(d.id)} onChange={() => toggle('diet', d.id)} />{L(d)}</label>)}
        <label className="check"><input type="checkbox" checked={!!item.milk} onChange={e => onChange(it => { it.milk = e.target.checked || undefined })} />{t('guestPicksMilk')}</label>
      </fieldset>

      <fieldset><legend>{t('goesWith')}</legend>
        <p className="mute small">{t('goesWithHint')}</p>
        {(item.goesWith ?? []).length > 0 && <p className="small"><b>{t('goesWithNow')}:</b> {(item.goesWith ?? []).map(g => { const x = menu.categories.flatMap(c => c.items).find(i => i.id === g); return x ? L(x) : g }).join(lang === 'ar' ? '، ' : ', ')}</p>}
        {menu.categories.map(c => {
          const others = c.items.filter(x => x.id !== item.id)
          if (!others.length) return null
          return (
            <div key={c.id} className="goes-with">
              <span className="mute small">{L(c)}</span>
              <div className="chips">
                {others.map(x => {
                  const on = !!item.goesWith?.includes(x.id)
                  return <button key={x.id} type="button" aria-pressed={on} onClick={() => onChange(it => {
                    const list = (it.goesWith ?? []).filter(g => g !== x.id)
                    if (!on) list.push(x.id)
                    if (list.length) it.goesWith = list.slice(0, 8); else delete it.goesWith
                  })}>{L(x) || x.id}</button>
                })}
              </div>
            </div>
          )
        })}
      </fieldset>

      <fieldset><legend>{t('sizes')}</legend>
        {(item.sizes ?? []).map((s, n) => (
          <div key={n} className="row-gap">
            <b dir="ltr">{s.id}</b>
            <label className="small">{t('sizeExtra')}<input className="input num" type="number" step="0.01" value={s.price} onChange={e => onChange(it => { it.sizes![n].price = num(e.target.value) })} /></label>
            <label className="small">{t('sizeFactor')}<input className="input num" type="number" step="0.05" value={s.factor} onChange={e => onChange(it => { it.sizes![n].factor = num(e.target.value) || 1 })} /></label>
          </div>
        ))}
        {item.sizes?.length
          ? <button className="btn sm" type="button" onClick={() => onChange(it => { delete it.sizes })}>{t('noSizes')}</button>
          : <button className="btn sm" type="button" onClick={() => onChange(it => { it.sizes = DRINK_SIZES.map(s => ({ ...s })) })}>{t('addSizes')}</button>}
      </fieldset>

      <fieldset><legend>{t('recipe')}</legend>
        <p className="mute small">{t('recipeHint')}</p>
        {(item.recipe ?? []).map((r, n) => (
          <div key={n} className="row-gap recipe-line">
            <select className="select" value={r.ing} onChange={e => setLine(n, { ing: e.target.value })}>
              <option value="milk">{t('guestMilk')}</option>
              {ingredients.map(i => <option key={i.id} value={i.id}>{L(i)} ({i.unit})</option>)}
            </select>
            <input className="input num" type="number" step="any" value={r.qty} onChange={e => setLine(n, { qty: num(e.target.value) })} />
            <label className="check"><input type="checkbox" checked={!!r.removable} onChange={e => setLine(n, { removable: e.target.checked || undefined })} />{t('canRemove')}</label>
            <label className="small">{t('extraPrice')}<input className="input num" type="number" step="0.01" value={r.extra ?? ''} placeholder="—" onChange={e => setLine(n, { extra: e.target.value === '' ? undefined : num(e.target.value) })} /></label>
            <button className="btn sm" type="button" onClick={() => onChange(it => { it.recipe = (it.recipe ?? []).filter((_, j) => j !== n) })}>{t('remove')}</button>
          </div>
        ))}
        <button className="btn sm" type="button" disabled={!ingredients.length} onClick={() => onChange(it => { it.recipe = [...(it.recipe ?? []), { ing: ingredients[0]?.id ?? 'milk', qty: 1 }] })}>{t('addRecipeLine')}</button>
        {!ingredients.length && <p className="mute small">{t('addIngredientsFirst')}</p>}
        {(item.recipe?.length ?? 0) > 0 && <p className="mute small">{t('madeOf')}: {item.recipe!.map(r => ingName(r.ing)).join(lang === 'ar' ? '، ' : ', ')}</p>}
      </fieldset>

      <button className="btn sm danger" type="button" onClick={onRemove}>{t('removeItem')}</button>
    </div>
  )
}
