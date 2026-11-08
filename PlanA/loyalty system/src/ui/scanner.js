/*
  Reads a QR code from the camera. Chrome and Android have a built-in detector (BarcodeDetector); everywhere
  else (iPhone Safari, desktop Firefox) the jsQR library reads frames from a canvas, loaded only when needed.
*/
const FRAME_MS = 110;
const SAME_CODE_MS = 3500;

const REASONS = {
  NotAllowedError: 'لم يُسمح للتطبيق باستخدام الكاميرا. فعّل الإذن من إعدادات المتصفح.',
  NotFoundError: 'لا توجد كاميرا في هذا الجهاز.',
  NotReadableError: 'الكاميرا مستخدمة في تطبيق آخر.',
  SecurityError: 'الكاميرا تحتاج اتصالاً آمناً (https).'
};

export function cameraSupported() {
  return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext !== false;
}

export function createScanner({ video, onCode, onState }) {
  let stream = null;
  let timer = 0;
  let detector = null;
  let jsQR = null;
  let canvas = null;
  let ctx2d = null;
  let busy = false;
  let last = { text: '', at: 0 };
  let running = false;

  async function loadDecoder() {
    if (detector || jsQR) return;
    if ('BarcodeDetector' in window) {
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (formats.includes('qr_code')) { detector = new window.BarcodeDetector({ formats: ['qr_code'] }); return; }
      } catch { /* fall back to jsQR */ }
    }
    jsQR = (await import('jsqr')).default;
    canvas = document.createElement('canvas');
    ctx2d = canvas.getContext('2d', { willReadFrequently: true });
  }

  async function read() {
    if (detector) {
      const found = await detector.detect(video);
      return found.length ? found[0].rawValue : '';
    }
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return '';
    const scale = Math.min(1, 640 / w);
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
    const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    return hit ? hit.data : '';
  }

  async function tick() {
    if (!running) return;
    if (!busy && video.readyState >= 2) {
      busy = true;
      try {
        const text = (await read()).trim();
        const now = Date.now();
        if (text && (text !== last.text || now - last.at > SAME_CODE_MS)) {
          last = { text, at: now };
          onCode(text);
        }
      } catch { /* a bad frame; try the next */ }
      busy = false;
    }
    timer = setTimeout(tick, FRAME_MS);
  }

  return {
    async start() {
      if (running) return;
      onState?.('starting');
      try {
        if (!cameraSupported()) throw Object.assign(new Error('insecure'), { name: 'SecurityError' });
        await loadDecoder();
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } }
        });
        video.srcObject = stream;
        video.setAttribute('playsinline', '');
        await video.play();
        running = true;
        onState?.('running');
        tick();
      } catch (err) {
        this.stop();
        onState?.('error', REASONS[err.name] || 'تعذّر تشغيل الكاميرا.');
      }
    },
    stop() {
      running = false;
      clearTimeout(timer);
      if (stream) stream.getTracks().forEach(t => t.stop());
      stream = null;
      video.srcObject = null;
      onState?.('idle');
    },
    /** Lets the same code be read again straight away (after the cashier closed its customer). */
    forget() { last = { text: '', at: 0 }; },
    hasTorch() {
      const track = stream && stream.getVideoTracks()[0];
      return !!(track && track.getCapabilities && track.getCapabilities().torch);
    },
    async torch(on) {
      const track = stream && stream.getVideoTracks()[0];
      if (!track) return false;
      try { await track.applyConstraints({ advanced: [{ torch: on }] }); return true; } catch { return false; }
    }
  };
}

/**
 * Hardware scanners that act as a keyboard type the whole code very fast and finish with Enter. This collects
 * those bursts (and ignores normal typing) and hands the text to `onCode`. Returns a function that removes it.
 */
export function listenForWedge(onCode) {
  let buf = '';
  let lastAt = 0;
  const onKey = e => {
    const target = e.target;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const now = performance.now();
    if (now - lastAt > 80) buf = '';
    lastAt = now;
    if (e.key === 'Enter') {
      if (buf.length >= 6) { e.preventDefault(); onCode(buf); }
      buf = '';
    } else if (e.key.length === 1) {
      buf += e.key;
    }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
