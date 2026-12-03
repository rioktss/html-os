'use strict';

/* =========================================================
   RIO MOTION — mesin spring ala iOS
   ---------------------------------------------------------
   Dasar (Apple WWDC23 "Animate with springs"):
   - Spring dijelaskan dengan  duration  dan  bounce.
       mass = 1
       stiffness = (2π / duration)²
       damping ratio ζ = 1 − bounce        (bounce ≥ 0)
   - bounce 0   → tanpa pantulan ("smooth")  — dipakai hampir semua
   - bounce .15 → "snappy",  bounce .3 → "bouncy"
   - Spring bisa mulai dengan KECEPATAN AWAL, jadi gerakan
     melanjutkan persis dari gerakan jari (kecepatan kontinu).

   Cara pakai: spring() menghasilkan kurva easing CSS linear()
   (Chrome/WebView 113+) yang bisa langsung dipasang ke
   Element.animate() maupun CSS. Kalau browser tidak mendukung,
   otomatis jatuh ke cubic-bezier.
   ========================================================= */

(() => {

  const TAU = Math.PI * 2;

  const SUPPORTS_LINEAR = (() => {
    try {
      return !!(window.CSS && CSS.supports &&
        CSS.supports('animation-timing-function', 'linear(0, 1)'));
    } catch (_) { return false; }
  })();

  const reduceMq = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* Sisa jarak y(t) menuju target (1 → 0) untuk spring
     dengan kecepatan awal v0 (satuan: jarak/detik, ternormalisasi). */
  function makeResidual(duration, bounce, v0) {
    const w = TAU / duration;                 // frekuensi alami
    const z = clamp(1 - bounce, 0.05, 1);     // damping ratio

    /* Tanpa bounce: batasi v0 agar tidak melewati target
       (overshoot yang tidak diinginkan). */
    let v = v0;
    if (z >= 0.999) v = clamp(v, -w * 3, w * 0.98);
    else v = clamp(v, -w * 3, w * 6);

    if (z >= 0.999) {
      /* critically damped */
      return {
        w, z,
        y: t => Math.exp(-w * t) * (1 + (w - v) * t),
        dy: t => Math.exp(-w * t) * ((v - w) - w * (1 + (w - v) * t))
      };
    }

    const wd = w * Math.sqrt(1 - z * z);      // frekuensi teredam
    const A = 1;
    const B = (z * w - v) / wd;

    return {
      w, z,
      y: t => Math.exp(-z * w * t) *
              (A * Math.cos(wd * t) + B * Math.sin(wd * t)),
      dy: t => Math.exp(-z * w * t) * (
              (-z * w) * (A * Math.cos(wd * t) + B * Math.sin(wd * t)) +
              (-A * wd * Math.sin(wd * t) + B * wd * Math.cos(wd * t)))
    };
  }

  /* Cari waktu spring "selesai" (praktis diam).
     Ambang 1% (bukan 0.2%) supaya durasi animasi terasa
     sesuai parameter duration — tidak molor 40-60%. */
  function settleTime(res) {
    const step = 1 / 240;
    let last = 0;
    for (let t = 0; t < 2; t += step) {
      if (Math.abs(res.y(t)) > 0.01 || Math.abs(res.dy(t)) > 0.05) last = t;
    }
    return clamp(last + step * 2, 0.16, 2);
  }

  const cache = new Map();

  /* spring({duration, bounce, velocity}) →
       { easing, duration(ms), settle(detik), curve(t) }

     velocity: kecepatan awal ternormalisasi = (px/detik) / (jarak px)
               yang akan ditempuh. Positif = searah tujuan. */
  function spring(opts = {}) {

    const duration = opts.duration || 0.5;
    const bounce   = opts.bounce   || 0;
    const velocity = Math.round((opts.velocity || 0) * 4) / 4; // bucket cache

    if (reduceMq && reduceMq.matches) {
      return { easing: 'linear', duration: 1, settle: 0.001 };
    }

    const key = duration + '|' + bounce + '|' + velocity;
    if (cache.has(key)) return cache.get(key);

    const res = makeResidual(duration, bounce, velocity);
    const T   = settleTime(res);

    let out;

    if (SUPPORTS_LINEAR) {
      /* Sampling lebih rapat: kurva mulus juga di layar 90/120Hz. */
      const N = clamp(Math.round(T * 140), 56, 180);
      const stops = [];
      for (let i = 0; i <= N; i++) {
        const t = (T * i) / N;
        const x = i === N ? 1 : 1 - res.y(t);
        stops.push(Math.round(x * 10000) / 10000);
      }
      stops[0] = 0;
      out = {
        easing: 'linear(' + stops.join(', ') + ')',
        duration: Math.round(T * 1000),
        settle: T
      };
    } else {
      out = {
        easing: bounce > 0.05
          ? 'cubic-bezier(0.34, 1.35, 0.64, 1)'
          : 'cubic-bezier(0.32, 0.72, 0, 1)',
        duration: Math.round(duration * 1000 * 1.15),
        settle: duration * 1.15
      };
    }

    out.curve = t => 1 - res.y(t);
    cache.set(key, out);
    return out;
  }

  /* Kecepatan gesture (px/ms) → kecepatan ternormalisasi.
     dir = +1 bila gerakan jari searah menuju tujuan. */
  function velNorm(pxPerMs, distPx, dir = 1) {
    if (!distPx || distPx < 1) return 0;
    return clamp((pxPerMs * 1000 * dir) / distPx, -40, 40);
  }

  const PRESETS = {
    smooth: { duration: 0.50, bounce: 0 },
    snappy: { duration: 0.40, bounce: 0.15 },
    bouncy: { duration: 0.50, bounce: 0.30 }
  };

  /* Variabel CSS supaya animasi CSS (transisi tombol, pindah
     halaman, dll.) memakai spring yang sama. */
  function installCssVars() {
    const root = document.documentElement;
    const set = (name, p) => {
      const s = spring(p);
      root.style.setProperty('--sp-' + name, s.easing);
      root.style.setProperty('--sp-' + name + '-t', s.duration + 'ms');
    };
    set('smooth', { duration: 0.42, bounce: 0 });
    set('snappy', { duration: 0.36, bounce: 0.15 });
    set('bouncy', { duration: 0.46, bounce: 0.30 });
    set('press',  { duration: 0.30, bounce: 0.22 });
  }

  installCssVars();

  window.RioMotion = { spring, velNorm, presets: PRESETS, supportsLinear: SUPPORTS_LINEAR };

})();
