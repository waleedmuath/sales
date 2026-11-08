import type { PagerStatus } from '../types';

/*
  Link to the system's relay (PlanA/system, data/server). The guest's phone reports what happens at
  the table and reads back the status of the table's order, so the pager follows what the staff do.
  Everything here is best effort: with no relay reachable the app behaves exactly as before.
  Set VITE_SYSTEM_URL to point a production build at the relay.
*/
const BASE: string = import.meta.env.VITE_SYSTEM_URL ?? (import.meta.env.DEV ? 'http://localhost:5175' : '');

export interface RemotePager {
  status: PagerStatus;
  no: number;
}

export const bridge = {
  enabled: BASE !== '',

  emit(type: 'scan' | 'feedback' | 'collected', payload: Record<string, unknown>): void {
    if (!BASE) return;
    fetch(`${BASE}/api/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, payload }),
      keepalive: true
    }).catch(() => {});
  },

  /** Stamps on this member's card as the café counted them: 0 for a card it has not met, null when it cannot be reached. */
  async stamps(member: string): Promise<number | null> {
    if (!BASE) return null;
    try {
      const res = await fetch(`${BASE}/api/points?m=${encodeURIComponent(member)}`, { cache: 'no-store' });
      const body = (await res.json()) as { points: number | null; stamps?: number };
      return body.points === null ? 0 : (body.stamps ?? 0);
    } catch {
      return null;
    }
  },

  /** Status of the table's active order, or null when there is none. */
  async pager(table: string): Promise<RemotePager | null> {
    if (!BASE) return null;
    try {
      const res = await fetch(`${BASE}/api/pager?table=${encodeURIComponent(table)}`, { cache: 'no-store' });
      const body = (await res.json()) as { status: PagerStatus | null; no?: number };
      return body.status && body.status !== 'done' ? { status: body.status, no: body.no ?? 0 } : null;
    } catch {
      return null;
    }
  }
};
