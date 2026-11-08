import React, { useState, useRef, useCallback } from 'react';
import { useApp } from '../../hooks/useApp';
import { sfx } from '../../utils/sfx';
import { buzz, fmtT } from '../../utils/helpers';
import { Icon } from '../Icon';
import confetti from 'canvas-confetti';

const makeSudoku = () => {
  const sh = <T,>(a: T[]): T[] => {
    const arr = [...a];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const digits = sh([1, 2, 3, 4, 5, 6]);
  const rows = sh([0, 1, 2]).flatMap(band => sh([0, 1]).map(r => band * 2 + r));
  const cols = sh([0, 1]).flatMap(stack => sh([0, 1, 2]).map(c => stack * 3 + c));
  const sol: number[] = [];

  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const R = rows[r];
      sol.push(digits[(3 * (R % 2) + Math.floor(R / 2) + cols[c]) % 6]);
    }
  }

  const allIndices = Array.from({ length: 36 }, (_, i) => i);
  const holes = new Set(sh(allIndices).slice(0, 20));
  return sol.map((v, i) => (holes.has(i) ? 0 : v));
};

export const SudokuGame: React.FC = () => {
  const { t, getBestScore, setBestScore } = useApp();

  const [initialData] = useState(() => {
    const puzzle = makeSudoku();
    return {
      grid: puzzle,
      given: puzzle.map(v => v > 0)
    };
  });

  const [grid, setGrid] = useState<number[]>(initialData.grid);
  const [given, setGiven] = useState<boolean[]>(initialData.given);
  const [selected, setSelected] = useState<number>(-1);
  const [elapsed, setElapsed] = useState<number>(0);
  const [solved, setSolved] = useState<boolean>(false);
  const [wins, setWins] = useState<number>(() => getBestScore('sudoku'));

  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);

  const fresh = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    startTimeRef.current = null;
    setElapsed(0);
    setSolved(false);
    setSelected(-1);

    const puzzle = makeSudoku();
    setGrid(puzzle);
    setGiven(puzzle.map(v => v > 0));
  }, []);

  const box = (i: number) =>
    Math.floor(Math.floor(i / 6) / 2) * 2 + Math.floor((i % 6) / 3);

  const peers = useCallback((i: number, j: number) =>
    i !== j &&
    (Math.floor(i / 6) === Math.floor(j / 6) ||
      i % 6 === j % 6 ||
      box(i) === box(j)), []);

  const onStartTimer = useCallback(() => {
    if (!startTimeRef.current) {
      startTimeRef.current = Date.now();
      timerRef.current = window.setInterval(() => {
        if (startTimeRef.current !== null) {
          setElapsed((Date.now() - startTimeRef.current) / 1000);
        }
      }, 500);
    }
  }, []);

  const put = useCallback((n: number) => {
    if (selected < 0 || given[selected] || solved) return;

    onStartTimer();

    const next = [...grid];
    next[selected] = n;
    setGrid(next);
    buzz(4);

    const clash = n > 0 && next.some((w, j) => w === n && peers(selected, j));
    if (clash) {
      sfx.bad();
    }

    const filled = next.filter(v => v > 0).length;
    let anyBad = false;
    next.forEach((v, i) => {
      if (v > 0 && next.some((w, j) => w === v && peers(i, j))) {
        anyBad = true;
      }
    });

    if (filled === 36 && !anyBad && !solved) {
      setSolved(true);
      if (timerRef.current) clearInterval(timerRef.current);
      setSelected(-1);
      const newWins = wins + 1;
      setWins(newWins);
      setBestScore('sudoku', newWins);
      sfx.success();
      buzz(30);
      try {
        confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
      } catch {}
    }
  }, [given, grid, onStartTimer, peers, selected, setBestScore, solved, wins]);

  const filledCount = grid.filter(v => v > 0).length;

  return (
    <div className="sheet-content-inner">
      <div className="stats">
        <span>
          {t('filled')}
          <b id="sdFill">{filledCount}/36</b>
        </span>
        <span>
          {t('time')}
          <b id="sdTime">{fmtT(elapsed)}</b>
        </span>
        <span>
          {t('solved')}
          <b id="sdWins">{wins}</b>
        </span>
      </div>

      <p className={`sheet-lead center ${solved ? 'sd-done' : ''}`} aria-live="polite">
        {solved ? t('sdSolved', { t: fmtT(elapsed) }) : t('sdLead')}
      </p>

      <div className="sd-grid" id="sdGrid" aria-label={t('sdBoard')}>
        {grid.map((v, i) => {
          const r = Math.floor(i / 6);
          const c = i % 6;
          const isGiven = given[i];
          const isSel = i === selected;
          const isPeer = selected >= 0 && peers(i, selected);
          const isBad = v > 0 && !isGiven && grid.some((w, j) => w === v && peers(i, j));

          return (
            <button
              key={i}
              className={`sd-cell ${isGiven ? 'given' : ''} ${isSel ? 'sel' : ''} ${isPeer ? 'peer' : ''} ${isBad ? 'bad' : ''} ${!isGiven && v > 0 ? 'user' : ''}`}
              type="button"
              style={{
                gridRow: r + 1 + Math.floor(r / 2),
                gridColumn: c + 1 + Math.floor(c / 3)
              }}
              onClick={() => {
                if (solved) return;
                setSelected(isGiven ? -1 : i);
                buzz(4);
              }}
            >
              {v || ''}
            </button>
          );
        })}
      </div>

      <div className="sd-pad">
        {[1, 2, 3, 4, 5, 6].map(n => (
          <button
            key={n}
            className="sd-key"
            type="button"
            onClick={() => put(n)}
          >
            {n}
          </button>
        ))}
        <button
          className="sd-key"
          type="button"
          aria-label={t('erase')}
          onClick={() => put(0)}
        >
          <Icon name="i-erase" />
        </button>
      </div>

      <button className="btn btn-tint" type="button" id="sdNew" onClick={fresh}>
        <Icon name="i-restart" />
        <span>{t('newPuzzle')}</span>
      </button>
    </div>
  );
};
