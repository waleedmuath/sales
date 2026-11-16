import React, { useEffect, useState } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz } from '../../utils/helpers';
import { Icon } from '../Icon';
import { getBrand } from '../../constants/cafe';

export const WifiSheet: React.FC = () => {
  const { t, showToast, server } = useApp();
  const branchWifi = server.config?.branch?.wifi;
  const wifi = branchWifi?.ssid ? branchWifi : { ssid: getBrand().wifiSsid, password: getBrand().wifiPassword };
  const [scrambledPass, setScrambledPass] = useState(wifi.password);
  const [copied, setCopied] = useState(false);

  // Scramble effect on mount
  useEffect(() => {
    const text = wifi.password;
    const pool = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let start = 0;
    let raf = 0;
    const dur = 420;

    const tick = (now: number) => {
      if (!start) start = now;
      const p = Math.min(1, (now - start) / dur);
      const n = Math.floor(p * text.length);
      let s = text.slice(0, n);
      for (let i = n; i < text.length; i++) {
        s += pool[Math.floor(Math.random() * pool.length)];
      }
      setScrambledPass(s);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setScrambledPass(text);
      }
    };

    const timer = setTimeout(() => {
      raf = requestAnimationFrame(tick);
    }, 180);

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [wifi.password]);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(wifi.password);
      } else {
        const ta = document.createElement('textarea');
        ta.value = wifi.password;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      sfx.success();
      buzz(12);
      showToast(t('passCopied'));
      setTimeout(() => setCopied(false), 2200);
    } catch {
      showToast(t('copyFailed') || 'Could not copy');
    }
  };

  return (
    <>
      <div className="wf-hero" aria-hidden="true">
        <span className="wf-badge">
          <svg className="wf-ico" viewBox="0 0 24 24">
            <path className="a a3" d="M2.8 9.2a13.5 13.5 0 0 1 18.4 0" />
            <path className="a a2" d="M5.9 12.6a9 9 0 0 1 12.2 0" />
            <path className="a a1" d="M9.1 16a4.4 4.4 0 0 1 5.8 0" />
            <circle cx="12" cy="19.3" r="1.3" />
          </svg>
        </span>
      </div>

      <div className="group">
        <div className="kv">
          <span>{t('network')}</span>
          <span className="kv-v mono">{wifi.ssid}</span>
        </div>
        <div className="kv">
          <span>{t('password')}</span>
          <span className="kv-v mono" id="wfPass">
            {scrambledPass}
          </span>
        </div>
      </div>

      <div className="stack mt">
        <button
          className={`btn ${copied ? 'btn-ok' : ''}`}
          type="button"
          id="wfCopy"
          onClick={handleCopy}
        >
          <Icon name={copied ? 'i-check' : 'i-copy'} />
          <span>{copied ? t('copied') : t('copyPass')}</span>
        </button>
      </div>

      <p className="sec-f center">{t('wifiHint')}</p>
    </>
  );
};
