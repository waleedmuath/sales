import { $, fmtNum, icon, toast } from '../lib/dom.js';
import { cue } from '../lib/feel.js';
import { store } from '../lib/store.js';
import { ApiError, api } from '../services/api.js';
import { createScanner, listenForWedge } from '../ui/scanner.js';
import { openCustomer } from '../ui/customer.js';

const AUTO_KEY = 'marouf.staff.auto';

/** Scan page: the camera, a box for typing a code, today's numbers. Returns its cleanup. */
export function mountScan(root, { onStats }) {
  const auto = store.get(AUTO_KEY, false);
  root.innerHTML = `
    <div class="page">
      <div class="stats" id="stats" aria-live="polite">
        ${[['purchases', 'مشتريات اليوم'], ['redeems', 'مشروبات مجانية'], ['customers', 'عملاء']].map(([k, label]) => `<div class="stat"><b class="num" data-s="${k}">—</b><small>${label}</small></div>`).join('')}
      </div>

      <h2 class="sec-h">امسح بطاقة العميل</h2>
      <div class="viewfinder" id="vf">
        <video id="vfVideo" muted playsinline hidden></video>
        <div class="vf-idle" id="vfIdle">
          ${icon('i-scan')}
          <p id="vfMsg">وجّه الكاميرا نحو رمز QR على بطاقة العميل في تطبيق الطاولة.</p>
          <button class="btn gold" type="button" id="vfStart">${icon('i-camera')}<span>تشغيل الكاميرا</span></button>
        </div>
        <div class="vf-frame" id="vfFrame" hidden><i></i><i></i><i></i><i></i></div>
        <div class="vf-line" id="vfLine" hidden></div>
        <div class="vf-tools" id="vfTools" hidden>
          <button class="glass" type="button" id="vfTorch" hidden>${icon('i-bolt')}<span>الفلاش</span></button>
          <button class="glass" type="button" id="vfStop">${icon('i-close')}<span>إيقاف</span></button>
        </div>
      </div>

      <form class="manual" id="manual" autocomplete="off">
        <input class="input" id="manualCode" placeholder="أو اكتب رمز العضوية" inputmode="text" autocapitalize="characters" spellcheck="false" maxlength="400" aria-label="رمز العضوية">
        <button class="btn tint" type="submit">${icon('i-search')}<span>فتح</span></button>
      </form>

      <label class="auto-row">
        <span>إضافة الختم تلقائياً عند المسح<small>للتسجيل بلمسة واحدة أثناء الازدحام</small></span>
        <input class="switch" type="checkbox" role="switch" id="autoAdd"${auto ? ' checked' : ''}>
      </label>
    </div>`;

  const video = $('#vfVideo', root);
  const idle = $('#vfIdle', root);
  const msg = $('#vfMsg', root);
  const startBtn = $('#vfStart', root);
  const torchBtn = $('#vfTorch', root);
  const show = (id, on) => { $(id, root).hidden = !on; };
  let handling = false;
  let torchOn = false;
  let disposed = false;

  const scanner = createScanner({
    video,
    onCode: code => handle(code),
    onState(state, reason) {
      const running = state === 'running';
      video.hidden = !running;
      idle.hidden = running || state === 'starting';
      show('#vfFrame', running);
      show('#vfLine', running);
      show('#vfTools', running);
      if (state === 'error') { msg.textContent = reason; idle.hidden = false; }
      if (state === 'idle') msg.textContent = 'وجّه الكاميرا نحو رمز QR على بطاقة العميل في تطبيق الطاولة.';
      if (running) { torchBtn.hidden = !scanner.hasTorch(); torchOn = false; torchBtn.classList.remove('on'); }
    }
  });

  async function handle(code) {
    if (handling || disposed) return;
    handling = true;
    try {
      const out = await api.scan(code);
      cue.scan();
      openCustomer({
        member: out.customer.member,
        scan: out,
        autoAdd: $('#autoAdd', root).checked,
        onChange: () => refreshStats(),
        onClose: () => { handling = false; scanner.forget(); refreshStats(); }
      });
      refreshStats();
    } catch (err) {
      handling = false;
      cue.bad();
      toast(err instanceof ApiError && err.status === 422 ? 'هذا الرمز ليس بطاقة ولاء معروف.' : err.message, true);
    }
  }

  async function refreshStats() {
    try {
      const s = await api.stats();
      if (disposed) return;
      const set = (k, v) => { const el = $(`[data-s="${k}"]`, root); if (el) el.textContent = fmtNum(v); };
      set('purchases', s.today.purchases || 0);
      set('redeems', s.today.redeems || 0);
      set('customers', s.customers);
      onStats?.(s);
    } catch { /* the numbers are a nicety; the scanner still works */ }
  }

  startBtn.addEventListener('click', () => scanner.start());
  $('#vfStop', root).addEventListener('click', () => scanner.stop());
  torchBtn.addEventListener('click', async () => {
    const next = !torchOn;
    if (await scanner.torch(next)) { torchOn = next; torchBtn.classList.toggle('on', next); }
  });
  $('#autoAdd', root).addEventListener('change', e => store.set(AUTO_KEY, e.target.checked));
  $('#manual', root).addEventListener('submit', e => {
    e.preventDefault();
    const input = $('#manualCode', root);
    const code = input.value.trim();
    if (!code) return;
    input.value = '';
    handle(code);
  });
  const stopWedge = listenForWedge(code => handle(code));

  refreshStats();
  const poll = setInterval(refreshStats, 30000);

  return () => {
    disposed = true;
    clearInterval(poll);
    stopWedge();
    scanner.stop();
  };
}
