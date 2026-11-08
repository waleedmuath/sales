import { createContext } from 'react';
import type { Language, ThemeMode, UserPrefs, UserProfile, SheetType, PagerStatus } from '../types';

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

  // Profile
  profile: UserProfile;
  updateProfile: (partial: Partial<UserProfile>) => void;
  displayName: string;
  userInitials: string;

  // Table
  tableNumber: string;

  // Pager & Notification
  pagerStatus: PagerStatus;
  notifVisible: boolean;
  dismissNotif: () => void;
  restartDemoOrder: () => void;
  markOrderCollected: () => void;

  // Sheets
  activeSheet: SheetType | null;
  sheetHistory: SheetType[];
  sheetContext: Record<string, unknown>;
  openSheet: (sheet: SheetType, context?: Record<string, unknown>) => void;
  closeSheet: () => void;
  sheetBack: () => void;

  // Profile Modal (Circular Reveal)
  profileModalOpen: boolean;
  profileModalClosing: boolean;
  profileOrigin: { x: number; y: number; r: number };
  openProfileModal: (fromEl?: HTMLElement | null) => void;
  closeProfileModal: () => void;

  // Toast
  toastMsg: string;
  showToast: (msg: string) => void;

  // Scores
  getBestScore: (game: string) => number;
  setBestScore: (game: string, score: number) => void;
}

export const AppContext = createContext<AppContextType | null>(null);

