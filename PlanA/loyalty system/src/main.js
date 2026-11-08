import './styles/app.css';
import { $, esc, icon } from './lib/dom.js';
import { api } from './services/api.js';
import { session } from './services/session.js';
import { app } from './state.js';
import { mountCustomers } from './pages/customers.js';
import { mountFeedback } from './pages/feedback.js';
import { mountLogin } from './pages/login.js';
import { mountMenu } from './pages/menu.js';
import { mountOrders } from './pages/orders.js';
import { mountScan } from './pages/scan.js';
import { closeSheet } from './ui/sheet.js';

/*
  Shell: a header, the page for the current tab, and the tab bar. Pages are mounted into #page and return a
  cleanup function. The manager's tabs (menu, feedback) show only for a manager key.
*/
const root = $('#app');

const TABS = [
  { id: 'scan', label: 'مسح', icon: 'i-scan', mount: mountScan },
  { id: 'orders', label: 'الطلبات', icon: 'i-receipt', mount: mountOrders },
  { id: 'customers', label: 'العملاء', icon: 'i-users', mount: mountCustomers },
  { id: 'menu', label: 'القائمة', icon: 'i-book', mount: mountMenu, manager: true },
  { id: 'feedback', label: 'التقييمات', icon: 'i-box', mount: mountFeedback, manager: true }
];

let cleanup = null;
let unread = 0;
let active = 0;

const visibleTabs = () => TABS.filter(t => !t.manager || session.isManager());
const currentId = () => {
  const id = location.hash.replace(/^#\/?/, '');
  return visibleTabs().some(t => t.id === id) ? id : 'scan';
};

function setUnread(n) {
  unread = n || 0;
  const badge = $('#tab-feedback .badge');
  if (badge) { badge.textContent = unread > 99 ? '99+' : String(unread); badge.hidden = !unread; }
}

function setActive(n) {
  active = n || 0;
  const badge = $('#tab-orders .badge');
  if (badge) { badge.textContent = active > 99 ? '99+' : String(active); badge.hidden = !active; }
}

function renderShell() {
  const tabs = visibleTabs();
  root.innerHTML = `
    <div class="shell">
      <header class="top">
        <img src="emblem.png" alt="" width="30" height="31">
        <h1>معروف</h1>
        <span class="chip-role">${session.isManager() ? 'مدير' : 'كاشير'}</span>
        <button class="icon-btn" type="button" id="logout" aria-label="تسجيل الخروج">${icon('i-out', 'flip')}</button>
      </header>
      <main id="page"></main>
    </div>
    <nav class="tabbar" aria-label="الأقسام"><div class="tabbar-in">
      ${tabs.map(t => `<button class="tab" type="button" id="tab-${t.id}" data-tab="${t.id}">${icon(t.icon)}<span>${t.label}</span>${t.id === 'feedback' ? `<span class="badge" hidden>${unread}</span>` : t.id === 'orders' ? `<span class="badge" hidden>${active}</span>` : ''}</button>`).join('')}
    </div></nav>`;
  $('#logout').addEventListener('click', () => session.clear());
  root.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { location.hash = `#/${b.dataset.tab}`; }));
}

function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  closeSheet();
  const id = currentId();
  root.querySelectorAll('.tab').forEach(b => {
    if (b.dataset.tab === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const tab = TABS.find(t => t.id === id);
  const page = $('#page');
  page.innerHTML = '';
  window.scrollTo(0, 0);
  cleanup = tab.mount(page, {
    onStats: s => { setActive(s.activeOrders); if (session.isManager()) setUnread(s.unreadFeedback); },
    onUnread: setUnread,
    onActive: setActive
  });
  setUnread(unread);
  setActive(active);
}

async function start() {
  if (cleanup) { cleanup(); cleanup = null; }
  closeSheet();
  const s = session.get();
  if (!s) {
    mountLogin(root, start);
    return;
  }
  try {
    // the server is the authority on the role, so a changed key is noticed on the next start
    const role = await api.login(s.key);
    if (role !== s.role) session.set(s.key, role);
    app.config = await api.config();
  } catch (err) {
    if (!session.get()) { start(); return; }
    root.innerHTML = `<div class="login"><div class="login-card"><p class="notice bad">${icon('i-alert')}<span>${esc(err.message)}</span></p><button class="btn block" type="button" id="retry">إعادة المحاولة</button></div></div>`;
    $('#retry').addEventListener('click', start);
    return;
  }
  renderShell();
  route();
}

window.addEventListener('hashchange', () => { if (session.get() && $('#page')) route(); });
session.onChange(s => { if (!s) start(); });
start();
