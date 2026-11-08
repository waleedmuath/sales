import { $, $$, clock, dayLabel, esc, fmtMoney, fmtNum, icon, initials, timeAgo, toast, uuid } from '../lib/dom.js';
import { cue } from '../lib/feel.js';
import { ApiError, api } from '../services/api.js';
import { allergenName, loadMenu, milkName, sweetName } from '../state.js';
import { openSheet } from './sheet.js';

/*
  The customer sheet: who the guest is, their card, and what the cashier does at the till.
  Opened by a scan (with the scan's result) or from the customers list (by member code).

    view  -> the card, allergies and preferences, then the ORDER: pick what the guest asked for and register it.
             One tap puts the order on the board, in the guest's history, adds the loyalty stamp and starts their pager.
             "free drink" appears when the card is full.
    done  -> confirmation, "ring the pager" shortcut, and a short window to cancel a mistaken order
*/
const kindLabel = { purchase: 'شراء', redeem: 'مشروب مجاني', welcome: 'هدية الترحيب' };

export function openCustomer({ member, scan, autoAdd = false, onChange, onClose }) {
  let c = scan ? scan.customer : null;
  let isNew = !!(scan && scan.isNew);
  let phase = 'view';
  let last = null;       // what the done screen can undo: { kind: 'order', id } or { kind: 'entry', entry }
  let order = null;      // the order just registered
  let message = '';
  let notice = '';       // a warning shown on the view screen
  let dupPending = false; // the server says a purchase was just added; the cashier may still add another
  let reqId = uuid();    // one id per tap, so a retried request cannot add two stamps or two orders
  let busy = false;
  let rewardJustReached = false;
  let sheetRef = null;
  let body = null;
  let menu = null;
  let cat = 0;
  const cart = new Map(); // item id -> quantity
  const form = { table: '', note: '' };

  const guestName = () => (c.name ? c.name : 'ضيف بدون اسم');
  const itemById = id => { for (const k of menu || []) for (const it of k.items) if (it.id === id) return it; return null; };
  const total = () => [...cart].reduce((s, [id, q]) => s + (itemById(id)?.price || 0) * q, 0);
  const count = () => [...cart.values()].reduce((s, q) => s + q, 0);
  const clash = it => (it.al || []).filter(a => c.allergies.includes(a));

  function stampsHTML(pop = false) {
    const goal = c.goal;
    const filled = Math.min(c.stamps, goal);
    let out = '';
    for (let k = 1; k <= goal; k++) {
      const on = k <= filled;
      const cls = on ? 'stamp on' : k === goal ? 'stamp free' : 'stamp';
      const popCls = on && pop && k === filled ? ' pop' : '';
      out += `<span class="${cls}${popCls}">${on ? icon('i-check') : k === goal ? 'مجاني' : fmtNum(k)}</span>`;
    }
    return `<div class="stamps" role="img" aria-label="${esc(`${filled} من ${goal} أختام`)}">${out}</div>
      <div class="stamp-meta"><span>${fmtNum(filled)} / ${fmtNum(goal)} أختام</span><span>${c.rewards ? `${fmtNum(c.rewards)} مشروب مجاني متاح` : `باقي ${fmtNum(Math.max(0, goal - c.stamps))}`}</span></div>`;
  }

  function badgesHTML() {
    const out = [];
    if (isNew) out.push('<span class="pill ok">عميل جديد</span>');
    if (c.birthday?.today) out.push(`<span class="pill gold">${icon('i-cake')} عيد ميلاده اليوم</span>`);
    else if (c.birthday?.thisMonth) out.push('<span class="pill gold">عيد ميلاده هذا الشهر</span>');
    return out.length ? `<div class="badges">${out.join('')}</div>` : '';
  }

  function allergiesHTML() {
    if (!c.allergies.length) return '<p class="muted" style="margin:4px 2px 10px;font-size:14px">لا توجد حساسية مسجلة على بطاقته.</p>';
    return `<div class="notice" style="margin:8px 0">${icon('i-alert')}<div><b>حساسية:</b> <span class="chips" style="display:inline-flex;margin-inline-start:4px">${c.allergies.map(a => `<span class="chip warn static">${esc(allergenName(a))}</span>`).join('')}</span></div></div>`;
  }

  function historyHTML() {
    if (!c.history.length) return '';
    return `<h3 class="sec-h">آخر العمليات</h3><div class="rows history">${c.history.slice(0, 8).map(h => `
      <div class="row"><div class="row-main"><b>${kindLabel[h.kind] || h.kind}${h.amount ? ` · ${fmtMoney(h.amount)}` : ''}</b><small>${esc(h.note || '')}</small></div>
      <small class="muted">${dayLabel(h.at)} ${clock(h.at)}</small></div>`).join('')}</div>`;
  }

  function itemsHTML() {
    if (!menu) return '<p class="empty" style="padding:18px">جارٍ تحميل القائمة…</p>';
    const items = menu[cat].items;
    if (!items.length) return '<p class="empty" style="padding:18px">لا توجد أصناف في هذا القسم.</p>';
    return items.map(it => {
      const q = cart.get(it.id) || 0;
      const bad = clash(it);
      const out = it.available === false;
      return `<div class="item-row${out ? ' out' : ''}" data-id="${esc(it.id)}">
        <div class="row-main"><b>${esc(it.ar)}${out ? ' <span class="pill">خلص</span>' : ''}</b>${bad.length ? `<small class="warn-t">${icon('i-alert')} يحتوي ${esc(bad.map(allergenName).join('، '))}</small>` : `<small>${Number(it.price).toFixed(2)}</small>`}</div>
        <div class="qty"><button class="mini" type="button" data-minus aria-label="إنقاص"${q ? '' : ' disabled'}>${icon('i-minus')}</button><span class="num" aria-live="polite">${fmtNum(q)}</span><button class="mini" type="button" data-plus aria-label="إضافة"${out ? ' disabled' : ''}>${icon('i-plus')}</button></div>
      </div>`;
    }).join('');
  }

  function sumHTML() {
    const n = count();
    return n ? `${fmtNum(n)} صنف · <b class="num">${total().toFixed(2)}</b> د.أ` : 'لم تُختر أصناف بعد';
  }

  function viewHTML() {
    const reward = c.rewards > 0
      ? `<div class="reward">${icon('i-gift')}<div><b>البطاقة مكتملة: مشروب مجاني</b><small>اضغط «استبدال» عند تسليمه للضيف.</small></div></div>` : '';
    return `
      <div class="cust-head"><span class="avatar lg" aria-hidden="true">${esc(initials(c.name))}</span>
        <div><h3>${esc(guestName())}</h3><small class="mono">${esc(c.member)}</small>${c.phone ? `<small class="mono" style="display:block">+${esc(c.phone)}</small>` : ''}</div></div>
      ${badgesHTML()}
      ${notice ? `<div class="notice bad" style="margin-bottom:10px">${icon('i-alert')}<span style="flex:1">${esc(notice)}</span>${dupPending ? '<button class="btn small" type="button" id="cForce">تسجيل شراء آخر</button>' : ''}</div>` : ''}
      ${reward}
      <div class="card">${stampsHTML()}</div>
      ${allergiesHTML()}
      <div class="facts">
        <div class="fact"><small>عدد المشتريات</small><b class="num">${fmtNum(c.points)}</b></div>
        <div class="fact"><small>آخر شراء</small><b>${c.lastPurchaseAt ? timeAgo(c.lastPurchaseAt) : '—'}</b></div>
        <div class="fact"><small>الحليب</small><b>${c.milk ? esc(milkName(c.milk)) : '—'}</b></div>
        <div class="fact"><small>السكر</small><b>${c.sweet ? esc(sweetName(c.sweet)) : '—'}</b></div>
      </div>

      <h3 class="sec-h">طلب العميل</h3>
      <div class="cat-tabs" role="tablist" aria-label="أقسام القائمة">${(menu || []).map((k, i) => `<button class="chip" role="tab" type="button" data-cat="${i}" aria-pressed="${i === cat}">${esc(k.ar)}</button>`).join('')}</div>
      <div class="rows" id="oItems">${itemsHTML()}</div>
      <div class="row2" style="margin-top:12px">
        <label class="field"><span>رقم الطاولة (اختياري)</span><input id="oTable" class="ltr" inputmode="numeric" maxlength="3" autocomplete="off" value="${esc(form.table)}"></label>
        <label class="field"><span>ملاحظة (اختياري)</span><input id="oNote" maxlength="80" value="${esc(form.note)}"></label>
      </div>
      <p class="order-sum" id="oSum" aria-live="polite">${sumHTML()}</p>
      <div class="actions">
        <button class="btn big gold" type="button" id="oSubmit"${count() ? '' : ' disabled'}>${icon('i-plus')}<span>تسجيل الطلب (+1 ختم)</span></button>
        ${c.rewards > 0 ? `<button class="btn" type="button" id="cRedeem">${icon('i-gift')}<span>استبدال مشروب مجاني</span></button>` : ''}
        <button class="link" type="button" id="cQuick">شراء سريع بدون أصناف (+1 ختم)</button>
      </div>
      ${historyHTML()}`;
  }

  function doneHTML() {
    return `
      <div class="done-box">
        <svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34"/><path d="M25 41l10 10 20-22"/></svg>
        <h3>${esc(message)}</h3>
        <p class="muted" style="margin:0">${esc(guestName())}</p>
      </div>
      ${rewardJustReached ? `<div class="reward">${icon('i-gift')}<div><b>اكتملت البطاقة</b><small>مشروبه القادم مجاني.</small></div></div>` : ''}
      <div class="card" style="margin-top:14px">${stampsHTML(true)}</div>
      <div class="actions">
        ${order ? `<button class="btn gold" type="button" id="cReady">${icon('i-bell')}<span>الطلب جاهز — رنّ البيجر</span></button>` : ''}
        <button class="btn" type="button" id="cDone">تم</button>
        ${last ? `<button class="btn tint" type="button" id="cUndo">${icon('i-undo')}<span>${last.kind === 'order' ? 'إلغاء هذا الطلب' : 'تراجع عن هذه العملية'}</span></button>` : ''}
      </div>`;
  }

  function paintItems() {
    $('#oItems', body).innerHTML = itemsHTML();
    $('#oSum', body).innerHTML = sumHTML();
    $('#oSubmit', body).disabled = !count();
  }

  function paint() {
    if (!body) return;
    body.innerHTML = phase === 'done' ? doneHTML() : viewHTML();
    if (phase === 'done') {
      $('#cDone', body).addEventListener('click', () => sheetRef.close());
      $('#cUndo', body)?.addEventListener('click', onUndo);
      $('#cReady', body)?.addEventListener('click', onReady);
      return;
    }
    $('#oSubmit', body).addEventListener('click', submitOrder);
    $('#cQuick', body).addEventListener('click', () => quickBuy());
    $('#cRedeem', body)?.addEventListener('click', onRedeem);
    $('#cForce', body)?.addEventListener('click', () => { dupPending = false; notice = ''; reqId = uuid(); quickBuy({ force: true }); });
    $('#oTable', body).addEventListener('input', e => { form.table = e.target.value; });
    $('#oNote', body).addEventListener('input', e => { form.note = e.target.value; });
    $$('[data-cat]', body).forEach(b => b.addEventListener('click', () => {
      cat = Number(b.dataset.cat);
      $$('[data-cat]', body).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      paintItems();
    }));
    $('#oItems', body).addEventListener('click', e => {
      const row = e.target.closest('.item-row');
      if (!row) return;
      const id = row.dataset.id;
      const q = cart.get(id) || 0;
      if (e.target.closest('[data-plus]') && q < 20) cart.set(id, q + 1);
      else if (e.target.closest('[data-minus]') && q > 0) { if (q === 1) cart.delete(id); else cart.set(id, q - 1); }
      else return;
      paintItems();
    });
  }

  const fail = err => {
    cue.bad();
    if (err instanceof ApiError && err.code === 'sold-out') toast(`نفد الصنف: ${itemById(err.data.item)?.ar || ''}. حدّث القائمة وحاول مجدداً.`, true);
    else toast(err instanceof ApiError ? err.message : 'حدث خطأ غير متوقع', true);
  };

  function finish(message_, { newLast, newOrder = null }) {
    last = newLast;
    order = newOrder;
    message = message_;
    phase = 'done';
    reqId = uuid();
    cue.success();
    onChange?.(c);
    paint();
  }

  /* the main action: order + stamp + board + pager in one request */
  async function submitOrder() {
    if (busy || !count()) return;
    busy = true;
    $('#oSubmit', body).disabled = true;
    try {
      const out = await api.createOrder({
        member: c.member, table: form.table || undefined, note: form.note || undefined, requestId: reqId,
        items: [...cart].map(([id, q]) => ({ id, q }))
      });
      c = out.customer;
      rewardJustReached = !!out.rewardReached;
      cart.clear();
      finish(`تم تسجيل الطلب #${out.order.dayNo}`, { newLast: out.replayed ? null : { kind: 'order', id: out.order.id }, newOrder: out.order });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'sold-out') { menu = null; loadMenu().then(m => { menu = m; paint(); }).catch(() => {}); }
      fail(err);
      const b = $('#oSubmit', body);
      if (b) b.disabled = !count();
    } finally {
      busy = false;
    }
  }

  /* a stamp without items, for a quick sale the cashier does not want to enter */
  async function quickBuy({ force = false, quiet = false } = {}) {
    if (busy) return;
    busy = true;
    try {
      const out = await api.purchase({ member: c.member, requestId: reqId, force });
      c = out.customer;
      rewardJustReached = !!out.rewardReached;
      finish('تمت إضافة الختم', { newLast: out.replayed ? null : { kind: 'entry', entry: out.entry } });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'duplicate') {
        notice = 'تم تسجيل شراء لهذا العميل قبل لحظات.';
        dupPending = !quiet;
        reqId = uuid();
        cue.bad();
        paint();
      } else {
        fail(err);
      }
    } finally {
      busy = false;
    }
  }

  async function onRedeem() {
    if (busy) return;
    busy = true;
    try {
      const out = await api.redeem(c.member);
      c = out.customer;
      rewardJustReached = false;
      finish('تم استبدال المشروب المجاني', { newLast: { kind: 'entry', entry: out.entry } });
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  async function onReady() {
    if (busy || !order) return;
    busy = true;
    try {
      await api.setOrderStatus(order.id, 'ready');
      toast('تم تنبيه العميل: طلبه جاهز');
      cue.success();
      sheetRef.close();
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  async function onUndo() {
    if (busy || !last) return;
    busy = true;
    try {
      c = last.kind === 'order' ? (await api.cancelOrder(last.id)).customer : (await api.undo(c.member, last.entry.id)).customer;
      last = null;
      order = null;
      phase = 'view';
      notice = '';
      toast('تم التراجع');
      onChange?.(c);
      paint();
    } catch (err) {
      fail(err);
    } finally {
      busy = false;
    }
  }

  function show() {
    openSheet({
      title: 'بطاقة العميل',
      onClose,
      render(el, sheet) {
        sheetRef = sheet;
        body = el;
        el.innerHTML = '<p class="empty">جارٍ التحميل…</p>';
        const needCustomer = c ? Promise.resolve() : api.customer(member).then(full => { c = full; });
        needCustomer.then(() => { paint(); return loadMenu(); })
          .then(m => { menu = m; if (phase === 'view') paint(); if (autoAdd) quickBuy({ quiet: true }); })
          .catch(err => { fail(err); if (!c) sheet.close(); });
      }
    });
  }

  show();
}
