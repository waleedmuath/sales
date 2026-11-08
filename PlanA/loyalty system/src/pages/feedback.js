import { $, clock, dayLabel, esc, fmtNum, icon, timeAgo, toast } from '../lib/dom.js';
import { api } from '../services/api.js';
import { tagName } from '../state.js';
import { confirmBox } from '../ui/sheet.js';

const PAGE = 20;

const stars = n => `<span class="stars" role="img" aria-label="${n ? `${n} من 5` : 'بدون تقييم'}">${[1, 2, 3, 4, 5].map(i => `<svg class="ico fill ${i <= n ? '' : 'off'}" aria-hidden="true"><use href="#i-star-fill"/></svg>`).join('')}</span>`;

/** Anonymous feedback (manager): the averages, then every note newest first. */
export function mountFeedback(root, { onUnread }) {
  let filter = { unread: false, rating: 0 };
  let next = null;
  let disposed = false;

  root.innerHTML = `
    <div class="page">
      <div id="fbSum"></div>
      <div class="filters" id="fbFilters" role="group" aria-label="تصفية">
        <button class="chip" type="button" data-f="all" aria-pressed="true">الكل</button>
        <button class="chip" type="button" data-f="unread" aria-pressed="false">غير المقروء</button>
        ${[5, 4, 3, 2, 1].map(r => `<button class="chip" type="button" data-r="${r}" aria-pressed="false">${r} ★</button>`).join('')}
      </div>
      <div id="fbList"></div>
      <div style="margin-top:12px;text-align:center"><button class="btn tint" type="button" id="fbMore" hidden>عرض المزيد</button></div>
    </div>`;
  const sumEl = $('#fbSum', root);
  const listEl = $('#fbList', root);
  const more = $('#fbMore', root);

  const tagChips = tags => (tags.length ? `<div class="chips">${tags.map(t => `<span class="chip static">${esc(tagName(t))}</span>`).join('')}</div>` : '');

  function noteHTML(n) {
    return `<article class="card note${n.read ? '' : ' unread'}" data-id="${esc(n.id)}">
      <div class="note-top">${stars(n.rating)}<small>${n.table ? `طاولة ${esc(n.table)} · ` : ''}${timeAgo(n.at)} · ${dayLabel(n.at)} ${clock(n.at)}</small></div>
      ${n.text ? `<p dir="auto">${esc(n.text)}</p>` : ''}
      ${tagChips(n.tags)}
      <div class="note-actions">
        <button class="btn small tint" type="button" data-toggle>${icon('i-check')}<span>${n.read ? 'تعليم كغير مقروء' : 'تعليم كمقروء'}</span></button>
        <button class="btn small danger" type="button" data-del>${icon('i-trash')}<span>حذف</span></button>
      </div>
    </article>`;
  }

  async function loadSummary() {
    try {
      const s = await api.feedbackSummary();
      if (disposed) return;
      onUnread?.(s.unread);
      const max = Math.max(1, ...s.distribution);
      const topTags = Object.entries(s.tags).sort((a, b) => b[1] - a[1]).slice(0, 6);
      sumEl.innerHTML = `
        <h2 class="sec-h">ملخص التقييمات</h2>
        <div class="card">
          ${s.rated ? `<div class="sum">
            <div class="sum-avg"><b class="num">${s.average.toFixed(1)}</b>${stars(Math.round(s.average))}<small class="muted" style="display:block">${fmtNum(s.rated)} تقييم</small></div>
            <div class="bars">${[5, 4, 3, 2, 1].map(r => `<div class="bar"><span class="num">${r}</span><i style="--w:${Math.round((s.distribution[r - 1] / max) * 100)}%"></i><span class="num">${fmtNum(s.distribution[r - 1])}</span></div>`).join('')}</div>
          </div>` : '<p class="empty" style="padding:12px">لا توجد تقييمات بعد.</p>'}
          <div class="row2" style="margin-top:14px">
            <div class="fact"><small>ملاحظات هذا الأسبوع</small><b class="num">${fmtNum(s.lastWeek)}</b></div>
            <div class="fact"><small>غير مقروءة</small><b class="num">${fmtNum(s.unread)}</b></div>
          </div>
          ${topTags.length ? `<p class="sec-h" style="margin:14px 0 6px">أكثر ما ذكره العملاء</p><div class="chips">${topTags.map(([t, n]) => `<span class="chip static">${esc(tagName(t))} · ${fmtNum(n)}</span>`).join('')}</div>` : ''}
          ${s.unread ? '<button class="btn small tint" type="button" id="fbAll" style="margin-top:14px">تعليم الكل كمقروء</button>' : ''}
        </div>`;
    } catch (err) {
      if (!disposed) toast(err.message, true);
    }
  }

  async function load(reset) {
    if (reset) { next = null; listEl.innerHTML = ''; }
    try {
      const out = await api.feedback({ unread: filter.unread ? 1 : 0, rating: filter.rating, limit: PAGE, before: next });
      if (disposed) return;
      listEl.insertAdjacentHTML('beforeend', out.items.map(noteHTML).join(''));
      next = out.next;
      more.hidden = !out.next;
      if (reset && !out.items.length) listEl.innerHTML = '<p class="empty">لا توجد ملاحظات.</p>';
    } catch (err) {
      if (!disposed) toast(err.message, true);
    }
  }

  $('#fbFilters', root).addEventListener('click', e => {
    const b = e.target.closest('[data-f], [data-r]');
    if (!b) return;
    filter = b.dataset.f === 'unread' ? { unread: true, rating: 0 } : b.dataset.r ? { unread: false, rating: Number(b.dataset.r) } : { unread: false, rating: 0 };
    $$all(root, '#fbFilters .chip').forEach(c => c.setAttribute('aria-pressed', String(c === b)));
    load(true);
  });
  more.addEventListener('click', () => load(false));

  root.addEventListener('click', async e => {
    if (e.target.closest('#fbAll')) {
      await api.markAllRead().catch(err => toast(err.message, true));
      loadSummary();
      load(true);
      return;
    }
    const card = e.target.closest('.note');
    if (!card) return;
    const id = card.dataset.id;
    try {
      if (e.target.closest('[data-toggle]')) {
        const unread = !card.classList.contains('unread');
        await api.setRead(id, !unread);
        card.classList.toggle('unread', unread);
        $('[data-toggle] span', card).textContent = unread ? 'تعليم كمقروء' : 'تعليم كغير مقروء';
        if (filter.unread && !unread) card.remove();
        loadSummary();
      } else if (e.target.closest('[data-del]')) {
        if (!await confirmBox('حذف هذه الملاحظة نهائياً؟', { ok: 'حذف', danger: true, title: 'حذف ملاحظة' })) return;
        await api.deleteFeedback(id);
        card.remove();
        toast('تم الحذف');
        loadSummary();
      }
    } catch (err) {
      toast(err.message, true);
    }
  });

  loadSummary();
  load(true);
  return () => { disposed = true; };
}

function $$all(root, sel) { return Array.from(root.querySelectorAll(sel)); }
