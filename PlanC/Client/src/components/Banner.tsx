import React, { useRef, useState, useEffect } from 'react';
import { useApp } from '../hooks/useApp';
import { Icon } from './Icon';
import { asset } from '../utils/asset';

interface BannerProps {
  paused?: boolean;
}

export const Banner: React.FC<BannerProps> = ({ paused: forcePause }) => {
  const { setLang, t, isAr } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    if (forcePause) {
      v.pause();
    } else {
      const p = v.play();
      if (p && p.catch) {
        p.catch(() => {});
      }
    }
  }, [forcePause]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;

    if (v.paused) {
      v.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const toggleLanguage = () => {
    setLang(isAr ? 'en' : 'ar');
  };

  return (
    <header className="banner">
      <video
        ref={videoRef}
        id="bannerVideo"
        muted
        loop
        playsInline
        preload="auto"
        poster={asset('poster.jpg')}
        aria-label={t('film')}
      >
        <source src={asset('banner.mp4')} type="video/mp4" />
      </video>

      <button
        className="glass-btn banner-lang"
        id="langBtn"
        type="button"
        lang={isAr ? 'en' : 'ar'}
        onClick={toggleLanguage}
        aria-label={t('langAria')}
      >
        {t('langOther')}
      </button>

      <button
        className="glass-btn banner-btn"
        id="bannerBtn"
        type="button"
        aria-label={isPlaying ? t('pause') : t('play')}
        onClick={togglePlay}
      >
        <Icon name={isPlaying ? 'i-pause' : 'i-play'} />
      </button>
    </header>
  );
};
