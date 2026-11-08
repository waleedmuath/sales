import React, { useState, useRef, useCallback } from 'react';
import { useApp } from '../../hooks/useApp';
import { SYM_IDS } from '../../constants/cafe';
import { sfx } from '../../utils/sfx';
import { buzz, fmtT, countWord } from '../../utils/helpers';
import { Icon } from '../Icon';
import confetti from 'canvas-confetti';

interface CardItem {
  uid: number;
  id: string;
  name: string;
}

const createDeck = (names: string[]): CardItem[] => {
  const deck: CardItem[] = [];
  let uid = 0;
  SYM_IDS.forEach((id, i) => {
    const name = names[i] || id;
    deck.push({ uid: uid++, id, name });
    deck.push({ uid: uid++, id, name });
  });

  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
};

export const MatchGame: React.FC = () => {
  const { t, isAr } = useApp();
  const names = (t('syms') || 'Coffee cup|Coffee bean|Croissant|Cookie|Cherry|Moka pot').split('|');

  const [cards, setCards] = useState<CardItem[]>(() => createDeck(names));
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [doneIds, setDoneIds] = useState<number[]>([]);
  const [moves, setMoves] = useState<number>(0);
  const [pairs, setPairs] = useState<number>(0);
  const [elapsed, setElapsed] = useState<number>(0);
  const [isWon, setIsWon] = useState<boolean>(false);

  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const lockRef = useRef<boolean>(false);

  const initGame = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    startTimeRef.current = null;
    lockRef.current = false;

    setFlippedIds([]);
    setDoneIds([]);
    setMoves(0);
    setPairs(0);
    setElapsed(0);
    setIsWon(false);
    setCards(createDeck(names));
  }, [names]);

  const onStartTimer = useCallback(() => {
    if (startTimeRef.current === null) {
      startTimeRef.current = Date.now();
      timerRef.current = window.setInterval(() => {
        if (startTimeRef.current !== null) {
          setElapsed((Date.now() - startTimeRef.current) / 1000);
        }
      }, 250);
    }
  }, []);

  const handleCardClick = useCallback((card: CardItem) => {
    if (lockRef.current || isWon) return;
    if (flippedIds.includes(card.uid) || doneIds.includes(card.uid)) return;

    onStartTimer();
    buzz(5);

    if (flippedIds.length === 0) {
      setFlippedIds([card.uid]);
      return;
    }

    if (flippedIds.length === 1) {
      const firstUid = flippedIds[0];
      const firstCard = cards.find(c => c.uid === firstUid)!;
      setFlippedIds([firstUid, card.uid]);
      setMoves(m => m + 1);

      if (firstCard.id === card.id) {
        const newDone = [...doneIds, firstUid, card.uid];
        setDoneIds(newDone);
        setFlippedIds([]);
        const newPairs = pairs + 1;
        setPairs(newPairs);
        buzz(14);
        sfx.pop();

        if (newPairs === SYM_IDS.length) {
          if (timerRef.current) clearInterval(timerRef.current);
          setIsWon(true);
          sfx.success();
          try {
            confetti({ particleCount: 60, spread: 60, origin: { y: 0.7 } });
          } catch {}
        }
      } else {
        lockRef.current = true;
        setTimeout(() => {
          setFlippedIds([]);
          lockRef.current = false;
          sfx.flip();
        }, 820);
      }
    }
  }, [cards, doneIds, flippedIds, isWon, onStartTimer, pairs]);

  const movesText = countWord(moves, '1 move', '{n} moves', ['حركة واحدة', 'حركتان', '{n} حركات', '{n} حركة'], isAr ? 'ar' : 'en');

  return (
    <div className="sheet-content-inner">
      <div className="stats">
        <span>
          {t('moves')}
          <b>{moves}</b>
        </span>
        <span>
          {t('pairs')}
          <b>{pairs}/6</b>
        </span>
        <span>
          {t('time')}
          <b>{fmtT(elapsed)}</b>
        </span>
      </div>

      <div className="mt-wrap">
        <div className="mt-grid" id="mtGrid">
          {cards.map(card => {
            const isFlipped = flippedIds.includes(card.uid);
            const isDone = doneIds.includes(card.uid);
            const isUp = isFlipped || isDone;

            return (
              <button
                key={card.uid}
                className={`mt-card ${isUp ? 'up' : ''} ${isDone ? 'done' : ''}`}
                type="button"
                aria-label={isUp ? card.name : t('faceDown')}
                disabled={isDone}
                onClick={() => handleCardClick(card)}
              >
                <span className="mt-inner">
                  <span className="mt-face mt-back">
                    <span className="mt-em" />
                  </span>
                  <span className="mt-face mt-front">
                    <Icon name={card.id} className="mt-sym" />
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {isWon && (
          <div className="mt-win" id="mtWin">
            <div>
              <p className="win-k">{t('allPairs')}</p>
              <p className="win-big">
                {movesText} · {fmtT(elapsed)}
              </p>
              <button className="btn" type="button" onClick={initGame}>
                <Icon name="i-restart" />
                <span>{t('playAgain')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <button className="btn btn-tint" type="button" id="mtReset" onClick={initGame}>
        <Icon name="i-restart" />
        <span>{t('shuffle')}</span>
      </button>
    </div>
  );
};
