import React, { useEffect, useRef } from 'react';

/* Almarsam's opening: the logo animation (the two heads part and settle into the logo), shown full screen,
   then the guest page. Tap to skip. */
export const BrandIntro: React.FC<{ onComplete: () => void; onLogoAppeared?: () => void }> = ({ onComplete, onLogoAppeared }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    // the opening film belongs to the venue whose build baked its brand in (public/intro.html); any other venue opens straight on its page
    const baked = !!(import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BOOT_BRAND;
    if (!baked || (window as unknown as { __salasSkipIntro?: boolean }).__salasSkipIntro || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { root.classList.add('intro-done'); onLogoAppeared?.(); onComplete(); return; }
    root.classList.add('intro-lock');
    let over = false;
    const done = () => {
      if (over) return; over = true;
      root.classList.remove('intro-lock'); root.classList.add('intro-done');
      onLogoAppeared?.();
      ref.current?.classList.add('gone');
      setTimeout(onComplete, 450);
    };
    const timer = setTimeout(done, 5600);
    const el = ref.current; el?.addEventListener('click', done);
    return () => { clearTimeout(timer); el?.removeEventListener('click', done); root.classList.remove('intro-lock'); };
  }, [onComplete, onLogoAppeared]);
  return (
    <div ref={ref} className="brand-intro" aria-hidden="true">
      <iframe src="/intro.html#splash" title="" tabIndex={-1} />
      <div className="brand-intro-tap" />
    </div>
  );
};
