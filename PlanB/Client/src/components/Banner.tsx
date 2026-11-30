import React, { useRef, useState, useEffect } from 'react';
import { useApp } from '../hooks/useApp';
import { Icon } from './Icon';
import { asset } from '../utils/asset';
import { getBrand } from '../constants/cafe';
import { customBrand } from '@shared/brand/theme.ts';

interface BannerProps {
  paused?: boolean;
}

/** A phone in data-saver mode, or on a slow line, sees the poster and plays the film only when asked. */
const LITE = (() => {
  try {
    const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType ?? ''));
  } catch { return false; }
})();

export const Banner: React.FC<BannerProps> = ({ paused: forcePause }) => {
  const { setLang, t, isAr } = useApp();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // the venue's own film or picture, or a plain panel with its logo, replaces the demo film
  const { hero, heroVideo } = getBrand();
  const own = customBrand(getBrand());
  const [isPlaying, setIsPlaying] = useState(!LITE);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;

    if (forcePause || LITE) {
      v.pause();
    } else {
      const p = v.play();
      if (p && p.catch) {
        p.catch(() => {});
      }
    }
  }, [forcePause, heroVideo]);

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
      {heroVideo ? (
        <video key={heroVideo} ref={videoRef} id="bannerVideo" muted loop playsInline autoPlay={!LITE} preload={LITE ? 'none' : 'auto'} poster={hero || undefined} aria-label={t('film')} src={heroVideo} />
      ) : hero ? <img className="banner-img" src={hero} alt="" /> : own ? <div className="banner-plain" aria-hidden="true"><img src="/media/emblem.png" alt="" /></div> : (
      <video
        ref={videoRef}
        id="bannerVideo"
        muted
        loop
        playsInline
        preload={LITE ? 'none' : 'auto'}
        poster={asset('poster.jpg')}
        aria-label={t('film')}
      >
        <source src={asset('banner.mp4')} type="video/mp4" />
      </video>
      )}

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

      {(heroVideo || (!hero && !own)) && <button
        className="glass-btn banner-btn"
        id="bannerBtn"
        type="button"
        aria-label={isPlaying ? t('pause') : t('play')}
        onClick={togglePlay}
      >
        <Icon name={isPlaying ? 'i-pause' : 'i-play'} />
      </button>}
    </header>
  );
};
