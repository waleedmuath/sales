import { $, $$, cssVar, esc, fmtT, icon } from '../lib/dom.js';
import { T, countWord, t } from '../lib/i18n.js';
import { buzz, sfx } from '../lib/feel.js';
import { getBest, setBest } from '../data/profile.js';
import { focusTitle, mount, setHead } from './sheet.js';

const gameCard = (id, art, tk, sk) => `<button class="cell card gm" type="button" data-g="${id}">${art}<span class="cell-text"><span class="cell-title">${T(tk)}</span><span class="cell-sub">${T(sk)}</span></span>${icon('i-chev', 'ico chev')}</button>`;
export function renderGames(b) {
  setHead(t('gamesTitle'), null);
  b.innerHTML = `
    <p class="sheet-lead">${T('gamesLead')}</p>
    <div class="list">
      ${gameCard('match', `<span class="gm-art gm-art--match" aria-hidden="true"><i></i><i>${icon('g-bean', 'gm-sym')}</i><i>${icon('g-bean', 'gm-sym')}</i><i></i></span>`, 'gMatch', 'gMatchSub')}
      ${gameCard('catch', `<span class="gm-art gm-art--icon" aria-hidden="true">${icon('g-cup', 'gm-sym')}</span>`, 'gCatch', 'gCatchSub')}
      ${gameCard('sudoku', `<span class="gm-art gm-art--icon" aria-hidden="true">${icon('g-grid', 'gm-sym')}</span>`, 'gSudoku', 'gSudokuSub')}
    </div>`;
  $$('.gm', b).forEach(g => g.addEventListener('click', () => {
    buzz(8);
    mount(GAMES[g.dataset.g] || renderMatch, 'fwd');
    setTimeout(focusTitle, 30);
  }));
}
const SYM_IDS = ['g-cup', 'g-bean', 'g-croissant', 'g-cookie', 'g-cherry', 'g-moka'];
function renderMatch(b) {
  setHead(t('gMatch'), () => mount(renderGames, 'back'));
  const names = t('syms').split('|');
  b.innerHTML = `
    <div class="stats"><span>${T('moves')}<b id="mtMoves">0</b></span><span>${T('pairs')}<b id="mtPairs">0/6</b></span><span>${T('time')}<b id="mtTime">0:00</b></span></div>
    <div class="mt-wrap"><div class="mt-grid" id="mtGrid"></div><div class="mt-win" id="mtWin" hidden></div></div>
    <button class="btn btn-tint" type="button" id="mtReset">${icon('i-restart')}<span>${T('shuffle')}</span></button>`;
  const grid = $('#mtGrid', b), win = $('#mtWin', b), movesEl = $('#mtMoves', b), pairsEl = $('#mtPairs', b), timeEl = $('#mtTime', b);
  let first = null, lock = false, moves = 0, pairs = 0, t0 = 0, timer = 0, flipT = 0, winT = 0;
  const elapsed = () => (t0 ? (performance.now() - t0) / 1000 : 0);
  function deal() {
    clearInterval(timer); clearTimeout(flipT); clearTimeout(winT);
    timer = 0; t0 = 0; first = null; lock = false; moves = 0; pairs = 0;
    movesEl.textContent = '0'; pairsEl.textContent = '0/6'; timeEl.textContent = '0:00';
    win.hidden = true; win.innerHTML = '';
    const deck = SYM_IDS.map((id, i) => [id, names[i] || id]).flatMap(s => [s, s]);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    grid.innerHTML = deck.map(([id, name]) => `<button class="mt-card" type="button" data-s="${id}" data-n="${esc(name)}" aria-label="${T('faceDown')}"><span class="mt-inner"><span class="mt-face mt-back"><span class="mt-em"></span></span><span class="mt-face mt-front">${icon(id, 'mt-sym')}</span></span></button>`).join('');
  }
  grid.addEventListener('click', e => {
    const c = e.target.closest('.mt-card');
    if (!c || lock || c === first || c.classList.contains('done') || c.classList.contains('up')) return;
    if (!t0) { t0 = performance.now(); timer = setInterval(() => { timeEl.textContent = fmtT(elapsed()); }, 250); }
    c.classList.add('up'); c.setAttribute('aria-label', c.dataset.n); buzz(5);
    if (!first) { first = c; return; }
    moves++; movesEl.textContent = String(moves);
    const a = first;
    first = null;
    if (a.dataset.s === c.dataset.s) {
      [a, c].forEach(x => { x.classList.add('done'); x.disabled = true; x.setAttribute('aria-label', t('matched', { n: x.dataset.n })); });
      pairs++; pairsEl.textContent = `${pairs}/6`; buzz(14); sfx.pop();
      if (pairs === SYM_IDS.length) {
        clearInterval(timer); timer = 0;
        const time = fmtT(elapsed());
        timeEl.textContent = time;
        winT = setTimeout(() => {
          if (!win.isConnected) return;
          const mv = countWord(moves, '1 move', '{n} moves', ['حركة واحدة', 'حركتان', '{n} حركات', '{n} حركة']);
          win.innerHTML = `<div><p class="win-k">${T('allPairs')}</p><p class="win-big">${esc(mv)} · ${time}</p><button class="btn" type="button" id="mtAgain">${icon('i-restart')}<span>${T('playAgain')}</span></button></div>`;
          win.hidden = false;
          sfx.success();
          $('#mtAgain', b).addEventListener('click', deal);
        }, 600);
      }
    } else {
      lock = true;
      flipT = setTimeout(() => { [a, c].forEach(x => { x.classList.remove('up'); x.setAttribute('aria-label', t('faceDown')); }); lock = false; sfx.flip(); }, 820);
    }
  });
  $('#mtReset', b).addEventListener('click', deal);
  deal();
  return () => { clearInterval(timer); clearTimeout(flipT); clearTimeout(winT); };
}
function renderCatch(b) {
  setHead(t('gCatch'), () => mount(renderGames, 'back'));
  b.innerHTML = `
    <div class="stats"><span>${T('score')}<b id="cbScore">0</b></span><span>${T('lives')}<b id="cbLives">3</b></span><span>${T('best')}<b id="cbBest">${getBest('catch')}</b></span></div>
    <div class="cb-wrap">
      <canvas id="cbCanvas" tabindex="0" aria-label="${T('catchAria')}"></canvas>
      <div class="cb-over" id="cbOver"><p class="win-k">${T('gCatch')}</p><p class="cb-txt">${T('catchHow')}</p><button class="btn" type="button" id="cbStart">${icon('i-play')}<span>${T('start')}</span></button></div>
    </div>`;
  const cv = $('#cbCanvas', b), ctx = cv.getContext('2d'), over = $('#cbOver', b);
  const scoreEl = $('#cbScore', b), livesEl = $('#cbLives', b), bestEl = $('#cbBest', b);
  let W = 340, H = 400, dpr = 1, raf = 0, last = 0, running = false, tt = 0, spawn = 0, score = 0, lives = 3, cupX = 170, target = 170, items = [], flash = 0, keys = 0, C = {};
  const cupW = () => Math.min(92, W * .26);
  function size() {
    W = cv.clientWidth || 340; H = Math.round(W * 1.18); dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function colors() { C = { ink: cssVar('--ink'), gold: cssVar('--gold'), bean: cssVar('--bean'), stone: cssVar('--ink-3'), danger: cssVar('--danger'), sep: cssVar('--fill') }; }
  function bean(x, y, r, rot, fill) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(0, 0, r * .74, r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1.2, r * .14); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -r * .76); ctx.bezierCurveTo(r * .36, -r * .3, -r * .36, r * .3, 0, r * .76); ctx.stroke();
    ctx.restore();
  }
  function cup() {
    const w = cupW(), h = w * .6, x = cupX - w / 2, y = H - h - 18;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w * .84, y + h); ctx.lineTo(x + w * .16, y + h); ctx.closePath();
    ctx.fillStyle = C.ink; ctx.fill(); ctx.clip();
    ctx.fillStyle = C.gold; ctx.fillRect(x, y + h * .3, w, h * .16);
    ctx.restore();
    ctx.strokeStyle = C.ink; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x + w * .93, y + h * .42, h * .25, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - w * .08, y + h + 8); ctx.lineTo(x + w * 1.08, y + h + 8); ctx.stroke();
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.sep; ctx.fillRect(0, H - 8, W, 8);
    if (flash > 0) { ctx.globalAlpha = flash * .4; ctx.fillStyle = C.danger; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    for (const it of items) {
      if (it.type === 'stone') {
        ctx.fillStyle = C.stone; ctx.beginPath();
        for (let k = 0; k < 7; k++) { const a = it.rot + k / 7 * 6.283, rr = it.r * (k % 2 ? .8 : 1); ctx.lineTo(it.x + Math.cos(a) * rr, it.y + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fill();
      } else bean(it.x, it.y, it.type === 'gold' ? 11 : 10, it.rot, it.type === 'gold' ? C.gold : C.bean);
    }
    cup();
  }
  function end() {
    running = false; items = [];
    const prev = getBest('catch'), best = Math.max(prev, score);
    setBest('catch', best); bestEl.textContent = best;
    const pts = countWord(score, '1 point', '{n} points', ['نقطة واحدة', 'نقطتان', '{n} نقاط', '{n} نقطة']);
    over.innerHTML = `<p class="win-k">${T('gameOver')}</p><p class="cb-big">${esc(pts)}</p><p class="cb-txt">${score > prev ? T('newBest') : T('yourBest', { n: best })}</p><button class="btn" type="button" id="cbStart">${icon('i-restart')}<span>${T('playAgain')}</span></button>`;
    over.hidden = false;
    $('#cbStart', b).addEventListener('click', start);
    sfx.over(); buzz(30);
  }
  function step(dt) {
    tt += dt;
    if (keys) target = Math.max(0, Math.min(W, target + keys * 420 * dt));
    cupX += (target - cupX) * Math.min(1, dt * 14);
    spawn -= dt;
    if (spawn <= 0) {
      spawn = Math.max(.32, .85 - tt * .012);
      const r = Math.random(), type = r < .12 ? 'gold' : r < .3 ? 'stone' : 'bean';
      items.push({ type, x: 18 + Math.random() * (W - 36), y: -20, r: type === 'stone' ? 11 : 10, rot: Math.random() * 6.28, vr: (Math.random() - .5) * 4, vy: 130 + tt * 5 + Math.random() * 70 });
    }
    const w = cupW(), top = H - w * .6 - 18;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.y += it.vy * dt; it.rot += it.vr * dt;
      if (it.y + it.r >= top && it.y - it.r <= top + 16 && Math.abs(it.x - cupX) < w / 2 + 4) {
        items.splice(i, 1);
        if (it.type === 'stone') { lives--; livesEl.textContent = lives; flash = .35; sfx.bad(); buzz(40); if (lives <= 0) { end(); return; } }
        else { score += it.type === 'gold' ? 3 : 1; scoreEl.textContent = score; sfx.blip(it.type === 'gold'); buzz(5); }
      } else if (it.y - it.r > H) items.splice(i, 1);
    }
    flash = Math.max(0, flash - dt);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(.05, (now - last) / 1000) : 0;
    last = now;
    if (running) step(dt);
    draw();
  }
  function start() {
    score = 0; lives = 3; tt = 0; spawn = .4; items = []; flash = 0;
    scoreEl.textContent = '0'; livesEl.textContent = '3';
    over.hidden = true; colors(); running = true;
    try { cv.focus({ preventScroll: true }); } catch (e) {}
  }
  const toX = e => { const r = cv.getBoundingClientRect(); target = Math.max(0, Math.min(W, (e.clientX - r.left) * (W / r.width))); };
  cv.addEventListener('pointerdown', e => { toX(e); try { cv.setPointerCapture(e.pointerId); } catch (er) {} });
  cv.addEventListener('pointermove', toX);
  cv.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { keys = -1; e.preventDefault(); } else if (e.key === 'ArrowRight') { keys = 1; e.preventDefault(); } });
  cv.addEventListener('keyup', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') keys = 0; });
  const onResize = () => { const old = W; size(); cupX = target = cupX * (W / (old || W)); };
  window.addEventListener('resize', onResize);
  $('#cbStart', b).addEventListener('click', start);
  size(); colors(); cupX = target = W / 2;
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); };
}
function makeSudoku() {
  const sh = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const digits = sh([1, 2, 3, 4, 5, 6]);
  const rows = sh([0, 1, 2]).flatMap(band => sh([0, 1]).map(r => band * 2 + r));
  const cols = sh([0, 1]).flatMap(stack => sh([0, 1, 2]).map(c => stack * 3 + c));
  const sol = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) { const R = rows[r]; sol.push(digits[(3 * (R % 2) + Math.floor(R / 2) + cols[c]) % 6]); }
  const holes = new Set(sh([...Array(36).keys()]).slice(0, 20));
  return sol.map((v, i) => (holes.has(i) ? 0 : v));
}
function renderSudoku(b) {
  setHead(t('gSudoku'), () => mount(renderGames, 'back'));
  b.innerHTML = `
    <div class="stats"><span>${T('filled')}<b id="sdFill">0/36</b></span><span>${T('time')}<b id="sdTime">0:00</b></span><span>${T('solved')}<b id="sdWins">${getBest('sudoku')}</b></span></div>
    <p class="sheet-lead center" id="sdLead" aria-live="polite">${T('sdLead')}</p>
    <div class="sd-grid" id="sdGrid" aria-label="${T('sdBoard')}"></div>
    <div class="sd-pad">${[1, 2, 3, 4, 5, 6].map(n => `<button class="sd-key" type="button" data-n="${n}">${n}</button>`).join('')}<button class="sd-key" type="button" data-n="0" aria-label="${T('erase')}">${icon('i-erase')}</button></div>
    <button class="btn btn-tint" type="button" id="sdNew">${icon('i-restart')}<span>${T('newPuzzle')}</span></button>`;
  const gEl = $('#sdGrid', b), fillEl = $('#sdFill', b), timeEl = $('#sdTime', b), lead = $('#sdLead', b);
  let grid = [], given = [], sel = -1, t0 = 0, timer = 0, solved = false;
  const box = i => Math.floor(Math.floor(i / 6) / 2) * 2 + Math.floor((i % 6) / 3);
  const peers = (i, j) => i !== j && (Math.floor(i / 6) === Math.floor(j / 6) || i % 6 === j % 6 || box(i) === box(j));
  function paint() {
    let filled = 0, anyBad = false;
    $$('.sd-cell', gEl).forEach((el, i) => {
      const v = grid[i];
      if (v) filled++;
      const bad = !!v && grid.some((w, j) => w === v && peers(i, j));
      if (bad) anyBad = true;
      el.textContent = v || '';
      el.classList.toggle('bad', bad && !given[i]);
      el.classList.toggle('user', !given[i] && !!v);
      el.classList.toggle('sel', i === sel);
      el.classList.toggle('peer', sel >= 0 && peers(i, sel));
      el.setAttribute('aria-label', t('sdCell', { r: Math.floor(i / 6) + 1, c: i % 6 + 1, v: v || t('empty') }) + (given[i] ? t('given') : ''));
    });
    fillEl.textContent = `${filled}/36`;
    if (filled === 36 && !anyBad && !solved) {
      solved = true; clearInterval(timer); sel = -1;
      const n = getBest('sudoku') + 1; setBest('sudoku', n); $('#sdWins', b).textContent = n;
      lead.textContent = t('sdSolved', { t: timeEl.textContent }); lead.classList.add('sd-done');
      $$('.sd-cell', gEl).forEach(el => el.classList.remove('sel', 'peer'));
      sfx.success(); buzz(30);
    }
  }
  function fresh() {
    grid = makeSudoku(); given = grid.map(v => v > 0); sel = -1; solved = false;
    clearInterval(timer); timer = 0; t0 = 0; timeEl.textContent = '0:00';
    lead.textContent = t('sdLead'); lead.classList.remove('sd-done');
    gEl.innerHTML = grid.map((v, i) => { const r = Math.floor(i / 6), c = i % 6; return `<button class="sd-cell${given[i] ? ' given' : ''}" type="button" data-i="${i}" style="grid-row:${r + 1 + Math.floor(r / 2)};grid-column:${c + 1 + Math.floor(c / 3)}"></button>`; }).join('');
    paint();
  }
  function put(n) {
    if (sel < 0 || given[sel] || solved) return;
    if (!t0) { t0 = performance.now(); timer = setInterval(() => { timeEl.textContent = fmtT((performance.now() - t0) / 1000); }, 500); }
    grid[sel] = n; buzz(4);
    const clash = !!n && grid.some((w, j) => w === n && peers(sel, j));
    paint();
    if (clash && !solved) sfx.bad();
  }
  gEl.addEventListener('click', e => { const c = e.target.closest('.sd-cell'); if (!c || solved) return; const i = +c.dataset.i; sel = given[i] ? -1 : i; paint(); });
  gEl.addEventListener('keydown', e => { if (/^[1-6]$/.test(e.key)) put(+e.key); else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') put(0); });
  $$('.sd-key', b).forEach(k => k.addEventListener('click', () => put(+k.dataset.n)));
  $('#sdNew', b).addEventListener('click', () => { fresh(); buzz(6); });
  fresh();
  return () => clearInterval(timer);
}
const GAMES = { match: renderMatch, catch: renderCatch, sudoku: renderSudoku };
