import React, { useState, useCallback, useEffect } from 'react';
import { AppProvider } from './context/AppContext';
import { useApp } from './hooks/useApp';
import { SvgSprite } from './components/SvgSprite';
import { IntroCanvas } from './components/IntroCanvas';
import { Banner } from './components/Banner';
import { Identity } from './components/Identity';
import { ProfileCard } from './components/ProfileCard';
import { ServicesList } from './components/ServicesList';
import { SocialNav } from './components/SocialNav';
import { Footer } from './components/Footer';
import { ProfileModal } from './components/ProfileModal';
import { BottomSheet } from './components/BottomSheet';
import { NotificationBanner } from './components/NotificationBanner';
import { Toast } from './components/Toast';
import { tryFullscreen } from './utils/fullscreen';

const MainLayout: React.FC = () => {
  const [introActive, setIntroActive] = useState<boolean>(true);
  const [introBannerPaused, setIntroBannerPaused] = useState<boolean>(true);
  const { profileModalOpen, activeSheet } = useApp();

  const handleLogoAppeared = useCallback(() => {
    setIntroBannerPaused(false);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setIntroActive(false);
    setIntroBannerPaused(false);
  }, []);

  useEffect(() => {
    const handleFirstGesture = () => {
      tryFullscreen();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', handleFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
    };
  }, []);

  const isBannerPaused = introBannerPaused || profileModalOpen || activeSheet !== null;

  return (
    <>
      <SvgSprite />

      {introActive && (
        <IntroCanvas
          onComplete={handleIntroComplete}
          onLogoAppeared={handleLogoAppeared}
        />
      )}

      <div className="app" id="app">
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
      <NotificationBanner />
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
