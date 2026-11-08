import { $, debounce, esc, fmtNum, icon, initials, timeAgo, toast } from '../lib/dom.js';
import { api } from '../services/api.js';
import { openCustomer } from '../ui/customer.js';

const PAGE = 30;

/** Customers page: search by name or member code, tap one to open their card. */
export function mountCustomers(root) {
  root.innerHTML = `
    <div class="page">
      <h2 class="sec-h">العملاء</h2>
      <label class="field" style="margin-bottom:12px"><span class="sr">بحث</span>
        <input id="cq" type="search" placeholder="ابحث بالاسم أو رمز العضوية" autocomplete="off" aria-label="بحث"></label>
      <p class="muted" id="cTotal" style="margin:0 4px 8px;font-size:13px" aria-live="polite"></p>
      <div class="rows" id="cList"></div>
      <div style="margin-top:12px;text-align:center"><button class="btn tint" type="button" id="cMore" hidden>عرض المزيد</button></div>
    </div>`;
  const list = $('#cList', root);
  const more = $('#cMore', root);
  const total = $('#cTotal', root);
  let q = '';
  let shown = 0;
  let seq = 0;
  let disposed = false;

  const rowHTML = c => `
    <button class="row" type="button" data-m="${esc(c.member)}">
      <span class="avatar" aria-hidden="true">${esc(initials(c.name))}</span>
      <span class="row-main"><b>${esc(c.name || 'ضيف بدون اسم')}</b><small class="mono">${esc(c.member)}</small></span>
      <span style="text-align:end"><span class="pill ${c.rewards ? 'gold' : ''}">${fmtNum(Math.min(c.stamps, c.goal))}/${fmtNum(c.goal)}</span><br><small class="muted">${timeAgo(c.lastSeenAt)}</small></span>
      ${icon('i-chev', 'flip')}
    </button>`;

  async function load(reset) {
    const mine = ++seq;
    if (reset) { shown = 0; list.innerHTML = ''; }
    try {
      const out = await api.customers({ q, limit: PAGE, offset: shown });
      if (disposed || mine !== seq) return;
      list.insertAdjacentHTML('beforeend', out.customers.map(rowHTML).join(''));
      shown += out.customers.length;
      more.hidden = shown >= out.total;
      total.textContent = out.total ? `${fmtNum(out.total)} عميل` : '';
      if (!out.total) list.innerHTML = `<p class="empty">${q ? 'لا يوجد عميل بهذا الاسم أو الرمز.' : 'لا يوجد عملاء بعد. سيظهر العميل هنا بعد مسح بطاقته لأول مرة.'}</p>`;
    } catch (err) {
      if (!disposed) toast(err.message, true);
    }
  }

  $('#cq', root).addEventListener('input', debounce(e => { q = e.target.value.trim(); load(true); }, 250));
  more.addEventListener('click', () => load(false));
  list.addEventListener('click', e => {
    const row = e.target.closest('[data-m]');
    if (!row) return;
    openCustomer({ member: row.dataset.m, onChange: () => load(true) });
  });
  load(true);

  return () => { disposed = true; };
}
