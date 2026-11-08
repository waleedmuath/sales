import { $, $$, esc, fmtNum, icon, toast } from '../lib/dom.js';
import { cue } from '../lib/feel.js';
import { ApiError, api } from '../services/api.js';
import { allergenName, app } from '../state.js';
import { confirmBox, openSheet } from '../ui/sheet.js';

/*
  Menu editor (manager). Changes are made on a draft and sent in one go with "save"; the guest page shows them
  the next time it loads. The server refuses a save made from an out-of-date copy, so two people cannot
  overwrite each other.
*/
const clone = v => JSON.parse(JSON.stringify(v));
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
const rand = () => Math.random().toString(36).slice(2, 6);

/* unsaved edits survive moving to another tab and back */
let kept = null;

export function mountMenu(root) {
  let rev = 0;
  let base = null;
  let draft = null;
  let cat = 0;
  let disposed = false;
  let saving = false;

  const dirty = () => !!draft && JSON.stringify(draft) !== JSON.stringify(base);
  const allIds = () => new Set(draft.flatMap(c => [c.id, ...c.items.map(i => i.id)]));
  const uniqueId = seed => {
    const used = allIds();
    let id = slug(seed) || 'item';
    while (used.has(id)) id = `${slug(seed) || 'item'}-${rand()}`;
    return id;
  };

  const onBeforeUnload = e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onBeforeUnload);

  async function load() {
    root.innerHTML = '<p class="empty">جارٍ التحميل…</p>';
    try {
      const m = await api.menu();
      rev = m.rev;
      base = clone(m.categories);
      draft = clone(m.categories);
      cat = Math.min(cat, draft.length - 1);
      if (!disposed) paint();
    } catch (err) {
      if (!disposed) root.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
    }
  }

  function itemRow(it, i, n) {
    return `<div class="item-row${it.available ? '' : ' out'}" data-i="${i}">
      <div class="row-main" data-edit><b>${esc(it.ar)}</b><small>${esc(it.en)}${it.al.length ? ` · ${it.al.length} حساسية` : ''}</small></div>
      <span class="price num">${Number(it.price).toFixed(2)}</span>
      <button class="mini" type="button" data-up aria-label="تحريك للأعلى"${i === 0 ? ' disabled' : ''}>${icon('i-up')}</button>
      <button class="mini" type="button" data-down aria-label="تحريك للأسفل"${i === n - 1 ? ' disabled' : ''}>${icon('i-down')}</button>
      <input class="switch" type="checkbox" role="switch" data-avail aria-label="متوفر"${it.available ? ' checked' : ''}>
    </div>`;
  }

  function paint() {
    const c = draft[cat];
    root.innerHTML = `
      <div class="page">
        <div class="sec-row"><h2 class="sec-h">قائمة الطعام</h2><span class="muted" style="font-size:13px">يظهر التغيير للعملاء بعد الحفظ</span></div>
        <div class="cat-tabs" role="tablist" aria-label="الأقسام">
          ${draft.map((x, i) => `<button class="chip" role="tab" type="button" data-cat="${i}" aria-pressed="${i === cat}">${esc(x.ar)}</button>`).join('')}
          ${draft.length < 6 ? `<button class="chip" type="button" data-addcat aria-label="إضافة قسم">${icon('i-plus')}</button>` : ''}
        </div>
        <div class="sec-row" style="margin:6px 2px 8px">
          <span class="muted" style="font-size:13px">${fmtNum(c.items.length)} صنف · ${esc(c.en)}</span>
          <button class="link" type="button" data-editcat>تعديل القسم</button>
        </div>
        <div class="rows">${c.items.length ? c.items.map((it, i) => itemRow(it, i, c.items.length)).join('') : '<p class="empty">لا توجد أصناف في هذا القسم.</p>'}</div>
        <button class="btn tint block" type="button" data-additem style="margin-top:12px">${icon('i-plus')}<span>إضافة صنف</span></button>
        ${dirty() ? `<div class="savebar" role="status"><span>لديك تغييرات غير محفوظة</span><button class="btn plain" type="button" data-discard>تجاهل</button><button class="btn" type="button" data-save${saving ? ' disabled' : ''}>حفظ</button></div>` : ''}
      </div>`;
  }

  async function save() {
    if (saving) return;
    saving = true;
    paint();
    try {
      const out = await api.saveMenu(rev, draft);
      rev = out.rev;
      base = clone(out.categories);
      draft = clone(out.categories);
      cue.success();
      toast('تم حفظ القائمة');
    } catch (err) {
      cue.bad();
      if (err instanceof ApiError && err.code === 'stale') {
        if (await confirmBox('تم تعديل القائمة من جهاز آخر. حمّل النسخة الأحدث؟ (ستفقد تغييراتك الحالية)', { ok: 'تحميل الأحدث', title: 'تعارض في التعديل' })) { saving = false; await load(); return; }
      } else {
        toast(err.message, true);
      }
    } finally {
      saving = false;
      if (!disposed) paint();
    }
  }

  function itemSheet(index) {
    const isNew = index === -1;
    const it = isNew ? { id: '', en: '', ar: '', dEn: '', dAr: '', price: 0, al: [], available: true } : clone(draft[cat].items[index]);
    const allergens = app.config?.vocab?.allergens || [];
    openSheet({
      title: isNew ? 'صنف جديد' : 'تعديل الصنف',
      render(body, sheet) {
        body.innerHTML = `
          <form id="itForm" novalidate>
            <div class="row2">
              <label class="field"><span>الاسم بالعربية</span><input name="ar" maxlength="60" required value="${esc(it.ar)}"></label>
              <label class="field"><span>الاسم بالإنجليزية</span><input class="ltr" name="en" maxlength="60" required value="${esc(it.en)}"></label>
            </div>
            <div class="row2">
              <label class="field"><span>الوصف بالعربية</span><input name="dAr" maxlength="120" value="${esc(it.dAr)}"></label>
              <label class="field"><span>الوصف بالإنجليزية</span><input class="ltr" name="dEn" maxlength="120" value="${esc(it.dEn)}"></label>
            </div>
            <label class="field"><span>السعر (د.أ)</span><input class="ltr" name="price" type="number" inputmode="decimal" min="0" max="999" step="0.05" required value="${esc(it.price)}"></label>
            <p class="sec-h" style="margin-top:4px">مسببات الحساسية</p>
            <div class="chips" id="itAl">${allergens.map(a => `<button class="chip" type="button" data-al="${esc(a.id)}" aria-pressed="${it.al.includes(a.id)}">${esc(allergenName(a.id))}</button>`).join('')}</div>
            <div id="itErr" class="notice bad" hidden style="margin-top:12px"></div>
            <div class="actions">
              <button class="btn" type="submit">${isNew ? 'إضافة' : 'تطبيق'}</button>
              ${isNew ? '' : '<button class="btn danger" type="button" id="itDel">حذف الصنف</button>'}
            </div>
          </form>`;
        $('#itAl', body).addEventListener('click', e => {
          const b = e.target.closest('[data-al]');
          if (b) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
        });
        const del = $('#itDel', body);
        if (del) del.addEventListener('click', () => {
          if (del.dataset.sure) {
            draft[cat].items.splice(index, 1);
            sheet.close();
            paint();
          } else {
            del.dataset.sure = '1';
            del.textContent = 'اضغط مرة أخرى للتأكيد';
          }
        });
        $('#itForm', body).addEventListener('submit', e => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const next = {
            ...it,
            ar: String(f.get('ar')).trim(), en: String(f.get('en')).trim(),
            dAr: String(f.get('dAr')).trim(), dEn: String(f.get('dEn')).trim(),
            price: Math.round(Number(f.get('price')) * 100) / 100,
            al: $$('[data-al][aria-pressed="true"]', body).map(b => b.dataset.al)
          };
          const err = $('#itErr', body);
          const problem = !next.ar || !next.en ? 'الاسم مطلوب بالعربية والإنجليزية.' : !(next.price >= 0 && next.price <= 999) ? 'السعر يجب أن يكون بين 0 و 999.' : '';
          if (problem) { err.textContent = problem; err.hidden = false; return; }
          if (isNew) { next.id = uniqueId(next.en); draft[cat].items.push(next); } else draft[cat].items[index] = next;
          sheet.close();
          paint();
        });
      }
    });
  }

  function catSheet(index) {
    const isNew = index === -1;
    const c = isNew ? { id: '', ar: '', en: '', items: [] } : draft[index];
    openSheet({
      title: isNew ? 'قسم جديد' : 'تعديل القسم',
      render(body, sheet) {
        body.innerHTML = `
          <form id="ctForm" novalidate>
            <div class="row2">
              <label class="field"><span>الاسم بالعربية</span><input name="ar" maxlength="40" required value="${esc(c.ar)}"></label>
              <label class="field"><span>الاسم بالإنجليزية</span><input class="ltr" name="en" maxlength="40" required value="${esc(c.en)}"></label>
            </div>
            <div id="ctErr" class="notice bad" hidden></div>
            <div class="actions">
              <button class="btn" type="submit">${isNew ? 'إضافة' : 'تطبيق'}</button>
              ${!isNew && draft.length > 1 ? '<button class="btn danger" type="button" id="ctDel">حذف القسم مع أصنافه</button>' : ''}
            </div>
          </form>`;
        const del = $('#ctDel', body);
        if (del) del.addEventListener('click', () => {
          if (del.dataset.sure) {
            draft.splice(index, 1);
            cat = Math.max(0, Math.min(cat, draft.length - 1));
            sheet.close();
            paint();
          } else {
            del.dataset.sure = '1';
            del.textContent = c.items.length ? `سيُحذف ${fmtNum(c.items.length)} صنف. اضغط للتأكيد` : 'اضغط مرة أخرى للتأكيد';
          }
        });
        $('#ctForm', body).addEventListener('submit', e => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const ar = String(f.get('ar')).trim();
          const en = String(f.get('en')).trim();
          if (!ar || !en) { const err = $('#ctErr', body); err.textContent = 'الاسم مطلوب بالعربية والإنجليزية.'; err.hidden = false; return; }
          if (isNew) { draft.push({ id: uniqueId(en), ar, en, items: [] }); cat = draft.length - 1; } else { c.ar = ar; c.en = en; }
          sheet.close();
          paint();
        });
      }
    });
  }

  root.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-save]')) return void save();
    if (t.closest('[data-discard]')) { draft = clone(base); cat = Math.min(cat, draft.length - 1); return void paint(); }
    const tab = t.closest('[data-cat]');
    if (tab) { cat = Number(tab.dataset.cat); return void paint(); }
    if (t.closest('[data-addcat]')) return catSheet(-1);
    if (t.closest('[data-editcat]')) return catSheet(cat);
    if (t.closest('[data-additem]')) return itemSheet(-1);
    const row = t.closest('.item-row');
    if (!row) return;
    const i = Number(row.dataset.i);
    const items = draft[cat].items;
    if (t.closest('[data-edit]')) itemSheet(i);
    else if (t.closest('[data-up]') && i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; paint(); }
    else if (t.closest('[data-down]') && i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; paint(); }
  });
  root.addEventListener('change', e => {
    const sw = e.target.closest('[data-avail]');
    if (!sw) return;
    draft[cat].items[Number(sw.closest('.item-row').dataset.i)].available = sw.checked;
    paint();
  });

  if (kept) {
    ({ rev, base, draft, cat } = kept);
    kept = null;
    paint();
  } else {
    load();
  }
  return () => {
    disposed = true;
    kept = dirty() ? { rev, base, draft, cat } : null;
    window.removeEventListener('beforeunload', onBeforeUnload);
  };
}
