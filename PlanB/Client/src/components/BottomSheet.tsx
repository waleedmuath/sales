import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../hooks/useApp';
import type { SheetType } from '../types';
import { reduceMotion } from '../utils/motion';
import { Icon } from './Icon';
import { ReviewSheet } from './sheets/ReviewSheet';
import { WifiSheet } from './sheets/WifiSheet';
import { FeedbackSheet } from './sheets/FeedbackSheet';
import { AllergiesSheet } from './sheets/AllergiesSheet';
import { EditProfileSheet } from './sheets/EditProfileSheet';
import { WalletSheet } from './sheets/WalletSheet';
import { GamesSheet } from './sheets/GamesSheet';
import { LoginSheet } from './sheets/LoginSheet';
import { RateSheet } from './sheets/RateSheet';
import { TableBillSheet } from './sheets/TableBillSheet';
import { MatchGame } from './games/MatchGame';
import { CatchGame } from './games/CatchGame';
import { SudokuGame } from './games/SudokuGame';

const TITLES: Partial<Record<SheetType, string>> = {
  review: 'reviewTitle',
  wifi: 'wifiTitle',
  feedback: 'fbTitle',
  games: 'gamesTitle',
  allergies: 'alTitle',
  editProfile: 'epTitle',
  wallet: 'walletTitle',
  match: 'gMatch',
  catch: 'gCatch',
  sudoku: 'gSudoku',
  login: 'loginTitle',
  rate: 'rateTitle',
  bill: 'billTitle'
};

const SLIDE_MS = 480;

