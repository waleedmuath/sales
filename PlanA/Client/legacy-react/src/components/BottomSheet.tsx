import React, { useRef, useState } from 'react';
import { useApp } from '../hooks/useApp';
import { Icon } from './Icon';
import { ReviewSheet } from './sheets/ReviewSheet';
import { MenuSheet } from './sheets/MenuSheet';
import { WifiSheet } from './sheets/WifiSheet';
import { FeedbackSheet } from './sheets/FeedbackSheet';
import { AllergiesSheet } from './sheets/AllergiesSheet';
import { EditProfileSheet } from './sheets/EditProfileSheet';
import { WalletSheet } from './sheets/WalletSheet';
import { GamesSheet } from './sheets/GamesSheet';
import { MatchGame } from './games/MatchGame';
import { CatchGame } from './games/CatchGame';
import { SudokuGame } from './games/SudokuGame';

export const BottomSheet: React.FC = () => {
  const { activeSheet, closeSheet, sheetBack, sheetHistory, t } = useApp();
  const [dragY, setDragY] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const startYRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);

  if (!activeSheet) return null;

  const getTitle = () => {
    switch (activeSheet) {
      case 'review':
        return t('reviewTitle');
      case 'menu':
        return t('menuTitle');
      case 'wifi':
        return t('wifiTitle');
      case 'feedback':
        return t('fbTitle');
      case 'games':
        return t('gamesTitle');
      case 'allergies':
        return t('alTitle');
      case 'editProfile':
        return t('epTitle');
      case 'wallet':
        return t('walletTitle');
      case 'match':
        return t('gMatch');
      case 'catch':
        return t('gCatch');
      case 'sudoku':
        return t('gSudoku');
      default:
        return '';
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement | HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerIdRef.current = e.pointerId;
    startYRef.current = e.clientY;
    startTimeRef.current = performance.now();
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement | HTMLElement>) => {
    if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
    const dy = Math.max(0, e.clientY - startYRef.current);
    setDragY(dy);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement | HTMLElement>) => {
    if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
    pointerIdRef.current = null;
    setIsDragging(false);

    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const v = dragY / elapsed;

    if (dragY > 110 || (v > 0.5 && dragY > 30)) {
      closeSheet();
    }
    setDragY(0);
  };

  const hasBack = sheetHistory.length > 0;

  return (
    <>
      <div
        className="scrim open"
        id="scrim"
        onClick={closeSheet}
        style={{
          opacity: dragY > 0 ? Math.max(0, 1 - dragY / 420) : undefined
        }}
      />

      <section
        className={`sheet open ${isDragging ? 'dragging' : ''}`}
        id="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheetTitle"
        style={dragY > 0 ? { transform: `translate(-50%, ${dragY}px)` } : undefined}
      >
        <div
          className="sheet-grip"
          id="sheetGrip"
          aria-hidden="true"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <span />
        </div>

        <header
          className="sheet-head"
          id="sheetHead"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {hasBack ? (
            <button
              className="round-btn"
              type="button"
              id="sheetBack"
              aria-label={t('back')}
              onClick={sheetBack}
            >
              <Icon name="i-back" />
            </button>
          ) : (
            <div style={{ width: 36 }} />
          )}

          <h2 className="sheet-title" id="sheetTitle" tabIndex={-1}>
            {getTitle()}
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

        <div className="sheet-body" id="sheetBody">
          {activeSheet === 'review' && <ReviewSheet />}
          {activeSheet === 'menu' && <MenuSheet />}
          {activeSheet === 'wifi' && <WifiSheet />}
          {activeSheet === 'feedback' && <FeedbackSheet />}
          {activeSheet === 'games' && <GamesSheet />}
          {activeSheet === 'allergies' && <AllergiesSheet />}
          {activeSheet === 'editProfile' && <EditProfileSheet />}
          {activeSheet === 'wallet' && <WalletSheet />}
          {activeSheet === 'match' && <MatchGame />}
          {activeSheet === 'catch' && <CatchGame />}
          {activeSheet === 'sudoku' && <SudokuGame />}
        </div>
      </section>
    </>
  );
};
