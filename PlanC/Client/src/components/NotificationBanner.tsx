import React, { useRef, useState } from 'react';
import { useApp } from '../hooks/useApp';

export const NotificationBanner: React.FC = () => {
  const { notifVisible, dismissNotif, t, openProfileModal, closeSheet } = useApp();
  const [dragY, setDragY] = useState<number | null>(null);
  const startYRef = useRef<number>(0);
  const pointerIdRef = useRef<number | null>(null);

  if (!notifVisible) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    pointerIdRef.current = e.pointerId;
    startYRef.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
    const dy = e.clientY - startYRef.current;
    if (dy < -4) {
      setDragY(dy);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current === null || e.pointerId !== pointerIdRef.current) return;
    pointerIdRef.current = null;
    if (dragY !== null && dragY < -24) {
      dismissNotif();
    }
    setDragY(null);
  };

  const handleClick = () => {
    if (dragY !== null && dragY < -10) return;
    dismissNotif();
    closeSheet();
    openProfileModal();
  };

  return (
    <button
      className={`notif ${notifVisible ? 'show' : ''}`}
      id="notif"
      type="button"
      aria-live="assertive"
      style={dragY !== null ? { transform: `translate(-50%, ${dragY}px)`, transition: 'none' } : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={handleClick}
    >
      <span className="notif-ic" aria-hidden="true">
        <i />
      </span>
      <span className="notif-tx">
        <span className="notif-top">
          <b>{t('brand')}</b>
          <small>{t('now')}</small>
        </span>
        <b className="notif-t" id="notifT">
          {t('notifTitle')}
        </b>
        <span className="notif-b" id="notifB">
          {t('notifBody')}
        </span>
      </span>
    </button>
  );
};
