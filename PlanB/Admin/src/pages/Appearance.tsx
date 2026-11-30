import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { shrinkImage } from '../lib/shrink'
import { Card, PageHead, Seg } from '../components/ui'
import { useStore } from '../store/context'
import { api } from '../lib/api'
import { CARD_STYLES, CORNERS, DEFAULT_BRAND, FONTS, MODES, PATTERNS, type Brand, type Pattern } from '@shared/brand/types.ts'
import { ACCENT_PRESETS, FONT_INFO, PATTERN_NAMES, THEME_PRESETS, accentShades, applyTheme, cardShades, isHex, patternUrl } from '@shared/brand/theme.ts'

/*
  The venue's whole look in one place: a ready-made theme to start from, then the colours, the guest's
  card, the ornament, the corners and the typeface, the logo, and the film or picture at the top of the
  guest's page. Each change shows at once in the phone beside the form (the real guest page, fed the
  unsaved look) and in this console; nothing reaches guests or staff until Save.
*/

type Look = (typeof THEME_PRESETS)[number]['look']
const LOOK_KEYS = ['accent', 'cardColor', 'cardStyle', 'pattern', 'corners', 'font', 'mode', 'tint'] as const
const GOLD = '#B38D52'
const CARD_COLORS = ['#CDAA6C', '#E7D3B0', '#E8B4BF', '#BFD8EA', '#BFE0CF', '#B8641F', '#0E3B4F', '#2B2118', '#141210']
const RADIUS: Record<Brand['corners'], number> = { soft: 12, round: 20, sharp: 3 }
const ALL_FONTS = Object.values(FONT_INFO).map(f => f.load).filter(Boolean).join('&family=')

/** A small picture of a look: the page, the guest's card with its ornament, and a button in the accent. */
function LookTile({ look, name }: { look: Look; name?: string }) {
  const accent = isHex(look.accent) ? look.accent : GOLD
  const sh = accentShades(accent)
  const dark = look.mode === 'dark'
  const tone = dark ? sh.dark : sh.light
  const page = look.tint ? tone.bg : dark ? '#0E0D0B' : '#F4F0EA'
  const card = cardShades(isHex(look.cardColor) ? look.cardColor : isHex(look.accent) ? look.accent : '#CDAA6C', look.cardStyle)
  const pat = look.pattern !== 'none' ? `${patternUrl(look.pattern, card.ink, 0.26)},` : ''
  const pagePat = look.pattern !== 'none' ? `${patternUrl(look.pattern, tone.gold, 0.12)},` : ''
  const r = RADIUS[look.corners]
  const fam = FONT_INFO[look.font].family
  return (
    <span className="ap-tile" style={{ background: `${pagePat}linear-gradient(${page},${page})`, borderRadius: r, fontFamily: fam ? `"${fam}",sans-serif` : undefined }}>
      <span className="ap-tile-card" style={{ background: `${pat}linear-gradient(125deg,${card.stops[0]},${card.stops[1]} 40%,${card.stops[2]} 72%,${card.stops[3]})`, color: card.ink, borderRadius: r * 0.8 }}>
        {name ?? 'Aa'}
      </span>
      <span className="ap-tile-row">
        <i style={{ background: dark ? '#1C1A17' : '#FFFFFF', borderRadius: r * 0.5 }} />
        <b style={{ background: tone.gold, borderRadius: r * 0.5 }} />
      </span>
    </span>
  )
}

