import { useEffect, useMemo, useState } from 'react';
import { CAFE } from '../constants/cafe';
import { cardText, memberId, qrSvg } from '../services/loyalty';
import { bridge } from '../services/bridge';
import { useApp } from './useApp';

const REFRESH_MS = 15_000;

/**
 * The guest's loyalty card: their own member code, the QR that shows it to the cashier, and the stamps
 * the café has counted. Until the café answers (or when it is not reachable) the sample stamps stay.
 */
export function useLoyalty() {
  const { profile } = useApp();
  const member = useMemo(() => memberId(), []);
  const { goal } = CAFE.loyalty;
  const [stamps, setStamps] = useState(CAFE.loyalty.stamps);

  useEffect(() => {
    if (!bridge.enabled) return;
    let alive = true;
    const load = async () => {
      const n = await bridge.stamps(member);
      if (alive && n !== null) setStamps(n);
    };
    void load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [member]);

  const qr = useMemo(() => qrSvg(cardText(profile, member)), [profile, member]);
  return { member, stamps, goal, qr };
}
