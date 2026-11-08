import './styles/app.css';
import { $ } from './lib/dom.js';
import { tryFullscreen } from './lib/fullscreen.js';
import { CAFE } from './config.js';
import { syncRemoteConfig } from './services/remote.js';
import { api } from './services/api.js';
import { memberId, startLoyaltySync } from './services/loyalty.js';
import { layers, ui } from './ui/state.js';
import { applyLang, applyTheme, checkAssets, getTable, initLinks, initRows, loadBrandIcons, syncProfileCell } from './ui/shell.js';
import { closeProfile, initProfile, renderProfile } from './ui/profile-view.js';
import { closeSheet, initSheet } from './ui/sheet.js';
import { initBanner } from './ui/banner.js';
import { initNotif, startPagerSync, tickPager } from './ui/pager.js';
import { runIntro } from './ui/intro.js';

/* ---------- boot ---------- */
CAFE.loyalty.member = memberId();
ui.appEl = $('#app'); ui.viewEl = $('#profile');
applyTheme();
applyLang();
runIntro();
checkAssets();
initLinks();
syncProfileCell();
initRows();
initSheet();
initProfile();
initBanner();
loadBrandIcons();
initNotif();
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (layers.sheet) closeSheet(); else if (layers.profile) closeProfile();
});
setInterval(tickPager, 1000);
tickPager();

/* the first tap anywhere asks for fullscreen, like the app it stands in for */
const goFullscreen = () => tryFullscreen();
window.addEventListener('pointerdown', goFullscreen, { once: true, passive: true });
window.addEventListener('touchstart', goFullscreen, { once: true, passive: true });

/* ---------- the café server ---------- */
// tell the café this table was opened, once per visit
try {
  if (!sessionStorage.getItem('marouf.scan')) {
    sessionStorage.setItem('marouf.scan', '1');
    api.event('scan', { table: getTable() });
  }
} catch (e) {}
void syncRemoteConfig(() => { initLinks(); if (layers.profile) renderProfile(true); });
startLoyaltySync();
startPagerSync();
void api.flushOutbox();
