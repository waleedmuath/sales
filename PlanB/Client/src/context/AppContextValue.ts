import { createContext } from 'react';
import type { Language, ThemeMode, UserPrefs, UserProfile, SheetType, PagerStatus } from '../types';
import type { ActiveOrder, Server } from './useServer';

export type RevealOrigin = { x: number; y: number; r: number };
/* how the sheet body enters when it changes while open */
export type SheetAnim = 'fwd' | 'back' | null;

export interface AppContextType {
  // Preferences
  prefs: UserPrefs;
  setTheme: (theme: ThemeMode, fromEl?: HTMLElement | null) => void;
  setLang: (lang: Language) => void;
  setSound: (sound: boolean) => void;
  setVib: (vib: boolean) => void;
  isAr: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
  L: <T extends { en: string; ar: string }>(obj?: T | null) => string;

  // The Backend: branch, menu, account, orders, cart, table session
  server: Server;
  profile: UserProfile;
  signedIn: boolean;
  displayName: string;
  userInitials: string;

  // Table (from the sticker's ?t=), or null when the app was not opened at a table
  tableNumber: string | null;

  // Pager & Notification
  pagerStatus: PagerStatus;
  activeOrder: ActiveOrder | null;
  notifVisible: boolean;
  dismissNotif: () => void;
  markOrderCollected: () => void;

  // Sheets
  activeSheet: SheetType | null;
  sheetHistory: SheetType[];
  sheetContext: Record<string, unknown>;
  sheetAnim: SheetAnim;
  sheetOrigin: RevealOrigin;
  openSheet: (sheet: SheetType, context?: Record<string, unknown>, from?: HTMLElement | null) => void;
  closeSheet: () => void;
  sheetBack: () => void;

  // Profile Modal (Circular Reveal)
  profileModalOpen: boolean;
  profileModalClosing: boolean;
  profileOrigin: RevealOrigin;
  openProfileModal: (fromEl?: HTMLElement | null) => void;
  closeProfileModal: () => void;

  // Toast
  toastMsg: string;
  toastId: number;
  showToast: (msg: string) => void;

  // Scores
  getBestScore: (game: string) => number;
  setBestScore: (game: string, score: number) => void;
}

export const AppContext = createContext<AppContextType | null>(null);