/* slides up from the bottom; inside an open sheet the new view slides in sideways and the sheet eases to its new height */
export const BottomSheet: React.FC = () => {
  const { activeSheet, sheetAnim, closeSheet, sheetBack, sheetHistory, isAr, t } = useApp();
  const target = activeSheet && activeSheet !== 'menu' ? activeSheet : null;

  // what is on screen lags behind `target` while the sheet slides away
  const [shown, setShown] = useState<{ sheet: SheetType; back: boolean } | null>(null);
  const [prevTarget, setPrevTarget] = useState<SheetType | null>(null);
  if (target !== prevTarget) {
    setPrevTarget(target);
    if (target) setShown({ sheet: target, back: sheetHistory.length > 0 });
  }

  const sheetRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const heightRef = useRef(0);
  const openerRef = useRef<HTMLElement | null>(null);
  const prevSheetRef = useRef<SheetType | null>(null);
  const openRef = useRef(false);
  const dragRef = useRef<{ id: number; y0: number; t0: number; dy: number } | null>(null);
  const mounted = shown !== null;

  // last laid-out height, the start of the height morph when the view changes
  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    heightRef.current = el.offsetHeight;
    const ro = new ResizeObserver(() => { heightRef.current = el.offsetHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mounted]);

  /* `open` is toggled on the elements directly: added once the closed position has been laid out,
     so the slide has a start, and removed in the same frame the drag lets go */
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    const scrim = scrimRef.current;
    if (target) {
      if (openRef.current || !sheet || !scrim) return;
      openRef.current = true;
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      sheet.getBoundingClientRect();
      sheet.classList.add('open');
      scrim.classList.add('open');
      const id = window.setTimeout(() => titleRef.current?.focus({ preventScroll: true }), 60);
      return () => clearTimeout(id);
    }
    if (!openRef.current) return;
    openRef.current = false;
    sheet?.classList.remove('open');
    scrim?.classList.remove('open');
    // focus goes back to what opened the sheet
    const o = openerRef.current;
    openerRef.current = null;
    if (o && o.isConnected) {
      try { o.focus({ preventScroll: true }); } catch {}
    }
  }, [target, mounted]);

  useEffect(() => {
    if (target || !mounted) return;
    const id = setTimeout(() => setShown(null), reduceMotion() ? 0 : SLIDE_MS);
    return () => clearTimeout(id);
  }, [target, mounted]);

  useLayoutEffect(() => {
    const prev = prevSheetRef.current;
    const cur = shown ? shown.sheet : null;
    prevSheetRef.current = cur;
    if (!prev || !cur || prev === cur || !openRef.current || reduceMotion()) return;
    const sheet = sheetRef.current;
    const body = bodyRef.current;
    const title = titleRef.current;
    if (!sheet || !body || !title || typeof sheet.animate !== 'function') return;
    body.scrollTop = 0;
    const dx = (sheetAnim === 'back' ? -1 : 1) * (isAr ? -1 : 1);
    const ease = 'cubic-bezier(.22,1,.36,1)';
    body.animate([{ opacity: 0, transform: `translateX(${36 * dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 440, easing: ease });
    title.animate([{ opacity: 0, transform: `translateX(${18 * dx}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: ease });
    const h0 = heightRef.current;
    const h1 = sheet.offsetHeight;
    if (Math.abs(h1 - h0) > 4) {
      sheet.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 480, easing: 'cubic-bezier(.32,.72,0,1)' });
    }
    title.focus({ preventScroll: true });
  }, [shown, sheetAnim, isAr]);

  if (!shown) return null;

  /* drag the grip or header down to dismiss; written straight to the DOM so the content does not re-render per frame */
  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!target || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if ((e.target as Element).closest('button, a, input, textarea')) return;
    dragRef.current = { id: e.pointerId, y0: e.clientY, t0: performance.now(), dy: 0 };
    sheetRef.current?.classList.add('dragging');
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    if (sheetRef.current) sheetRef.current.style.transform = `translate(-50%, ${d.dy}px)`;
    if (scrimRef.current) scrimRef.current.style.opacity = String(Math.max(0, 1 - d.dy / 420));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    dragRef.current = null;
    const sheet = sheetRef.current;
    if (sheet) {
      sheet.classList.remove('dragging');
      sheet.style.transform = '';
    }
    if (scrimRef.current) scrimRef.current.style.opacity = '';
    const v = d.dy / Math.max(1, performance.now() - d.t0);
    if (d.dy > 110 || (v > 0.5 && d.dy > 30)) closeSheet();
  };

  const dragProps = {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp
  };

  const sheet = shown.sheet;
  const titleKey = TITLES[sheet];

  return (
    <>
      <div
        ref={scrimRef}
        className="scrim"
        id="scrim"
        onClick={closeSheet}
      />

      <section
        ref={sheetRef}
        className="sheet"
        id="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheetTitle"
      >
        <div className="sheet-grip" id="sheetGrip" aria-hidden="true" {...dragProps}>
          <span />
        </div>

        <header className="sheet-head" id="sheetHead" {...dragProps}>
          {shown.back && (
            <button
              className="round-btn"
              type="button"
              id="sheetBack"
              aria-label={t('back')}
              onClick={sheetBack}
            >
              <Icon name="i-back" />
            </button>
          )}

          <h2 className="sheet-title" id="sheetTitle" tabIndex={-1} ref={titleRef}>
            {titleKey ? t(titleKey) : ''}
          </h2>

          <button
            className="round-btn"
            type="button"
            id="sheetClose"
            aria-label={t('close')}
            onClick={closeSheet}
          >
            <Icon name="i-close" />
          </button>
        </header>

        <div className="sheet-body" id="sheetBody" ref={bodyRef}>
          {sheet === 'review' && <ReviewSheet />}
          {sheet === 'wifi' && <WifiSheet />}
          {sheet === 'feedback' && <FeedbackSheet />}
          {sheet === 'games' && <GamesSheet />}
          {sheet === 'allergies' && <AllergiesSheet />}
          {sheet === 'editProfile' && <EditProfileSheet />}
          {sheet === 'wallet' && <WalletSheet />}
          {sheet === 'match' && <MatchGame />}
          {sheet === 'catch' && <CatchGame />}
          {sheet === 'sudoku' && <SudokuGame />}
          {sheet === 'login' && <LoginSheet />}
          {sheet === 'rate' && <RateSheet />}
          {sheet === 'bill' && <TableBillSheet />}
        </div>
      </section>
    </>
  );
};
