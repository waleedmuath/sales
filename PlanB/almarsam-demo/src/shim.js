/* Runs first inside each screen (guest, staff, owner): its calls to the server go to the Salas server living in the main page. */
(function () {
  var w = window, H = null
  for (var i = 0; i < 6 && !H; i++) { try { if (w.SALAS) H = w.SALAS } catch (e) {} if (w === w.parent) break; w = w.parent }
  try { if (!H && window.SALAS) H = window.SALAS } catch (e) {}
  if (!H) {
    // a screen opened on its own (a guest link the waiter opened in a new tab): open it inside its own page
    var p = location.pathname.replace(/[^/]*$/, ''), f = location.pathname.slice(p.length)
    var to = f === 'client.html' ? 'customer.html' + location.search.replace(/([?&])v=\d+&?/, '$1') : 'index.html'
    location.replace(p + to); return
  }
  var ROOT = H.root
  window.__salasSkipIntro = !!H.introPlaying
  function map(u) {
    if (typeof u !== 'string' || u.charAt(0) !== '/' || u.charAt(1) === '/') return u
    var m = /^\/media\/([\w.-]+)/.exec(u)
    if (m) { var b = H.media(m[1]); if (b) return b }
    if (u === '/' || u.indexOf('/?') === 0) return ROOT + 'client.html' + u.slice(1)
    if (u.indexOf('/staff/') === 0) return ROOT + 'staff.html' + u.slice(7)
    if (u.indexOf('/admin/') === 0) return ROOT + 'admin.html' + u.slice(7)
    return ROOT + u.slice(1)
  }
  window.__salasMap = map
  var of = window.fetch.bind(window)
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    var u = new URL(url, location.href)
    if (u.origin === location.origin && /^\/(api|media|wallet)(\/|$)/.test(u.pathname)) return H.fetch(input, init, u.pathname + u.search)
    if (typeof url === 'string' && url.charAt(0) === '/') return of(map(url), init)
    return of(input, init)
  }
  var ATTR = { src: 1, href: 1, poster: 1 }
  var sa = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (n, v) { return sa.call(this, n, ATTR[n] ? map(String(v)) : v) }
  function prop(C, n) {
    if (!C) return
    var d = Object.getOwnPropertyDescriptor(C.prototype, n); if (!d || !d.set) return
    Object.defineProperty(C.prototype, n, { configurable: true, enumerable: d.enumerable, get: d.get, set: function (v) { d.set.call(this, map(String(v))) } })
  }
  prop(window.HTMLImageElement, 'src'); prop(window.HTMLSourceElement, 'src'); prop(window.HTMLVideoElement, 'src'); prop(window.HTMLAudioElement, 'src')
  prop(window.HTMLMediaElement, 'src'); prop(window.HTMLVideoElement, 'poster'); prop(window.HTMLIFrameElement, 'src'); prop(window.HTMLAnchorElement, 'href'); prop(window.HTMLLinkElement, 'href')
  var oo = window.open; window.open = function (u, t, f) { return oo.call(window, typeof u === 'string' ? map(u) : u, t, f) }
  try { Object.defineProperty(navigator, 'serviceWorker', { value: { register: function () { return Promise.reject(new Error('demo')) }, getRegistrations: function () { return Promise.resolve([]) }, addEventListener: function () {} }, configurable: true }) } catch (e) {}
  // fix the plain HTML the page starts with (icons, preloads)
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[src],[href]').forEach(function (el) { ['src', 'href'].forEach(function (a) { var v = el.getAttribute(a); if (v && v.charAt(0) === '/' && v.charAt(1) !== '/') sa.call(el, a, map(v)) }) })
  })
  // CSS masks and backgrounds in the built style sheets point at /media/emblem.png and /wm-*.png
  var css = document.createElement('style'); css.id = 'salas-emblem'
  function emblemCss() {
    var e = H.media('emblem.png') || ROOT + 'emblem.png'
    css.textContent = ':root{--salas-emblem:url("' + e + '")}'
  }
  emblemCss(); document.head && document.head.appendChild(css)
  H.onBrand(function () { emblemCss() })
})();
