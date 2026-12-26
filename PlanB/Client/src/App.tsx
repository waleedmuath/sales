import React, { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { AppProvider } from './context/AppContext';
import { useApp } from './hooks/useApp';
import { SvgSprite } from './components/SvgSprite';
import { BrandIntro } from './components/BrandIntro';
import { Banner } from './components/Banner';
import { Identity } from './components/Identity';
import { ProfileCard } from './components/ProfileCard';
import { ServicesList } from './components/ServicesList';
import { SocialNav } from './components/SocialNav';
import { Footer } from './components/Footer';
import { ProfileModal } from './components/ProfileModal';
import { BottomSheet } from './components/BottomSheet';
import { MenuPortal } from './components/MenuPortal';
import { NotificationBanner } from './components/NotificationBanner';
import { Toast } from './components/Toast';
import { TableAsk } from './components/TableAsk';
import { keepFullscreenOnTap } from './utils/fullscreen';
import { useBackLevels } from './utils/backStack';
import { PREVIEW } from './constants/cafe';

if (PREVIEW) document.documentElement.classList.add('preview', 'intro-done');

const MainLayout: React.FC = () => {
  // the owner's preview (Admin → Appearance) opens straight on the page, without the opening film
  const [introActive, setIntroActive] = useState<boolean>(!PREVIEW);
  const [introBannerPaused, setIntroBannerPaused] = useState<boolean>(!PREVIEW);
  const {
    profileModalOpen,
    profileModalClosing,
    activeSheet,
    sheetHistory,
    closeSheet,
    sheetBack,
    closeProfileModal
  } = useApp();
  const appRef = useRef<HTMLDivElement | null>(null);

  const sheetOpen = activeSheet !== null && activeSheet !== 'menu';
  const menuOpen = activeSheet === 'menu';
  const profileOpen = profileModalOpen && !profileModalClosing;
  const anyLayer = sheetOpen || menuOpen || profileOpen;

  const handleLogoAppeared = useCallback(() => {
    setIntroBannerPaused(false);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setIntroActive(false);
    setIntroBannerPaused(false);
  }, []);

  // the skip tap, and every tap after it, keeps the site in fullscreen
  useEffect(() => keepFullscreenOnTap(), []);

  // layers: the page sinks back while the profile, a sheet or the menu is in front
  useLayoutEffect(() => {
    const root = document.documentElement;
    const app = appRef.current;
    if (anyLayer && app && !root.classList.contains('behind')) {
      app.style.transformOrigin = `50% ${Math.round((window.scrollY || 0) + window.innerHeight / 2)}px`;
    }
    root.classList.toggle('behind', anyLayer);
    root.classList.toggle('sheet-on-view', profileOpen && sheetOpen);
    root.classList.toggle('locked', anyLayer);
  }, [anyLayer, profileOpen, sheetOpen]);

  // the phone's back button closes one layer at a time (the menu handles its own pages)
  useBackLevels(profileOpen ? 1 : 0, closeProfileModal);
  useBackLevels(sheetOpen ? sheetHistory.length + 1 : 0, sheetBack);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || menuOpen) return;
      if (sheetOpen) closeSheet();
      else if (profileOpen) closeProfileModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen, sheetOpen, profileOpen, closeSheet, closeProfileModal]);

  const isBannerPaused = introBannerPaused || profileModalOpen || activeSheet !== null;

  return (
    <>
      <SvgSprite />

      {introActive && (
        <BrandIntro
          onComplete={handleIntroComplete}
          onLogoAppeared={handleLogoAppeared}
        />
      )}

      <div className="app" id="app" ref={appRef} inert={anyLayer}>
        <Banner paused={isBannerPaused} />

        <main className="content">
          <Identity />
          <ProfileCard />
          <ServicesList />
          <SocialNav />
          <Footer />
        </main>
      </div>

      <ProfileModal />
      <BottomSheet />
      <MenuPortal />
      <NotificationBanner />
      <TableAsk />
      <Toast />
    </>
  );
};

export function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}

export default App;
