import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../hooks/useApp';
import { reduceMotion } from '../utils/motion';
import { preloadMenuImages } from './menu/data';
import { MenuSheet } from './sheets/MenuSheet';

/* the menu is a whole app of its own: it grows out of its row as a circle, like the profile page */
export const MenuPortal: React.FC = () => {
  const { activeSheet, sheetOrigin, t, server } = useApp();
  const menu = server.menu;
  const target = activeSheet === 'menu';
  const [mounted, setMounted] = useState(false);
  const [prevTarget, setPrevTarget] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  if (target !== prevTarget) {
    setPrevTarget(target);
    if (target) setMounted(true);
  }

  useEffect(() => {
    // fetch the cups while the visitor is still on the main page
    const id = window.setTimeout(() => preloadMenuImages(menu), 1500);
    return () => clearTimeout(id);
  }, [menu]);

  // the class is added after the dot has been laid out, so the circle has somewhere to grow from
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (target) {
      el.getBoundingClientRect();
      el.classList.add('open');
    } else {
      el.classList.remove('open');
    }
  }, [target, mounted]);

  useEffect(() => {
    if (target || !mounted) return;
    const id = setTimeout(() => setMounted(false), reduceMotion() ? 0 : 580);
    return () => clearTimeout(id);
  }, [target, mounted]);

  if (!mounted) return null;

  return (
    <div
      ref={ref}
      className={`menu-view${!target ? ' closing' : ''}`}
      id="menuView"
      role="dialog"
      aria-modal="true"
      aria-label={t('menu')}
      style={{
        '--ox': `${sheetOrigin.x.toFixed(1)}px`,
        '--oy': `${sheetOrigin.y.toFixed(1)}px`,
        '--or': `${sheetOrigin.r}px`
      } as React.CSSProperties}
    >
      <MenuSheet closing={!target} />
    </div>
  );
};
