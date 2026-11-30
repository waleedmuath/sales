/*
  The platform panel: one page, Arabic, no build step. Signs in with the platform key (kept in this
  browser's session only), lists the restaurants with their subscription state, and records payments.
  The script inside avoids template literals so this file can hold it as one string.
*/
export const PANEL_HTML = String.raw`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>منصة سلس</title>
<style>
  :root { --bg:#f6f4ef; --card:#fff; --ink:#1d1b17; --mute:#6f6a60; --line:#e6e1d6; --accent:#1f5f8b; --ok:#2e8a57; --okbg:#e2f2e9; --warn:#a86a12; --warnbg:#fbefd9; --bad:#b13b28; --badbg:#fae8e3; --trial:#5b4bb3; --trialbg:#ecebfb }
  @media (prefers-color-scheme: dark) { :root { --bg:#141311; --card:#1d1c19; --ink:#efece6; --mute:#a39d92; --line:#33302a; --accent:#6aa6d6; --okbg:#17291f; --ok:#5cc489; --warnbg:#33260f; --warn:#e5b25c; --badbg:#3a211a; --bad:#ff8d74; --trialbg:#25223f; --trial:#a99cf2 } }
  * { box-sizing: border-box }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 "IBM Plex Sans Arabic", Tahoma, system-ui, sans-serif }
  main { max-width: 1100px; margin: 0 auto; padding: 20px 16px 60px }
  h1 { font-size: 22px; margin: 0 0 4px } h2 { font-size: 17px; margin: 0 0 12px }
  .mute { color: var(--mute) } .small { font-size: 13px }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px; margin-top: 16px }
  .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: end }
  label { display: grid; gap: 4px; font-size: 13px; font-weight: 600 }
  input, select { font: inherit; padding: 9px 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); color: var(--ink); min-width: 0 }
  button { font: inherit; font-weight: 600; padding: 9px 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--ink); cursor: pointer }
  button.go { background: var(--accent); border-color: var(--accent); color: #fff }
  button.sm { padding: 5px 10px; font-size: 13px }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 16px }
  .stat { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 12px 14px }
  .stat b { display: block; font-size: 22px }
  .tbl { width: 100%; border-collapse: collapse; font-size: 14px }
  .tbl th, .tbl td { text-align: start; padding: 10px 8px; border-bottom: 1px solid var(--line); vertical-align: top }
  .tbl th { font-size: 12px; color: var(--mute); font-weight: 600 }
  .wrap { overflow-x: auto }
  @media (max-width: 640px) {
    .tbl thead { display: none }
    .tbl tr { display: block; border-bottom: 1px solid var(--line); padding: 10px 0 }
    .tbl td { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; border: 0; padding: 4px 0 }
    .tbl td:not([data-l]) { display: block }
    .tbl td[data-l]::before { content: attr(data-l); color: var(--mute); font-size: 12px; font-weight: 600; flex: none }
    .tbl td > div:not(.acts) { text-align: end }
  }
  .chip { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; white-space: nowrap }
  .trial { background: var(--trialbg); color: var(--trial) } .active { background: var(--okbg); color: var(--ok) }
  .due { background: var(--warnbg); color: var(--warn) } .suspended { background: var(--badbg); color: var(--bad) }
  .acts { display: flex; gap: 6px; flex-wrap: wrap }
  .key { font-family: ui-monospace, monospace; word-break: break-all; background: var(--bg); border: 1px dashed var(--line); padding: 8px; border-radius: 8px }
  .err { color: var(--bad); font-weight: 600 } .okmsg { color: var(--ok); font-weight: 600 }
  dialog { border: 1px solid var(--line); border-radius: 14px; background: var(--card); color: var(--ink); max-width: min(92vw, 420px) }
  dialog::backdrop { background: rgba(0,0,0,.45) }
  dialog form { display: grid; gap: 10px }
  .stale { color: var(--warn); font-weight: 600 }
</style>
</head>
<body>
<main>
  <h1>منصة سلس</h1>
  <p class="mute">كل مطعم شغّال على نسخته الخاصة. هون بتشوف مين بالتجربة، مين دافع، ومين متأخر.</p>

  <section id="login" class="card" hidden>
    <h2>الدخول</h2>
    <form id="loginForm" class="row">
      <label style="flex:1">مفتاح المنصة<input id="keyIn" type="password" autocomplete="current-password" required></label>
      <button class="go" type="submit">دخول</button>
    </form>
    <p class="mute small">المفتاح طبعه أمر <code>npm run platform:publish</code> أول مرة، وهو محفوظ بملف <code>.salas-platform.json</code> على جهازك.</p>
    <p id="loginErr" class="err" hidden>المفتاح غلط.</p>
  </section>

  <section id="app" hidden>
    <div class="stats" id="stats"></div>

    <div class="card">
      <h2>المطاعم</h2>
      <div class="wrap"><table class="tbl">
        <thead><tr><th>المطعم</th><th>الحالة</th><th>لحد</th><th>الاشتراك الشهري</th><th>آخر تواصل</th><th></th></tr></thead>
        <tbody id="venues"></tbody>
      </table></div>
      <p id="empty" class="mute" hidden>ما في مطاعم لسا. أمر <code>npm run live:publish -- اسم</code> بيضيف المطعم هون لحاله، أو ضيفه من تحت.</p>
    </div>

    <div class="card">
      <h2>إضافة مطعم يدوياً</h2>
      <form id="addForm" class="row">
        <label>الاسم المختصر (إنجليزي)<input name="slug" pattern="[a-z0-9][a-z0-9-]{1,38}" placeholder="olive-house" required dir="ltr"></label>
        <label>اسم المطعم<input name="name" required></label>
        <label>رقم المالك<input name="ownerPhone" dir="ltr" placeholder="+9627..."></label>
        <label>الرابط<input name="url" dir="ltr" placeholder="https://..."></label>
        <label>الاشتراك الشهري<input name="monthlyPrice" type="number" min="0" step="0.5" value="30" style="width:110px"></label>
        <label>أيام التجربة<input name="trialDays" type="number" min="0" max="90" value="14" style="width:90px"></label>
        <button class="go" type="submit">إضافة</button>
      </form>
      <div id="newKey" hidden>
        <p class="okmsg">انضاف. هاد مفتاح المطعم، بيظهر مرة وحدة بس. حطه بنسخة المطعم: <code>wrangler secret put PLATFORM_VENUE_KEY</code></p>
        <p class="key" id="newKeyVal"></p>
      </div>
    </div>

    <div class="card">
      <h2>آخر الدفعات</h2>
      <div class="wrap"><table class="tbl"><thead><tr><th>المطعم والتاريخ</th><th>المبلغ</th><th>الطريقة</th><th>أشهر</th><th>ملاحظة</th></tr></thead><tbody id="pays"></tbody></table></div>
    </div>
    <p class="mute small" style="margin-top:16px"><button class="sm" id="logout" type="button">خروج</button></p>
  </section>
</main>

<dialog id="payDlg">
  <form method="dialog" id="payForm">
    <h2 id="payTitle">تسجيل دفعة</h2>
    <label>المبلغ<input name="amount" type="number" min="0" step="0.5" required></label>
    <label>عدد الأشهر<input name="months" type="number" min="1" max="24" value="1" required></label>
    <label>الطريقة<select name="method"><option value="cliq">CliQ</option><option value="cash">كاش</option><option value="transfer">تحويل بنكي</option><option value="card">بطاقة</option></select></label>
    <label>ملاحظة<input name="note"></label>
    <div class="row"><button class="go" value="ok">سجّل</button><button value="cancel" formnovalidate>إلغاء</button></div>
  </form>
</dialog>

<script>
(function () {
  var KEY = 'salas.platform.key';
  var key = sessionStorage.getItem(KEY) || '';
  var data = null;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var day = function (ts) { return ts ? new Date(ts).toLocaleDateString('ar-JO', { year: 'numeric', month: 'short', day: 'numeric' }) : '-'; };
  var ago = function (ts, now) {
    if (!ts) return '<span class="stale">ولا مرة</span>';
    var h = Math.round((now - ts) / 3600000);
    var t = h < 1 ? 'قبل أقل من ساعة' : h < 48 ? 'قبل ' + h + ' ساعة' : 'قبل ' + Math.round(h / 24) + ' يوم';
    return h > 24 ? '<span class="stale">' + t + '</span>' : t;
  };
  var METHOD = { cliq: 'CliQ', cash: 'كاش', transfer: 'تحويل بنكي', card: 'بطاقة' };
  var LABEL = { trial: 'تجربة', active: 'مدفوع', due: 'متأخر (مهلة)', suspended: 'موقوف' };

  function api(method, path, body) {
    return fetch(path, { method: method, headers: { 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { if (!r.ok) { var e = new Error(b.error || r.status); e.status = r.status; throw e; } return b; }); });
  }

  function show(signedIn) { $('login').hidden = signedIn; $('app').hidden = !signedIn; }

  function render() {
    var v = data.venues, now = data.now;
    var count = function (s) { return v.filter(function (x) { return x.status.state === s; }).length; };
    var monthly = v.filter(function (x) { return x.status.state === 'active'; }).reduce(function (s, x) { return s + x.monthlyPrice; }, 0);
    $('stats').innerHTML =
      '<div class="stat"><span class="mute small">المطاعم</span><b>' + v.length + '</b></div>' +
      '<div class="stat"><span class="mute small">مدفوع</span><b>' + count('active') + '</b></div>' +
      '<div class="stat"><span class="mute small">بالتجربة</span><b>' + count('trial') + '</b></div>' +
      '<div class="stat"><span class="mute small">متأخر أو موقوف</span><b>' + (count('due') + count('suspended')) + '</b></div>' +
      '<div class="stat"><span class="mute small">الدخل الشهري (المدفوعين)</span><b>' + monthly.toFixed(2) + '</b></div>';
    $('empty').hidden = v.length > 0;
    $('venues').innerHTML = v.map(function (x) {
      var s = x.status, left = s.daysLeft > 0 ? 'باقي ' + s.daysLeft + ' يوم' : 'خلص قبل ' + (-s.daysLeft) + ' يوم';
      return '<tr><td><b>' + esc(x.name) + '</b><div class="mute small" dir="ltr">' + esc(x.slug) + (x.ownerPhone ? ' · ' + esc(x.ownerPhone) : '') + '</div>' +
        (x.url ? '<div class="small"><a href="' + esc(x.url) + '/admin/" target="_blank" rel="noopener">فتح لوحة المطعم</a></div>' : '') + '</td>' +
        '<td data-l="الحالة"><span class="chip ' + s.state + '">' + LABEL[s.state] + '</span>' + (x.suspended ? '<div class="mute small">موقوف يدوياً</div>' : '') + '</td>' +
        '<td data-l="لحد"><div>' + day(s.until) + '</div><div class="mute small">' + left + '</div></td>' +
        '<td data-l="الاشتراك الشهري">' + Number(x.monthlyPrice).toFixed(2) + '</td>' +
        '<td data-l="آخر تواصل" class="small">' + ago(x.lastSeen, now) + '</td>' +
        '<td><div class="acts">' +
          '<button class="sm go" data-pay="' + esc(x.slug) + '">دفعة</button>' +
          '<button class="sm" data-susp="' + esc(x.slug) + '" data-on="' + (x.suspended ? '0' : '1') + '">' + (x.suspended ? 'رجّعه' : 'أوقفه') + '</button>' +
          '<button class="sm" data-key="' + esc(x.slug) + '">مفتاح جديد</button>' +
        '</div></td></tr>';
    }).join('');
    var names = {}; v.forEach(function (x) { names[x.slug] = x.name; });
    $('pays').innerHTML = data.payments.map(function (p) {
      return '<tr><td><b>' + esc(names[p.slug] || p.slug) + '</b> <span class="mute small">' + day(p.ts) + '</span></td><td data-l="المبلغ">' + Number(p.amount).toFixed(2) + '</td><td data-l="الطريقة">' + esc(METHOD[p.method] || p.method) + '</td><td data-l="أشهر">' + p.months + '</td>' + (p.note ? '<td data-l="ملاحظة">' + esc(p.note) + '</td>' : '<td></td>') + '</tr>';
    }).join('') || '<tr><td colspan="5" class="mute">ما في دفعات لسا</td></tr>';
  }

  function load() {
    return api('GET', '/api/venues').then(function (b) { data = b; show(true); render(); })
      .catch(function (e) { if (e.status === 401) { sessionStorage.removeItem(KEY); key = ''; show(false); } else alert('ما قدرت أجيب البيانات'); });
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    key = $('keyIn').value.trim();
    api('GET', '/api/venues').then(function (b) { sessionStorage.setItem(KEY, key); $('loginErr').hidden = true; data = b; show(true); render(); })
      .catch(function () { $('loginErr').hidden = false; });
  });
  $('logout').addEventListener('click', function () { sessionStorage.removeItem(KEY); key = ''; show(false); });

  $('addForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(e.target), body = {};
    f.forEach(function (val, k) { body[k] = val; });
    body.monthlyPrice = Number(body.monthlyPrice); body.trialDays = Number(body.trialDays);
    api('POST', '/api/venues', body).then(function (b) { $('newKey').hidden = false; $('newKeyVal').textContent = b.key; e.target.reset(); return load(); })
      .catch(function (err) { alert(err.message === 'exists' ? 'في مطعم بنفس الاسم المختصر' : 'ما انضاف: ' + err.message); });
  });

  var paySlug = null;
  $('venues').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.pay) {
      paySlug = b.dataset.pay;
      var v = data.venues.filter(function (x) { return x.slug === paySlug; })[0];
      $('payTitle').textContent = 'دفعة من ' + v.name;
      $('payForm').amount.value = v.monthlyPrice || '';
      $('payDlg').showModal();
    } else if (b.dataset.susp) {
      api('PUT', '/api/venues/' + b.dataset.susp, { suspended: b.dataset.on === '1' }).then(load);
    } else if (b.dataset.key) {
      if (!confirm('مفتاح جديد؟ المفتاح القديم بيوقف فوراً، ولازم تحط الجديد بنسخة المطعم.')) return;
      api('POST', '/api/venues/' + b.dataset.key + '/key').then(function (r) { $('newKey').hidden = false; $('newKeyVal').textContent = r.key; window.scrollTo(0, document.body.scrollHeight); });
    }
  });
  $('payDlg').addEventListener('close', function () {
    if ($('payDlg').returnValue !== 'ok' || !paySlug) return;
    var f = $('payForm');
    api('POST', '/api/venues/' + paySlug + '/payments', { amount: Number(f.amount.value), months: Number(f.months.value), method: f.method.value, note: f.note.value })
      .then(function () { f.reset(); return load(); }).catch(function (err) { alert('ما انسجلت: ' + err.message); });
  });

  if (key) load(); else show(false);
})();
</script>
</body>
</html>`