export function Appearance() {
  const { t, lang, settings, setSettings, branchList } = useStore()
  const ar = lang === 'ar'
  const [b, setDraft] = useState<Brand>(settings.brand)
  useEffect(() => setDraft(settings.brand), [settings.brand])
  const set = <K extends keyof Brand>(k: K, v: Brand[K]) => setDraft(d => ({ ...d, [k]: v }))
  const changed = JSON.stringify(b) !== JSON.stringify(settings.brand)
  const frame = useRef<HTMLIFrameElement>(null)
  const latest = useRef(b)
  latest.current = b
  const [busy, setBusy] = useState<'' | 'logo' | 'hero' | 'heroVideo'>('')
  const [upErr, setUpErr] = useState('')

  // every typeface on offer is loaded here so its sample is written in it
  useEffect(() => {
    if (document.getElementById('ap-fonts')) return
    const l = document.createElement('link')
    l.id = 'ap-fonts'; l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${ALL_FONTS}&display=swap`
    document.head.appendChild(l)
  }, [])

  // the unsaved look paints this console and the phone at once; leaving the page puts the saved one back
  const send = () => frame.current?.contentWindow?.postMessage({ type: 'salas-brand', brand: latest.current }, window.location.origin)
  useEffect(() => { applyTheme({ ...DEFAULT_BRAND, ...b }, document, false); send() }, [b])
  const saved = useRef(settings.brand)
  saved.current = settings.brand
  useEffect(() => () => applyTheme({ ...DEFAULT_BRAND, ...saved.current }, document, false), [])
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === window.location.origin && e.data?.type === 'salas-preview-ready') send() }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])

  const upload = async (k: 'logo' | 'hero' | 'heroVideo', picked: File | undefined) => {
    if (!picked) return
    // pictures are made light before they go up (the guest loads them on mobile data); a video goes as it is
    const file = k === 'heroVideo' ? picked : (k === 'logo' ? await shrinkImage(picked, 512, 0.9, 'image/png') : await shrinkImage(picked, 1600))
    setUpErr('')
    if (k === 'heroVideo' && file.size > 25 * 1024 * 1024) { setUpErr(t('apVideoBig')); return }
    setBusy(k)
    try { set(k, (await api<{ src: string }>(`/api/admin/media?name=${encodeURIComponent(file.name)}`, { raw: file, type: file.type })).src) }
    catch { setUpErr(t('saveFailed')) }
    setBusy('')
  }

  const look: Look = { accent: b.accent, cardColor: b.cardColor, cardStyle: b.cardStyle, pattern: b.pattern, corners: b.corners, font: b.font, mode: b.mode, tint: b.tint }
  const sameLook = (l: Look) => LOOK_KEYS.every(k => String(l[k]).toLowerCase() === String(look[k]).toLowerCase())
  const accent = isHex(b.accent) ? b.accent : GOLD
  const cardInk = cardShades(isHex(b.cardColor) ? b.cardColor : isHex(b.accent) ? b.accent : '#CDAA6C', b.cardStyle).ink
  const eq = (a: string, c: string) => a.toLowerCase() === c.toLowerCase()
  const branch = branchList[0]?.id
  const src = `/?${branch ? `b=${encodeURIComponent(branch)}&` : ''}t=01&preview=1&lang=${lang}`
  const names = (p: [string, string]) => (ar ? p[0] : p[1])

  return (
    <>
      <PageHead title={t('nav_appearance')} sub={t('apSub')} actions={
        <>
          {changed && <button className="btn" type="button" onClick={() => setDraft(settings.brand)}>{t('apUndo')}</button>}
          <button className="btn primary" type="button" disabled={!changed} onClick={() => setSettings({ brand: b })}>{changed ? t('apSave') : t('apSaved')}</button>
        </>
      } />
      <div className="ap-wrap">
        <div className="ap-form">
          <Card title={t('apThemes')}>
            <p className="mute small">{t('apThemesHint')}</p>
            <div className="ap-presets">
              {THEME_PRESETS.map(p => (
                <button key={p.id} type="button" className={`ap-preset${sameLook(p.look) ? ' on' : ''}`} aria-pressed={sameLook(p.look)} onClick={() => setDraft(d => ({ ...d, ...p.look }))}>
                  <LookTile look={p.look} name={ar ? b.shortAr : b.shortEn} />
                  <span>{ar ? p.ar : p.en}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card title={t('apColors')}>
            <div className="field"><span>{t('vbAccent')}</span>
              <div className="swatches" role="radiogroup" aria-label={t('vbAccent')}>
                {ACCENT_PRESETS.map(p => (
                  <button key={p.id} type="button" role="radio" aria-checked={eq(b.accent, p.hex)} className={`swatch${eq(b.accent, p.hex) ? ' on' : ''}`} style={{ background: p.hex || GOLD }} title={ar ? p.ar : p.en} onClick={() => set('accent', p.hex)} />
                ))}
                <label className={`swatch custom${isHex(b.accent) && !ACCENT_PRESETS.some(p => eq(p.hex, b.accent)) ? ' on' : ''}`} title={t('vbCustom')}><input type="color" value={accent} onChange={e => set('accent', e.target.value)} /></label>
                <code className="ap-hex" dir="ltr">{accent.toUpperCase()}</code>
              </div>
            </div>
            <div className="form-grid">
              <div className="field"><span>{t('apMode')}</span>
                <Seg<Brand['mode']> value={b.mode} onChange={v => set('mode', v)} options={MODES.map(m => ({ id: m, label: t(`apMode_${m}` as 'apMode_auto') }))} />
              </div>
              <div className="field"><span>{t('apTint')}</span>
                <Seg<'off' | 'on'> value={b.tint ? 'on' : 'off'} onChange={v => set('tint', v === 'on')} options={[{ id: 'off', label: t('apTintOff') }, { id: 'on', label: t('apTintOn') }]} />
              </div>
            </div>
            <p className="mute small">{t('apModeHint')}</p>
          </Card>

          <Card title={t('apCard')}>
            <p className="mute small">{t('apCardHint')}</p>
            <div className="field"><span>{t('apCardColor')}</span>
              <div className="swatches" role="radiogroup" aria-label={t('apCardColor')}>
                <button type="button" role="radio" aria-checked={!b.cardColor} className={`swatch auto${!b.cardColor ? ' on' : ''}`} title={t('apCardAuto')} onClick={() => set('cardColor', '')}>A</button>
                {CARD_COLORS.map(c => (
                  <button key={c} type="button" role="radio" aria-checked={eq(b.cardColor, c)} className={`swatch${eq(b.cardColor, c) ? ' on' : ''}`} style={{ background: c }} title={c} onClick={() => set('cardColor', c)} />
                ))}
                <label className={`swatch custom${isHex(b.cardColor) && !CARD_COLORS.some(c => eq(c, b.cardColor)) ? ' on' : ''}`} title={t('vbCustom')}><input type="color" value={isHex(b.cardColor) ? b.cardColor : '#CDAA6C'} onChange={e => set('cardColor', e.target.value)} /></label>
              </div>
            </div>
            <div className="field"><span>{t('apCardStyle')}</span>
              <Seg<Brand['cardStyle']> value={b.cardStyle} onChange={v => set('cardStyle', v)} options={CARD_STYLES.map(s => ({ id: s, label: t(`apCard_${s}` as 'apCard_gradient') }))} />
            </div>
          </Card>

          <Card title={t('apPattern')}>
            <p className="mute small">{t('apPatternHint')}</p>
            <div className="ap-pats" role="radiogroup" aria-label={t('apPattern')}>
              {PATTERNS.map((p: Pattern) => (
                <button key={p} type="button" role="radio" aria-checked={b.pattern === p} className={`ap-pat${b.pattern === p ? ' on' : ''}`} onClick={() => set('pattern', p)}>
                  <i style={{ '--ap-pat': p === 'none' ? 'none' : patternUrl(p, cardInk === '#141210' ? accent : cardInk, 0.75) } as CSSProperties} />
                  <span>{names(PATTERN_NAMES[p])}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card title={t('apDesign')}>
            <div className="field"><span>{t('apCorners')}</span>
              <div className="ap-corners" role="radiogroup" aria-label={t('apCorners')}>
                {CORNERS.map(c => (
                  <button key={c} type="button" role="radio" aria-checked={b.corners === c} className={`ap-corner${b.corners === c ? ' on' : ''}`} onClick={() => set('corners', c)}>
                    <i style={{ borderRadius: RADIUS[c] }} /><span>{t(`apCorners_${c}` as 'apCorners_soft')}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="field"><span>{t('apFont')}</span>
              <div className="ap-fonts" role="radiogroup" aria-label={t('apFont')}>
                {FONTS.map(f => (
                  <button key={f} type="button" role="radio" aria-checked={b.font === f} className={`ap-font${b.font === f ? ' on' : ''}`} style={{ fontFamily: FONT_INFO[f].family ? `"${FONT_INFO[f].family}",sans-serif` : undefined }} onClick={() => set('font', f)}>
                    <b>{ar ? b.shortAr || 'أهلاً وسهلاً' : b.shortEn || 'Welcome'}</b>
                    <span>{ar ? FONT_INFO[f].ar : FONT_INFO[f].en}</span>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <Card title={t('apMedia')}>
            <p className="mute small">{t('apMediaHint')}</p>
            <div className="ap-media">
              <div className="field"><span>{t('vbLogo')}</span>
                <div className="pic-row">
                  <img className="pic logo" src={b.logo || '/media/emblem.png'} alt="" />
                  <label className="btn sm">{busy === 'logo' ? t('apUploading') : t('vbUpload')}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { void upload('logo', e.target.files?.[0]); e.target.value = '' }} /></label>
                  {b.logo && <button className="link-btn" type="button" onClick={() => set('logo', '')}>{t('vbRemove')}</button>}
                </div>
              </div>
              <div className="field"><span>{t('apVideo')}</span>
                <div className="pic-row">
                  {b.heroVideo ? <video className="pic hero" src={b.heroVideo} muted loop autoPlay playsInline /> : <span className="pic hero ap-novid">{t('apNoVideo')}</span>}
                  <label className="btn sm">{busy === 'heroVideo' ? t('apUploading') : t('apUploadVideo')}<input type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={e => { void upload('heroVideo', e.target.files?.[0]); e.target.value = '' }} /></label>
                  {b.heroVideo && <button className="link-btn" type="button" onClick={() => set('heroVideo', '')}>{t('apRemove')}</button>}
                </div>
              </div>
              <div className="field"><span>{t('vbHero')}</span>
                <div className="pic-row">
                  {b.hero ? <img className="pic hero" src={b.hero} alt="" /> : <span className="pic hero ap-novid">{t('apNoPic')}</span>}
                  <label className="btn sm">{busy === 'hero' ? t('apUploading') : t('vbUpload')}<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { void upload('hero', e.target.files?.[0]); e.target.value = '' }} /></label>
                  {b.hero && <button className="link-btn" type="button" onClick={() => set('hero', '')}>{t('apRemove')}</button>}
                </div>
              </div>
            </div>
            {upErr && <p className="small" style={{ color: 'var(--danger)' }}>{upErr}</p>}
            <p className="mute small">{t('apNamesHint')} <a href="#/settings">{t('nav_settings')}</a></p>
          </Card>

          <div className="ap-save">
            <button className="btn primary" type="button" disabled={!changed} onClick={() => setSettings({ brand: b })}>{changed ? t('apSave') : t('apSaved')}</button>
            <button className="link-btn" type="button" onClick={() => setDraft(d => ({ ...d, ...THEME_PRESETS[0].look, logo: '', hero: '', heroVideo: '' }))}>{t('apReset')}</button>
          </div>
        </div>

        <aside className="ap-side">
          <div className="ap-phone"><iframe ref={frame} title={t('apPreview')} src={src} onLoad={send} /></div>
          <p className="mute small ap-cap">{t('apPreviewHint')}</p>
          <a className="link-btn" href={src.replace('&preview=1', '')} target="_blank" rel="noreferrer">{t('apOpen')}</a>
        </aside>
      </div>
    </>
  )
}
