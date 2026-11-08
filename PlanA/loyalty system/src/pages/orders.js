import { $, clock, esc, fmtNum, icon, timeAgo, toast } from '../lib/dom.js';
import { cue } from '../lib/feel.js';
import { api } from '../services/api.js';
import { confirmBox } from '../ui/sheet.js';

/*
  The orders board. Orders arrive from the customer sheet (scan -> pick items -> register). The cashier moves each
  one along; "ready" rings the guest's pager on their phone. A second view keeps today's log.
*/
const POLL_MS = 4000;
const COLUMNS = [
  { status: 'received', title: 'جديدة' },
  { status: 'preparing', title: 'قيد التحضير' },
  { status: 'ready', title: 'جاهزة — بانتظار الاستلام' }
];
const STATUS_LABEL = { received: 'جديد', preparing: 'قيد التحضير', ready: 'جاهز', done: 'سُلّم' };

export function mountOrders(root, { onActive }) {
  let view = 'active';  // 'active' | 'log'
  let orders = [];
  let seen = null;      // ids already on the board, to flag and chime for new ones
  let disposed = false;
  let timer = 0;
  let loading = false;

  root.innerHTML = `
    <div class="page">
      <div class="filters" id="oView" role="group" aria-label="العرض" style="margin-top:6px">
        <button class="chip" type="button" data-v="active" aria-pressed="true">الطلبات الحالية</button>
        <button class="chip" type="button" data-v="log" aria-pressed="false">سجل الطلبات</button>
      </div>
      <div id="oBoard" aria-live="polite"></div>
    </div>`;
  const board = $('#oBoard', root);

  const lines = o => o.items.map(l => `<li><span>${esc(l.ar)}</span><span class="num">× ${fmtNum(l.q)}</span></li>`).join('');

  function card(o, fresh) {
    const who = o.name || 'ضيف';
    const actions = {
      received: `<button class="btn" type="button" data-set="preparing">بدء التحضير</button><button class="btn gold" type="button" data-set="ready">${icon('i-bell')}<span>جاهز — رنّ البيجر</span></button>`,
      preparing: `<button class="btn gold" type="button" data-set="ready">${icon('i-bell')}<span>جاهز — رنّ البيجر</span></button>`,
      ready: `<button class="btn" type="button" data-set="done">${icon('i-check')}<span>تم التسليم</span></button><button class="btn tint" type="button" data-set="ready" data-ring>${icon('i-bell')}<span>رنّ مجدداً</span></button>`
    }[o.status] || '';
    return `<article class="card ord${fresh ? ' fresh' : ''}" data-id="${esc(o.id)}">
      <div class="ord-top"><span class="ord-no num">#${fmtNum(o.dayNo)}</span>
        <div class="grow"><b>${esc(who)}</b><small>${o.table ? `طاولة ${esc(o.table)} · ` : ''}${timeAgo(o.at)}</small></div>
        <span class="status-pill ${o.status}">${STATUS_LABEL[o.status]}</span></div>
      <ul>${lines(o)}</ul>
      ${o.note ? `<p class="ord-note">${esc(o.note)}</p>` : ''}
      <div class="ord-foot"><span class="num">${o.total.toFixed(2)} د.أ</span>${o.status === 'received' ? '<button class="link" type="button" data-cancel>إلغاء الطلب</button>' : ''}</div>
      ${actions ? `<div class="ord-actions">${actions}</div>` : ''}
    </article>`;
  }

  function paint() {
    if (view === 'log') {
      board.innerHTML = orders.length
        ? `<div class="rows" style="margin-top:8px">${orders.map(o => `<div class="row"><span class="ord-no num" style="min-width:40px;height:40px;font-size:16px">#${fmtNum(o.dayNo)}</span>
            <span class="row-main"><b>${esc(o.name || 'ضيف')}</b><small>${esc(o.items.map(l => `${l.ar}${l.q > 1 ? ` ×${l.q}` : ''}`).join('، '))}</small></span>
            <span style="text-align:end"><span class="status-pill ${o.status}">${STATUS_LABEL[o.status]}</span><br><small class="muted">${clock(o.at)} · ${o.total.toFixed(2)}</small></span></div>`).join('')}</div>`
        : '<p class="empty">لا توجد طلبات بعد.</p>';
      return;
    }
    const html = COLUMNS.map(col => {
      const rows = orders.filter(o => o.status === col.status).reverse(); // oldest first: that is the next one to make
      return rows.length ? `<section class="board-col"><h2 class="sec-h">${col.title} · ${fmtNum(rows.length)}</h2>${rows.map(o => card(o, seen && !seen.has(o.id))).join('')}</section>` : '';
    }).join('');
    board.innerHTML = html || '<p class="empty">لا توجد طلبات حالية.<br>سجّل طلباً من تبويب «مسح».</p>';
  }

  async function load() {
    if (loading || disposed) return;
    loading = true;
    try {
      const out = await api.orders(view === 'log' ? { all: 1, limit: 80 } : { limit: 100 });
      if (disposed) return;
      orders = out.orders;
      if (view === 'active') {
        const ids = new Set(orders.map(o => o.id));
        if (seen && orders.some(o => !seen.has(o.id))) cue.scan();
        paint();
        seen = ids;
        onActive?.(orders.length);
      } else {
        paint();
      }
    } catch (err) {
      if (!disposed && !orders.length) board.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    } finally {
      loading = false;
    }
  }

  $('#oView', root).addEventListener('click', e => {
    const b = e.target.closest('[data-v]');
    if (!b || b.dataset.v === view) return;
    view = b.dataset.v;
    root.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    orders = [];
    board.innerHTML = '<p class="empty">جارٍ التحميل…</p>';
    load();
  });

  board.addEventListener('click', async e => {
    const el = e.target.closest('.ord');
    if (!el) return;
    const id = el.dataset.id;
    try {
      const set = e.target.closest('[data-set]');
      if (set) {
        const status = set.dataset.set;
        set.disabled = true;
        await api.setOrderStatus(id, status);
        if (status === 'ready') { cue.success(); toast(set.hasAttribute('data-ring') ? 'تم تنبيه العميل مجدداً' : 'تم تنبيه العميل: طلبه جاهز'); }
        await load();
      } else if (e.target.closest('[data-cancel]')) {
        if (!await confirmBox('إلغاء هذا الطلب وسحب الختم الذي أُضيف به؟', { ok: 'إلغاء الطلب', cancel: 'رجوع', danger: true, title: 'إلغاء الطلب' })) return;
        await api.cancelOrder(id);
        toast('تم إلغاء الطلب');
        await load();
      }
    } catch (err) {
      cue.bad();
      toast(err.message, true);
      load();
    }
  });

  load();
  timer = setInterval(load, POLL_MS);
  return () => { disposed = true; clearInterval(timer); };
}
