import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz, countWord } from '../../utils/helpers';
import { Icon } from '../Icon';

interface FallingItem {
  type: 'gold' | 'bean' | 'stone';
  x: number;
  y: number;
  r: number;
  rot: number;
  vr: number;
  vy: number;
}

export const CatchGame: React.FC = () => {
  const { t, isAr, getBestScore, setBestScore } = useApp();
  const cvRef = useRef<HTMLCanvasElement | null>(null);

  const [score, setScore] = useState<number>(0);
  const [lives, setLives] = useState<number>(3);
  const [best, setBest] = useState<number>(() => getBestScore('catch'));
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isOver, setIsOver] = useState<boolean>(false);

  const gameState = useRef({
    score: 0,
    lives: 3,
    running: false,
    tt: 0,
    spawn: 0,
    cupX: 170,
    targetX: 170,
    items: [] as FallingItem[],
    flash: 0,
    keys: 0,
    W: 340,
    H: 400,
    dpr: 1
  });

  const cupW = () => Math.min(92, gameState.current.W * 0.26);

  const startGame = useCallback(() => {
    gameState.current.score = 0;
    gameState.current.lives = 3;
    gameState.current.tt = 0;
    gameState.current.spawn = 0.4;
    gameState.current.items = [];
    gameState.current.flash = 0;
    gameState.current.running = true;

    setScore(0);
    setLives(3);
    setIsOver(false);
    setIsPlaying(true);
    sfx.tap();
  }, []);

  useEffect(() => {
    const cv = cvRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = 0;

    const size = () => {
      const W = cv.clientWidth || 340;
      const H = Math.round(W * 1.18);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gameState.current.W = W;
      gameState.current.H = H;
      gameState.current.dpr = dpr;
    };

    size();
    gameState.current.cupX = gameState.current.targetX = gameState.current.W / 2;

    const bean = (x: number, y: number, r: number, rot: number, fill: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.74, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.lineWidth = Math.max(1.2, r * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.76);
      ctx.bezierCurveTo(r * 0.36, -r * 0.3, -r * 0.36, r * 0.3, 0, r * 0.76);
      ctx.stroke();
      ctx.restore();
    };

    const cup = () => {
      const w = cupW();
      const h = w * 0.6;
      const x = gameState.current.cupX - w / 2;
      const y = gameState.current.H - h - 18;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w * 0.84, y + h);
      ctx.lineTo(x + w * 0.16, y + h);
      ctx.closePath();
      ctx.fillStyle = '#1D1B18';
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#B38D52';
      ctx.fillRect(x, y + h * 0.3, w, h * 0.16);
      ctx.restore();

      ctx.strokeStyle = '#1D1B18';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x + w * 0.93, y + h * 0.42, h * 0.25, -Math.PI / 2, Math.PI / 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - w * 0.08, y + h + 8);
      ctx.lineTo(x + w * 1.08, y + h + 8);
      ctx.stroke();
    };

    const draw = () => {
      const { W, H, items, flash } = gameState.current;
      ctx.clearRect(0, 0, W, H);

      ctx.fillStyle = '#ECE6DD';
      ctx.fillRect(0, H - 8, W, 8);

      if (flash > 0) {
        ctx.globalAlpha = flash * 0.4;
        ctx.fillStyle = '#B13B28';
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }

      for (const it of items) {
        if (it.type === 'stone') {
          ctx.fillStyle = '#6E6861';
          ctx.beginPath();
          for (let k = 0; k < 7; k++) {
            const a = it.rot + (k / 7) * 6.283;
            const rr = it.r * (k % 2 ? 0.8 : 1);
            ctx.lineTo(it.x + Math.cos(a) * rr, it.y + Math.sin(a) * rr);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          bean(
            it.x,
            it.y,
            it.type === 'gold' ? 11 : 10,
            it.rot,
            it.type === 'gold' ? '#B38D52' : '#6B4026'
          );
        }
      }

      cup();
    };

    const endGame = () => {
      gameState.current.running = false;
      gameState.current.items = [];
      const finalScore = gameState.current.score;
      const prev = getBestScore('catch');
      const newBest = Math.max(prev, finalScore);
      setBestScore('catch', newBest);
      setBest(newBest);
      setIsPlaying(false);
      setIsOver(true);
      sfx.over();
      buzz(30);
    };

    const step = (dt: number) => {
      const s = gameState.current;
      s.tt += dt;

      if (s.keys) {
        s.targetX = Math.max(0, Math.min(s.W, s.targetX + s.keys * 420 * dt));
      }
      s.cupX += (s.targetX - s.cupX) * Math.min(1, dt * 14);

      s.spawn -= dt;
      if (s.spawn <= 0) {
        s.spawn = Math.max(0.32, 0.85 - s.tt * 0.012);
        const r = Math.random();
        const type: 'gold' | 'bean' | 'stone' = r < 0.12 ? 'gold' : r < 0.3 ? 'stone' : 'bean';
        s.items.push({
          type,
          x: 18 + Math.random() * (s.W - 36),
          y: -20,
          r: type === 'stone' ? 11 : 10,
          rot: Math.random() * 6.28,
          vr: (Math.random() - 0.5) * 4,
          vy: 130 + s.tt * 5 + Math.random() * 70
        });
      }

      const w = cupW();
      const top = s.H - w * 0.6 - 18;

      for (let i = s.items.length - 1; i >= 0; i--) {
        const it = s.items[i];
        it.y += it.vy * dt;
        it.rot += it.vr * dt;

        if (
          it.y + it.r >= top &&
          it.y - it.r <= top + 16 &&
          Math.abs(it.x - s.cupX) < w / 2 + 4
        ) {
          s.items.splice(i, 1);
          if (it.type === 'stone') {
            s.lives--;
            setLives(s.lives);
            s.flash = 0.35;
            sfx.bad();
            buzz(40);
            if (s.lives <= 0) {
              endGame();
              return;
            }
          } else {
            s.score += it.type === 'gold' ? 3 : 1;
            setScore(s.score);
            sfx.blip(it.type === 'gold');
            buzz(5);
          }
        } else if (it.y - it.r > s.H) {
          s.items.splice(i, 1);
        }
      }

      s.flash = Math.max(0, s.flash - dt);
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;

      if (gameState.current.running) {
        step(dt);
      }
      draw();
    };

    raf = requestAnimationFrame(frame);

    const toX = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      gameState.current.targetX = Math.max(
        0,
        Math.min(gameState.current.W, (e.clientX - r.left) * (gameState.current.W / r.width))
      );
    };

    const handlePointerDown = (e: PointerEvent) => {
      toX(e);
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {}
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        gameState.current.keys = -1;
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        gameState.current.keys = 1;
        e.preventDefault();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        gameState.current.keys = 0;
      }
    };

    const handleResize = () => {
      const oldW = gameState.current.W;
      size();
      gameState.current.cupX = gameState.current.targetX =
        gameState.current.cupX * (gameState.current.W / (oldW || gameState.current.W));
    };

    cv.addEventListener('pointerdown', handlePointerDown);
    cv.addEventListener('pointermove', toX);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', handlePointerDown);
      cv.removeEventListener('pointermove', toX);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('resize', handleResize);
    };
  }, [getBestScore, setBestScore]);

  const ptsText = countWord(score, '1 point', '{n} points', ['نقطة واحدة', 'نقطتان', '{n} نقاط', '{n} نقطة'], isAr ? 'ar' : 'en');

  return (
    <div className="sheet-content-inner">
      <div className="stats">
        <span>
          {t('score')}
          <b>{score}</b>
        </span>
        <span>
          {t('lives')}
          <b>{lives}</b>
        </span>
        <span>
          {t('best')}
          <b>{best}</b>
        </span>
      </div>

      <div className="cb-wrap">
        <canvas ref={cvRef} id="cbCanvas" tabIndex={0} aria-label={t('catchAria')} />

        {!isPlaying && (
          <div className="cb-over" id="cbOver">
            <p className="win-k">{isOver ? t('gameOver') : t('gCatch')}</p>
            {isOver ? (
              <>
                <p className="cb-big">{ptsText}</p>
                <p className="cb-txt">{score > best ? t('newBest') : t('yourBest', { n: best })}</p>
                <button className="btn" type="button" onClick={startGame}>
                  <Icon name="i-restart" />
                  <span>{t('playAgain')}</span>
                </button>
              </>
            ) : (
              <>
                <p className="cb-txt">{t('catchHow')}</p>
                <button className="btn" type="button" onClick={startGame}>
                  <Icon name="i-play" />
                  <span>{t('start')}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
