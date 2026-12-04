'use strict';

/* =========================================================
   UTIL
   ========================================================= */

const $ = id => document.getElementById(id);

const nowT = () => performance.now();

const clamp = (v, min, max) =>
  Math.max(min, Math.min(max, v));

function stopAnims(el) {
  if (!el || !el.getAnimations) return;
  el.getAnimations().forEach(a => {
    try { a.cancel(); } catch (_) {}
  });
}

function setTxt(id, value) {
  const el = $(id);
  if (el) el.textContent = value;
}

/* Callback dipanggil BAIK saat animasi selesai
   MAUPUN saat dibatalkan — inti self-healing. */
function onSettled(a, fn) {
  try {
    if (a.finished && typeof a.finished.then === 'function') {
      a.finished.then(fn, fn);
    }
  } catch (_) {}
  a.onfinish = fn;
  a.oncancel = fn;
}

/* Kecepatan gesture hanya dihitung bila sentuhan
   masih segar — cegah "flick palsu". */
function freshVel(st, maxAge = 120) {
  if (!st) return 0;
  if (nowT() - st.lastT > maxAge) return 0;
  return st.vel;
}

/* Bekukan kondisi visual sekarang (termasuk nilai animasi
   yang sedang berjalan) ke inline style, supaya gesture baru
   mulai persis dari posisi yang terlihat. */
function bakeVisual(el) {
  if (!el) return;
  const cs = getComputedStyle(el);
  el.style.transition = 'none';
  el.style.transform =
    cs.transform && cs.transform !== 'none' ? cs.transform : '';
  if (cs.borderRadius && cs.borderRadius !== '0px') {
    el.style.borderRadius = cs.borderRadius;
  } else {
    el.style.borderRadius = '';
  }
  const o = parseFloat(cs.opacity);
  el.style.opacity = (isNaN(o) || o >= 1) ? '' : String(o);
}

/* =========================================================
   ORIGINWEB-LIKE CURVES
   ========================================================= */

const EASE = {
  ios:     'cubic-bezier(0.32, 0.72, 0, 1)',
  spring:  'cubic-bezier(0.20, 1.20, 0.35, 1)',
  close:   'cubic-bezier(0.50, 0, 1, 1)',
  easeOut: 'cubic-bezier(.22,1,.36,1)'
};

/* =========================================================
   SPRING (lihat motion.js) — gerakan ala iOS:
   tanpa overshoot untuk buka/tutup app, sedikit "hidup"
   (bounce) untuk elemen kecil, dan kecepatan jari terbawa.
   ========================================================= */

const M = window.RioMotion;

const SP = {
  open:      M.spring({ duration: .46, bounce: 0   }),
  close:     M.spring({ duration: .38, bounce: 0   }),
  closeFast: M.spring({ duration: .28, bounce: 0   }),
  home:      M.spring({ duration: .50, bounce: 0   }),
  pop:       M.spring({ duration: .52, bounce: .26 }),
  dock:      M.spring({ duration: .56, bounce: .20 }),
  back:      M.spring({ duration: .46, bounce: .20 }),
  lockIn:    M.spring({ duration: .42, bounce: 0   }),
  absorb:    M.spring({ duration: .38, bounce: 0   })
};

/* Opsi animasi dari preset spring */
const spOpts = (sp, extra) =>
  Object.assign({ duration: sp.duration, easing: sp.easing }, extra);

/* Translasi Y dari string transform (matrix / translate3d) */
function readTy(str) {
  if (!str || str === 'none') return 0;
  let m = str.match(/matrix\(([^)]+)\)/);
  if (m) { const p = m[1].split(',').map(parseFloat); return p[5] || 0; }
  m = str.match(/matrix3d\(([^)]+)\)/);
  if (m) { const p = m[1].split(',').map(parseFloat); return p[13] || 0; }
  m = str.match(/translate3d\(\s*[^,]+,\s*(-?[\d.]+)px/);
  if (m) return parseFloat(m[1]);
  return 0;
}

/* =========================================================
   ELEMENTS
   ========================================================= */

const lockscreen = $('lockscreen');
const phone      = $('mainPhone');
const cc         = $('control-center');
const navbar     = $('navbar');
const navPill    = $('nav-pill');
const grid       = $('app-grid');
const dock       = $('dock');

/* =========================================================
   STATE
   ========================================================= */

let phoneShown  = false;
let peeking     = false;
let ccOpen      = false;
let ccSeq       = 0;   /* pelindung transisi control center */
let lsSeq       = 0;   /* pelindung transisi lockscreen      */
let lockSeq     = 0;   /* pelindung timer hidePhone          */

let appEl       = null;
let appIconEl   = null;
let appId       = null;
let appPhase    = 'closed';  /* closed | opening | open | closing */
let appSeq      = 0;         /* pelindung transisi app             */
let appRect     = null;

let lastTap       = 0;
let lastTouchTime = 0;
let blurTimer     = null;

let battLevel = Math.floor(Math.random() * 15) + 75;
let battReal  = null;

/* =========================================================
   FX REGISTRY — perbaikan utama bug "icon hilang"
   =========================================================
   Dulu: animasi fill:'forwards' + inline opacity:'0'
   dibatalkan di tengah jalan tanpa cleanup → icon nyangkut
   hilang selamanya.
   Sekarang: SETIAP animasi dekoratif terdaftar, dan cleanup
   DIJAMIN berjalan baik saat selesai maupun dibatalkan.
*/

function makeFx(a, cleanup) {
  const fx = { a, done: false, run: null };
  fx.run = () => {
    if (fx.done) return;
    fx.done = true;
    try { a.cancel(); } catch (_) {}
    if (cleanup) cleanup();
  };
  onSettled(a, fx.run);
  return fx;
}

const entranceFx = [];  /* animasi masuk home (bloom/stagger) */
const homeFx     = [];  /* efek home saat app buka/tutup/lock */

function regEntrance(a, cleanup) {
  const fx = makeFx(a, cleanup);
  entranceFx.push(fx);
  return fx;
}

function regHomeFx(a, cleanup) {
  const fx = makeFx(a, cleanup);
  homeFx.push(fx);
  return fx;
}

/* Lompat ke kondisi akhir — dipakai sebelum mengukur posisi
   icon supaya pengukuran selalu akurat. */
function finishEntranceFx() {
  entranceFx.forEach(fx => {
    if (fx.done) return;
    try { fx.a.finish(); } catch (_) {}
    fx.run();
  });
  entranceFx.length = 0;
}

function clearHomeFx() {
  homeFx.forEach(fx => fx.run());
  homeFx.length = 0;
}

/* =========================================================
   PREVENT BROWSER GESTURE
   ========================================================= */

document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick',     e => e.preventDefault());

/* =========================================================
   CLOCK
   ========================================================= */

function updateClock() {
  const d = new Date();

  const t =
    `${String(d.getHours()).padStart(2,'0')}:` +
    `${String(d.getMinutes()).padStart(2,'0')}`;

  setTxt('lock-time',   t);
  setTxt('ls-time',     t);
  setTxt('status-time', t);

  setTxt('lock-date', d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }));
}

/* =========================================================
   BATTERY
   ========================================================= */

function paintBattery(b) {
  [
    ['battery-fill', 'battery-pct'],
    ['ls-batt-fill', 'ls-batt-pct']
  ].forEach(([fillId, pctId]) => {
    const fill = $(fillId);
    const pct  = $(pctId);
    if (!fill || !pct) return;
    fill.style.width = b + '%';
    fill.classList.toggle('low', b <= 20);
    pct.textContent = b + '%';
  });
}

async function initBattery() {
  try {
    if (navigator.getBattery) {
      const b = await navigator.getBattery();
      battReal = b;
      const sync = () => {
        battLevel = Math.round(b.level * 100);
        paintBattery(battLevel);
      };
      b.addEventListener('levelchange', sync);
      sync();
    }
  } catch (_) {}
}

function updateBattery() {
  if (!battReal && Math.random() < .25) {
    battLevel = clamp(battLevel + (Math.random() < .5 ? -1 : 1), 42, 100);
  }
  paintBattery(battLevel);
}

/* =========================================================
   BOOT
   ========================================================= */

window.addEventListener('load', () => {

  updateClock();
  updateBattery();
  initBattery();

  setInterval(updateClock, 1000);
  setInterval(updateBattery, 5000);

  setTimeout(() => {

    const loading = $('loading-screen');
    if (!loading) return;

    const fade = loading.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 650, easing: EASE.easeOut, fill: 'forwards' }
    );

    onSettled(fade, () => {
      loading.style.display = 'none';
      try { fade.cancel(); } catch (_) {}
    });

  }, 2500);
});

/* =========================================================
   PHONE SHOW/HIDE
   ========================================================= */

function showPhone(withEntrance = false) {

  phoneShown = true;

  phone.style.display  = 'flex';
  navbar.style.display = 'flex';

  /* Jaring pengaman: tidak ada icon yang boleh
     nyangkut transparan. */
  document.querySelectorAll('#mainPhone .app-icon').forEach(el => {
    el.style.opacity   = '';
    el.style.transform = '';
  });

  if (withEntrance) homeEntrance();
}

function hidePhone() {
  phoneShown = false;
  phone.style.display  = 'none';
  navbar.style.display = 'none';
}

/* =========================================================
   HOME ENTRANCE
   ========================================================= */

function homeEntrance(light = false) {

  clearHomeFx();
  finishEntranceFx();

  /* Saat unlock dari kondisi peek, home SUDAH terlihat di
     belakang lockscreen — jangan replay stagger (flash). */
  if (light) {
    const s = phone.animate(
      [
        { transform: 'scale(1.03)', opacity: .94 },
        { transform: 'scale(1)',    opacity: 1 }
      ],
      spOpts(SP.home, { fill: 'forwards' })
    );
    regEntrance(s, () => {
      phone.style.transform = '';
      phone.style.opacity   = '';
    });
    return;
  }

  /* Bloom */
  const bloom = phone.animate(
    [
      { transform: 'scale(1.07)', opacity: 0 },
      { transform: 'scale(1)',    opacity: 1 }
    ],
    spOpts(SP.home, { fill: 'forwards' })
  );
  regEntrance(bloom, () => {
    phone.style.transform = '';
    phone.style.opacity   = '';
  });

  /* Stagger icon */
  document.querySelectorAll('#mainPhone .app-icon').forEach((el, i) => {
    const a = el.animate(
      [
        { transform: 'translateY(30px) scale(.5)', opacity: 0 },
        { transform: 'translateY(0) scale(1)',     opacity: 1 }
      ],
      spOpts(SP.pop, { delay: 90 + i * 38, fill: 'backwards' })
    );
    regEntrance(a);
  });

  /* Dock */
  if (dock) {
    const d = dock.animate(
      [
        { transform: 'translateX(-50%) translateY(48px)', opacity: 0 },
        { transform: 'translateX(-50%) translateY(0)',    opacity: 1 }
      ],
      spOpts(SP.dock, { delay: 260, fill: 'backwards' })
    );
    regEntrance(d, () => { dock.style.transform = ''; });
  }

  /* Navbar */
  const n = navbar.animate(
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: 320, delay: 240, easing: 'ease-out', fill: 'backwards' }
  );
  regEntrance(n);
}

/* =========================================================
   LOCKSCREEN — gaya iOS

   Lapisan:
     .lock-wallpaper  latar: DIAM, memudar saat unlock
     .ls-ui           jam, status, tombol: ikut jari & terangkat

   Saat ditarik naik, home di belakang ikut "mengecil dari besar"
   (1.10 → 1) mengikuti progres tarikan, lalu spring menyelesaikan
   sisa gerakan dengan KECEPATAN jari (momentum terbawa).
   ========================================================= */

const lockUI     = $('ls-ui');
const lockWall   = lockscreen.querySelector('.lock-wallpaper');
const PEEK_SCALE = 1.10;

let lk = null;

const lockProgress = up => clamp(up / (window.innerHeight * .55), 0, 1);

/* Kondisi visual sekarang (termasuk yang sedang beranimasi) */
function lockSnapshot() {
  const u = getComputedStyle(lockUI);
  const p = getComputedStyle(phone);
  return {
    T:  u.transform === 'none' ? 'translate3d(0,0,0)' : u.transform,
    O:  parseFloat(u.opacity),
    W:  parseFloat(getComputedStyle(lockWall).opacity),
    pT: p.transform === 'none' ? 'scale(1)' : p.transform,
    pO: parseFloat(p.opacity)
  };
}

function lockStopAll() {
  stopAnims(lockUI);
  stopAnims(lockWall);
}

function lockResetInline() {
  lockUI.style.transform   = '';
  lockUI.style.opacity     = '';
  lockUI.style.transition  = '';
  lockWall.style.opacity   = '';
  lockWall.style.transition = '';
}

function lockCancel(list) {
  list.forEach(a => { try { a && a.cancel(); } catch (_) {} });
}

/* Terapkan posisi jari ke semua lapisan */
function lockApplyDrag(dy) {

  if (dy >= 0) {
    /* Rubber band ke bawah */
    lockUI.style.transform = `translate3d(0, ${dy * .35}px, 0)`;
    lockUI.style.opacity   = '1';
    lockWall.style.opacity = '1';
    return;
  }

  const p = lockProgress(-dy);

  lockUI.style.transform =
    `translate3d(0, ${dy}px, 0) scale(${1 - .06 * p})`;
  lockUI.style.opacity   = String(clamp(1 - p * 1.15, 0, 1));
  lockWall.style.opacity = String(1 - p);

  if (peeking) {
    phone.style.opacity   = String(p);
    phone.style.transform =
      `scale(${PEEK_SCALE - (PEEK_SCALE - 1) * p})`;
  }
}

lockscreen.addEventListener('touchstart', e => {

  const t = e.touches[0];

  /* Bekukan posisi visual sekarang, lalu hentikan animasi
     lama — drag baru selalu mulai dari posisi terlihat. */
  ++lsSeq;

  const s = lockSnapshot();
  lockStopAll();

  lockUI.style.transition   = 'none';
  lockUI.style.transform    = s.T;
  lockUI.style.opacity      = String(s.O);
  lockWall.style.opacity    = String(s.W);

  if (peeking) {
    stopAnims(phone);
    phone.style.transform = s.pT;
    phone.style.opacity   = String(s.pO);
  }

  lockscreen.style.pointerEvents = '';

  lk = {
    y0: t.clientY,
    lastY: t.clientY,
    lastT: nowT(),
    vel: 0,
    dragging: false
  };
}, { passive: true });

lockscreen.addEventListener('touchmove', e => {

  if (!lk) return;

  const t  = e.touches[0];
  const ts = nowT();

  lk.vel = (t.clientY - lk.lastY) / Math.max(ts - lk.lastT, 1);
  lk.lastY = t.clientY;
  lk.lastT = ts;

  const dy = t.clientY - lk.y0;

  if (!lk.dragging && Math.abs(dy) > 6) lk.dragging = true;
  if (!lk.dragging) return;

  if (e.cancelable) e.preventDefault();

  /* Mulai menampilkan home sebelum lockscreen selesai */
  if (!peeking && dy < -24 && !phoneShown) {
    showPhone(false);
    peeking = true;
    phone.style.opacity   = '0';
    phone.style.transform = `scale(${PEEK_SCALE})`;
  }

  lockApplyDrag(dy);

}, { passive: false });

lockscreen.addEventListener('touchend', e => {

  if (!lk) return;

  const dy  = e.changedTouches[0].clientY - lk.y0;
  const vel = freshVel(lk);

  lk = null;

  if (dy < -90 || (dy < -30 && vel < -.55)) {
    unlockPhone(vel);
  } else {
    lockBack(vel);
  }
});

lockscreen.addEventListener('touchcancel', () => {
  if (lk) {
    lk = null;
    lockBack();
  }
});

/* =========================================================
   LOCK BACK — spring kembali (dengan momentum jari)
   ========================================================= */

function lockBack(vel = 0) {

  const seq = ++lsSeq;

  const s = lockSnapshot();
  lockStopAll();
  if (peeking) stopAnims(phone);

  const ty0 = readTy(s.T);
  const spB = M.spring({
    duration: .46, bounce: .16,
    velocity: M.velNorm(vel, Math.abs(ty0), ty0 > 0 ? -1 : 1)
  });

  const aU = lockUI.animate(
    [{ transform: s.T }, { transform: 'translate3d(0,0,0) scale(1)' }],
    spOpts(spB, { fill: 'forwards' })
  );
  const aO = lockUI.animate(
    [{ opacity: s.O }, { opacity: 1 }],
    { duration: 240, easing: 'ease-out', fill: 'forwards' }
  );
  const aW = lockWall.animate(
    [{ opacity: s.W }, { opacity: 1 }],
    { duration: 240, easing: 'ease-out', fill: 'forwards' }
  );
  let aP = null;
  if (peeking) {
    aP = phone.animate(
      [
        { transform: s.pT, opacity: s.pO },
        { transform: `scale(${PEEK_SCALE})`, opacity: 0 }
      ],
      { duration: 240, easing: 'ease-in', fill: 'forwards' }
    );
  }

  onSettled(aU, () => {
    if (seq !== lsSeq) return;
    lockCancel([aU, aO, aW, aP]);
    lockResetInline();
    if (peeking) {
      phone.style.transform = '';
      phone.style.opacity   = '';
      hidePhone();
      peeking = false;
    }
  });
}

/* =========================================================
   UNLOCK — jam/tombol terangkat, wallpaper memudar, home
   "mendarat" dari besar ke ukuran normal
   ========================================================= */

function unlockPhone(vel = 0) {

  const wasPeek = peeking;
  peeking = false;

  /* Matikan timer hidePhone yang tertunda */
  ++lockSeq;

  /* Bila ada app yang sedang closing, selesaikan instan */
  if (appPhase === 'closing') {
    ++appSeq;
    forceCloseCleanup();
  }

  const s = lockSnapshot();

  if (!phoneShown) showPhone(false);

  /* ----- HOME ----- */
  if (wasPeek) {
    /* Sudah terlihat di belakang lockscreen — lanjutkan dari
       kondisi sekarang (tanpa replay stagger → tanpa flash). */
    clearHomeFx();
    finishEntranceFx();
    stopAnims(phone);

    const h = phone.animate(
      [
        { transform: s.pT, opacity: s.pO },
        { transform: 'scale(1)', opacity: 1 }
      ],
      spOpts(SP.home, { fill: 'forwards' })
    );
    regEntrance(h, () => {
      phone.style.transform = '';
      phone.style.opacity   = '';
    });
  } else {
    homeEntrance(false);
  }

  /* ----- LOCKSCREEN ----- */
  const seq = ++lsSeq;

  lockStopAll();
  lockscreen.style.pointerEvents = 'none';

  const H      = window.innerHeight;
  const ty0    = readTy(s.T);
  const target = -H * .42;

  const spL = M.spring({
    duration: .5, bounce: 0,
    velocity: M.velNorm(vel, Math.abs(target - ty0), -1)
  });

  const lift = lockUI.animate(
    [
      { transform: s.T },
      { transform: `translate3d(0,${target}px,0) scale(.94)` }
    ],
    spOpts(spL, { fill: 'forwards' })
  );
  const fade = lockUI.animate(
    [{ opacity: s.O }, { opacity: 0 }],
    { duration: 300, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }
  );
  const wall = lockWall.animate(
    [{ opacity: s.W }, { opacity: 0 }],
    { duration: 420, easing: 'cubic-bezier(.25,.1,.25,1)', fill: 'forwards' }
  );

  onSettled(lift, () => {
    if (seq !== lsSeq) return;
    lockCancel([lift, fade, wall]);

    lockscreen.style.display       = 'none';
    lockscreen.style.pointerEvents = '';
    lockscreen.classList.remove('hide');
    lockResetInline();
  });
}

/* =========================================================
   LOCK PHONE
   ========================================================= */

function lockPhone() {

  if (!phoneShown) return;

  const seq = ++lockSeq;

  peeking = false;

  if (ccOpen) settleCC(false);

  if (window.RioNav) RioNav.cancelRecents();

  const hadApp = appIsOpen() && appEl;

  finishEntranceFx();
  clearHomeFx();

  if (hadApp) {
    closeApp({ spring: SP.closeFast });
  }

  ++lsSeq;
  lockStopAll();
  stopAnims(lockscreen);
  lockResetInline();

  lockscreen.style.display       = 'flex';
  lockscreen.style.transform     = '';
  lockscreen.style.opacity       = '';
  lockscreen.style.transition    = '';
  lockscreen.style.pointerEvents = '';
  lockscreen.classList.remove('hide');

  /* Jam & tombol turun halus (sedikit membesar → normal),
     wallpaper meredup masuk */
  const dropSeq = ++lsSeq;

  const drop = lockUI.animate(
    [
      { transform: 'translate3d(0,-3%,0) scale(1.05)', opacity: 0 },
      { transform: 'translate3d(0,0,0) scale(1)',      opacity: 1 }
    ],
    spOpts(SP.lockIn, { fill: 'forwards' })
  );
  const wallIn = lockWall.animate(
    [{ opacity: 0 }, { opacity: 1 }],
    { duration: 320, easing: 'ease-out', fill: 'forwards' }
  );

  onSettled(drop, () => {
    if (dropSeq !== lsSeq) return;
    lockCancel([drop, wallIn]);
    lockResetInline();
  });

  /* Home terserap ke belakang.
     CATATAN: .app-grid di CSS memakai transform !important,
     jadi animasi transform grid SELALU kalah di cascade.
     Efek "absorb" dianimasikan di elemen .phone (bebas
     !important) — hasilnya tetap terlihat seperti iOS. */
  const absorb = phone.animate(
    [
      { transform: 'scale(1)',   opacity: 1 },
      { transform: 'scale(.9)',  opacity: 0 }
    ],
    spOpts(SP.absorb, { fill: 'forwards' })
  );
  regHomeFx(absorb, () => {
    phone.style.transform = '';
    phone.style.opacity   = '';
  });

  const hideDelay = hadApp ? 440 : 380;

  setTimeout(() => {
    if (seq === lockSeq) hidePhone();
  }, hideDelay);
}

/* =========================================================
   CONTROL CENTER
   ========================================================= */

function ccHeight() {
  return cc.offsetHeight || 320;
}

/* Baca progres visual CC dari computed style —
   termasuk animasi yang sedang berjalan. */
function ccReadProgress() {
  const m = getComputedStyle(cc).transform;
  if (!m || m === 'none') return ccOpen ? 1 : 0;

  let ty = null;
  let mm = m.match(/matrix\(([^)]+)\)/);
  if (mm) {
    const p = mm[1].split(',').map(parseFloat);
    if (p.length >= 6) ty = p[5];
  } else {
    mm = m.match(/matrix3d\(([^)]+)\)/);
    if (mm) {
      const p = mm[1].split(',').map(parseFloat);
      if (p.length >= 14) ty = p[13];
    }
  }
  if (ty === null) return ccOpen ? 1 : 0;
  return clamp(1 + ty / ccHeight(), 0, 1);
}

function ccPin() {

  ++ccSeq;

  const m = getComputedStyle(cc).transform;

  cc.style.transition = 'none';
  cc.style.transform =
    m && m !== 'none'
      ? m
      : `translate3d(0, ${-ccHeight()}px, 0)`;

  stopAnims(cc);
}

function ccDrag(progress) {
  const p = clamp(progress, 0, 1);
  cc.style.transform =
    `translate3d(0, ${(p - 1) * ccHeight()}px, 0)`;
}

function settleCC(open, instant = false, vel = 0) {

  const p0  = ccReadProgress();
  const seq = ++ccSeq;

  stopAnims(cc);

  ccOpen = open;

  const h = ccHeight();

  if (instant) {
    cc.style.transition = 'none';
    cc.classList.toggle('open', open);
    cc.style.transform = '';
    void cc.offsetHeight;
    cc.style.transition = '';
    return;
  }

  cc.style.transition = 'none';
  cc.classList.toggle('open', open);

  const fromY = (p0 - 1) * h;
  const toY   = open ? 0 : -h;

  cc.style.transform = `translate3d(0, ${fromY}px, 0)`;
  void cc.offsetHeight;

  /* Spring dengan kecepatan jari (turun = positif) */
  const ccDist = Math.abs(toY - fromY);
  const spC = M.spring({
    duration: open ? .46 : .38,
    bounce:   open ? .12 : 0,
    velocity: M.velNorm(vel, ccDist, open ? 1 : -1)
  });

  const a = cc.animate(
    [
      { transform: `translate3d(0, ${fromY}px, 0)` },
      { transform: `translate3d(0, ${toY}px, 0)` }
    ],
    spOpts(spC, { fill: 'forwards' })
  );

  onSettled(a, () => {
    if (seq !== ccSeq) return;
    try { a.cancel(); } catch (_) {}
    cc.style.transition = 'none';
    cc.style.transform  = '';
    void cc.offsetHeight;
    cc.style.transition = '';
  });
}

/* =========================================================
   HOME / CC TOUCH SURFACE
   ========================================================= */

let sf = null;

function bindSurface(el) {

  el.addEventListener('touchstart', e => {

    const t = e.touches[0];

    sf = {
      x0: t.clientX,
      y0: t.clientY,
      lastY: t.clientY,
      lastT: nowT(),
      vel: 0,
      moved: false,
      pinned: false,
      edge: appIsOpen() ? 52 : 80
    };

    lastTouchTime = nowT();

    /* Selesaikan entrance agar posisi icon akurat —
       TANPA menyentuh animasi transisi app. */
    if (el === phone) finishEntranceFx();
  }, { passive: true });

  el.addEventListener('touchmove', e => {

    if (!sf) return;

    const t  = e.touches[0];
    const ts = nowT();

    sf.vel = (t.clientY - sf.lastY) / Math.max(ts - sf.lastT, 1);
    sf.lastY = t.clientY;
    sf.lastT = ts;

    const dy = t.clientY - sf.y0;

    if (
      Math.abs(dy) > 8 ||
      Math.abs(t.clientX - sf.x0) > 8
    ) {
      sf.moved = true;
    }

    if (!phoneShown) return;

    /* Buka control center */
    if (!ccOpen && sf.y0 < sf.edge && dy > 0) {

      if (!sf.pinned) {
        ccPin();
        sf.pinned = true;
      }

      if (e.cancelable) e.preventDefault();

      const p = Math.min(dy / 240, 1);

      /* Origin-like resistance */
      ccDrag(1 - Math.pow(1 - p, 1.7));
    }
    /* Tutup control center */
    else if (ccOpen && dy < 0) {

      if (!sf.pinned) {
        ccPin();
        sf.pinned = true;
      }

      if (e.cancelable) e.preventDefault();

      ccDrag(1 + dy / 240);
    }
  }, { passive: false });

  el.addEventListener('touchend', e => {

    if (!sf) return;

    const s = sf;
    sf = null;

    const dy  = e.changedTouches[0].clientY - s.y0;
    const vel = freshVel(s);

    if (s.pinned) {

      if (!ccOpen && s.y0 < s.edge && dy > 0) {
        settleCC(dy > 100 || vel > .6, false, vel);
      } else if (ccOpen && dy < 0) {
        settleCC(!(-dy > 100 || vel < -.6), false, vel);
      } else {
        settleCC(ccOpen);
      }

      return;
    }

    if (s.moved) return;

    /* App icon tap */
    const icon =
      e.target.closest
        ? e.target.closest('.app-icon')
        : null;

    if (
      el === phone &&
      phoneShown &&
      !appIsOpen() &&
      !ccOpen &&
      icon
    ) {
      if (e.cancelable) e.preventDefault();
      if (!openAppFromIcon(icon)) icon.click();
      lastTap = 0;
      return;
    }

    /* Double tap area kosong = lock */
    if (
      el === phone &&
      phoneShown &&
      !appIsOpen() &&
      !ccOpen &&
      !(
        e.target.closest &&
        e.target.closest('.cc, button, a, .app-icon')
      )
    ) {
      if (e.cancelable) e.preventDefault();

      const t = nowT();

      if (t - lastTap < 300) {
        lastTap = 0;
        lockPhone();
      } else {
        lastTap = t;
      }
    }
  });

  el.addEventListener('touchcancel', () => {
    if (sf && sf.pinned) settleCC(ccOpen);
    sf = null;
  });
}

/* =========================================================
   BIND SURFACES
   ========================================================= */

[
  phone,
  cc,
  ...document.querySelectorAll('.app-window')
].forEach(bindSurface);

/* =========================================================
   APP ICON -> APP WINDOW RESOLVER
   ========================================================= */

/* Dua cara memasang icon di HTML, keduanya didukung:
     1. onclick="openApp('app-camera', this)"
     2. data-app="camera"   (id = camera, app-camera, dst.) */
function resolveAppId(icon) {

  if (!icon) return null;

  const d = icon.dataset || {};
  const raw =
    d.app || d.appId || d.appWindow ||
    d.target || d.window || d.open;

  if (raw) {
    const id = String(raw);
    if ($(id)) return id;
    if ($('app-' + id)) return 'app-' + id;
  }

  const oc = icon.getAttribute('onclick') || '';
  const m  = oc.match(/openApp\(\s*['"]([^'"]+)['"]/);
  if (m && $(m[1])) return m[1];

  return null;
}

function openAppFromIcon(icon) {
  if (!icon || !phoneShown || ccOpen || appIsOpen()) return false;
  const id = resolveAppId(icon);
  if (!id) return false;
  openApp(id, icon);
  return true;
}

/* =========================================================
   DESKTOP FALLBACK
   ========================================================= */

phone.addEventListener('click', e => {

  if (nowT() - lastTouchTime < 500) return;

  const icon =
    e.target.closest
      ? e.target.closest('.app-icon')
      : null;

  if (icon && phoneShown && !appIsOpen() && !ccOpen) {
    if (openAppFromIcon(icon)) return;
  }

  if (
    e.detail >= 2 &&
    !(
      e.target.closest &&
      e.target.closest('.app-icon, .cc, button, a')
    )
  ) {
    lockPhone();
  }
});

/* =========================================================
   GET ICON RECT
   ========================================================= */

function getIconRect(icon) {
  const r = icon.getBoundingClientRect();
  return {
    left: r.left, top: r.top,
    width: r.width, height: r.height,
    right: r.right, bottom: r.bottom
  };
}

/* =========================================================
   APP STATE HELPERS
   ========================================================= */

function appIsOpen() {
  return appPhase === 'open' || appPhase === 'opening';
}

/* Penutupan paksa: dipakai saat transisi close selesai,
   saat app lain dibuka di tengah closing, atau saat unlock. */
function forceCloseCleanup() {
  if (!appEl) return;

  const app = appEl;

  stopAnims(app);
  if (appIconEl) stopAnims(appIconEl);

  app.classList.remove('open');
  app.style.display        = 'none';
  app.style.pointerEvents  = '';
  app.style.transform      = '';
  app.style.transformOrigin = '';
  app.style.opacity        = '';
  app.style.borderRadius   = '';
  app.style.transition     = '';

  appEl     = null;
  appIconEl = null;
  appId     = null;
  appPhase  = 'closed';
}

/* =========================================================
   APP OPEN
   ========================================================= */

function openApp(id, iconEl, origin) {

  if (!iconEl || !phoneShown) return;

  const app = $(id);
  if (!app) return;

  if (appIsOpen()) return;

  const reversing =
    appPhase === 'closing' && appEl === app;

  if (appPhase === 'closing' && appEl && appEl !== app) {
    forceCloseCleanup();
  }

  const seq = ++appSeq;

  /* Selesaikan entrance agar pengukuran icon akurat */
  finishEntranceFx();

  /* Tangkap kondisi visual app untuk reverse */
  let fromT, fromR, fromO;

  if (reversing) {
    const cs = getComputedStyle(app);
    fromT = cs.transform && cs.transform !== 'none'
      ? cs.transform
      : 'translate3d(0,0,0)';
    fromR = cs.borderRadius || '0px';
    fromO = cs.opacity || '1';
  }

  /* Opacity home sekarang — supaya reverse mulus */
  const g0 = grid ? parseFloat(getComputedStyle(grid).opacity) : 1;
  const d0 = dock ? parseFloat(getComputedStyle(dock).opacity) : 1;

  stopAnims(app);
  stopAnims(iconEl);

  clearHomeFx();

  if (ccOpen) settleCC(false);

  appEl     = app;
  appIconEl = iconEl;
  appId     = id;
  appPhase  = 'opening';

  const W = window.innerWidth;
  const H = window.innerHeight;

  appRect = { left: 0, top: 0, width: W, height: H };

  /* Ukur icon SEBELUM home disembunyikan.
     Dari Recents, titik asal = posisi kartu (origin). */
  const r = origin || getIconRect(iconEl);

  const sx = Math.max(r.width / W, .02);
  const sy = Math.max(r.height / H, .02);

  const iconRadius = origin
    ? (origin.radius || 0)
    : (parseFloat(getComputedStyle(iconEl).borderRadius) || 14);

  const startRadius = iconRadius / Math.min(sx, sy);

  if (!reversing) {
    fromT = `translate3d(${r.left}px,${r.top}px,0) scale(${sx},${sy})`;
    fromR = `${startRadius}px`;
    fromO = origin ? '1' : '0';
  }

  if (grid) grid.style.transition = 'none';
  if (dock) dock.style.transition = 'none';

  phone.classList.add('app-open');

  clearTimeout(blurTimer);
  phone.classList.add('blur');

  /* Home memudar HALUS (WAAPI menang atas deklarasi normal
     ".phone.app-open .app-grid { opacity: 0 }" di cascade,
     jadi tidak ada snap lagi). Transform grid sengaja tidak
     disentung karena CSS-mu memakai !important. */
  if (grid) {
    const ga = grid.animate(
      [{ opacity: g0 }, { opacity: 0 }],
      { duration: 420, easing: EASE.easeOut, fill: 'forwards' }
    );
    regHomeFx(ga, () => { grid.style.transition = ''; });
  }

  if (dock) {
    const da = dock.animate(
      [
        { opacity: d0, transform: 'translateX(-50%)' },
        { opacity: 0,  transform: 'translateX(-50%) scale(.94)' }
      ],
      { duration: 420, easing: EASE.easeOut, fill: 'forwards' }
    );
    regHomeFx(da, () => { dock.style.transition = ''; });
  }

  app.classList.add('open');
  app.style.display         = 'flex';
  app.style.pointerEvents   = 'auto';
  app.style.transformOrigin = '0 0';
  app.style.transition      = 'none';

  /* OPEN: zoom dari icon ke layar penuh — SPRING (tanpa overshoot).
     Posisi/ukuran/radius satu spring supaya selalu sinkron;
     opacity dipisah dan cepat, jadi isi app langsung terlihat
     saat jendela masih tumbuh (seperti iOS). */
  const zoom = app.animate(
    [
      { transform: fromT, borderRadius: fromR },
      { transform: 'translate3d(0,0,0) scale(1,1)', borderRadius: '0px' }
    ],
    spOpts(SP.open, { fill: 'forwards', composite: 'replace' })
  );

  const fadeIn = app.animate(
    [
      { opacity: parseFloat(fromO) || 0 },
      { opacity: 1 }
    ],
    { duration: 170, easing: 'cubic-bezier(.25,.1,.25,1)', fill: 'forwards' }
  );

  onSettled(zoom, () => {
    if (seq !== appSeq) return;
    try { zoom.cancel(); } catch (_) {}
    try { fadeIn.cancel(); } catch (_) {}
    app.style.transition   = '';
    app.style.transform    = '';
    app.style.opacity      = '';
    app.style.borderRadius = '';
    if (appPhase === 'opening') appPhase = 'open';
  });

  /* Catat untuk daftar "aplikasi terbaru" */
  if (window.RioNav) RioNav.touch(id);
}

/* =========================================================
   CLOSE APP
   ========================================================= */

function closeApp(opts = {}) {

  if (!appIsOpen() || !appEl || !appIconEl) return;

  const app  = appEl;
  const icon = appIconEl;

  /* Tangkap kondisi visual SEBELUM animasi dibatalkan */
  const cs = getComputedStyle(app);

  const fromT = cs.transform && cs.transform !== 'none'
    ? cs.transform
    : 'translate3d(0,0,0) scale(1)';
  const fromR = cs.borderRadius || '0px';
  const fromO = cs.opacity || '1';

  const g0 = grid ? parseFloat(getComputedStyle(grid).opacity) : 1;
  const d0 = dock ? parseFloat(getComputedStyle(dock).opacity) : 1;

  const seq = ++appSeq;
  appPhase = 'closing';

  stopAnims(app);
  stopAnims(icon);

  clearHomeFx();

  if (grid) grid.style.transition = 'none';
  if (dock) dock.style.transition = 'none';

  phone.classList.remove('app-open');

  void phone.offsetHeight;

  /* Ukur posisi icon sekarang */
  const r = getIconRect(icon);

  const W = appRect ? appRect.width  : window.innerWidth;
  const H = appRect ? appRect.height : window.innerHeight;

  const sx = Math.max(r.width  / Math.max(W, 1), .02);
  const sy = Math.max(r.height / Math.max(H, 1), .02);

  const iconRadius =
    parseFloat(getComputedStyle(icon).borderRadius) || 14;

  const endRadius = iconRadius / Math.min(sx, sy);

  /* Spring menutup — melanjutkan kecepatan swipe jari.
     opts.velocity = px/ms ke atas (positif). */
  const curMat = new DOMMatrixReadOnly(
    cs.transform && cs.transform !== 'none' ? cs.transform : 'none'
  );
  const curCy  = curMat.f + (H * curMat.d) / 2;
  const icoCy  = r.top + r.height / 2;
  const trvDy  = icoCy - curCy;
  const spCl   = opts.spring || M.spring({
    duration: .40, bounce: 0,
    velocity: M.velNorm(-(opts.velocity || 0), Math.abs(trvDy), Math.sign(trvDy) || 1)
  });

  const duration = spCl.duration;

  /* Blur hilang agak terlambat — nuansa OriginWEB */
  clearTimeout(blurTimer);
  blurTimer = setTimeout(() => {
    phone.classList.remove('blur');
  }, Math.round(duration * .30));

  /* CLOSE: posisi sekarang → ditarik ke icon (spring).
     Opacity terpisah: tetap penuh, baru memudar di akhir
     saat jendela sudah hampir sebesar icon. */
  const shrink = app.animate(
    [
      { transform: fromT, borderRadius: fromR },
      {
        transform: `translate3d(${r.left}px,${r.top}px,0) scale(${sx},${sy})`,
        borderRadius: `${endRadius}px`
      }
    ],
    spOpts(spCl, { fill: 'forwards', composite: 'replace' })
  );

  app.animate(
    [
      { opacity: fromO },
      { opacity: fromO, offset: .55 },
      { opacity: 0 }
    ],
    { duration, easing: 'linear', fill: 'forwards' }
  );

  onSettled(shrink, () => {
    if (seq !== appSeq) return;
    forceCloseCleanup();
  });

  /* Icon sumber muncul kembali perlahan */
  const back = icon.animate(
    [
      { opacity: 0, transform: 'scale(.86)' },
      { opacity: 0, transform: 'scale(.86)', offset: .35 },
      { opacity: 1, transform: 'scale(1)' }
    ],
    spOpts(SP.pop, { fill: 'forwards' })
  );
  regHomeFx(back);

  /* Home kembali terlihat secara bertahap */
  if (grid) {
    const ga = grid.animate(
      [{ opacity: g0 }, { opacity: 1 }],
      { duration: Math.min(duration, 420), easing: EASE.easeOut, fill: 'forwards' }
    );
    regHomeFx(ga, () => { grid.style.transition = ''; });
  }

  if (dock) {
    const da = dock.animate(
      [
        { opacity: d0, transform: 'translateX(-50%)' },
        { opacity: 1,  transform: 'translateX(-50%)' }
      ],
      { duration: Math.min(duration, 420), easing: EASE.easeOut, fill: 'forwards' }
    );
    regHomeFx(da, () => { dock.style.transition = ''; });
  }
}

/* =========================================================
   NAVBAR APP GESTURE
   ========================================================= */

let navG = null;

const navIs3 = () => document.documentElement.classList.contains('nav-3');

navbar.addEventListener('touchstart', e => {

  /* Mode 3 tombol: pill & gestur dimatikan */
  if (navIs3()) return;

  navG = {
    y0: e.touches[0].clientY,
    lastY: e.touches[0].clientY,
    lastT: nowT(),
    vel: 0,
    moved: false,
    baked: false
  };

  navPill.classList.add('active');

  if (appIsOpen() && appEl) {

    /* Klaim kepemilikan visual app:
       bekukan kondisi sekarang (termasuk animasi open yang
       masih berjalan), lalu hentikan animasinya. Cleanup
       animasi lama otomatis di-skip karena seq baru. */
    ++appSeq;

    bakeVisual(appEl);
    stopAnims(appEl);

    navG.baked = true;

    if (appPhase === 'opening') appPhase = 'open';
  }
}, { passive: true });

navbar.addEventListener('touchmove', e => {

  if (!navG || navIs3()) return;

  const y  = e.touches[0].clientY;
  const ts = nowT();

  navG.vel = (navG.lastY - y) / Math.max(ts - navG.lastT, 1);
  navG.lastY = y;
  navG.lastT = ts;

  const d = navG.y0 - y;

  /* Di home / di Recents: hanya lacak (untuk gestur "tahan") */
  if (!appIsOpen() || !appEl) {
    if (d > 4) navG.moved = true;
    return;
  }

  if (d <= 0) return;

  if (e.cancelable) e.preventDefault();

  if (!navG.moved && d > 4) navG.moved = true;

  const p  = Math.min(d / 300, 1);
  const ez = 1 - Math.pow(1 - p, 2);
  const s  = 1 - .22 * ez;

  /* Koreksi pusat visual (transform-origin 0 0) */
  const W = window.innerWidth;
  const H = window.innerHeight;

  const tx = (W / 2) * (1 - s);
  const ty = (H / 2) * (1 - s) - 64 * ez;

  appEl.style.transform    = `translate3d(${tx}px,${ty}px,0) scale(${s})`;
  appEl.style.borderRadius = `${40 * ez}px`;
  appEl.style.opacity      = String(1 - .10 * ez);

}, { passive: false });

function springBackApp() {

  if (!appEl || !appIsOpen()) return;

  const app = appEl;
  const seq = ++appSeq;

  const cs = getComputedStyle(app);

  const fromT = cs.transform && cs.transform !== 'none'
    ? cs.transform
    : 'translate3d(0,0,0) scale(1)';
  const fromR = cs.borderRadius || '0px';
  const fromO = cs.opacity || '1';

  const a = app.animate(
    [
      { transform: fromT, borderRadius: fromR, opacity: fromO },
      { transform: 'translate3d(0,0,0) scale(1)', borderRadius: '0px', opacity: 1 }
    ],
    spOpts(SP.back, { fill: 'forwards', composite: 'replace' })
  );

  onSettled(a, () => {
    if (seq !== appSeq) return;
    try { a.cancel(); } catch (_) {}
    app.style.transform    = '';
    app.style.borderRadius = '';
    app.style.opacity      = '';
    app.style.transition   = '';
  });
}

navbar.addEventListener('touchend', e => {

  navPill.classList.remove('active');

  if (!navG) return;

  const g = navG;
  navG = null;

  const d =
    g.y0 - e.changedTouches[0].clientY;

  const vel = freshVel(g);

  /* "Tahan" = geser naik lalu diam sebentar → Recents */
  const held = g.moved && d > 90 && Math.abs(vel) < .2 &&
               (nowT() - g.lastT) > 110;

  /* Dari Recents: geser naik = pulang ke home */
  if (window.RioNav && RioNav.isRecentsOpen()) {
    if (g.moved && d > 40) RioNav.closeRecents();
    return;
  }

  /* Dari home */
  if (!appIsOpen() || !appEl) {
    if (held && window.RioNav && phoneShown) RioNav.openRecents();
    return;
  }

  if (held && window.RioNav) {
    RioNav.openRecentsFromApp();
    return;
  }

  /* CLOSE */
  if (g.moved && (d > 55 || vel > .5)) {
    closeApp({ velocity: vel });
    return;
  }

  /* Spring balik ke posisi normal.
     (baked = true berarti kita pegang visualnya,
     termasuk kasus animasi open yang dihentikan) */
  if (g.baked) springBackApp();
});

navbar.addEventListener('touchcancel', () => {

  navPill.classList.remove('active');
  if (navIs3()) { navG = null; return; }

  if (navG && navG.baked && appIsOpen() && appEl) {
    springBackApp();
  }

  navG = null;
});

/* =========================================================
   KEYBOARD (desktop testing)
   ========================================================= */

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && appIsOpen() && appEl &&
      !(window.RioNav && RioNav.isRecentsOpen())) {
    closeApp();
  }
});

/* =========================================================
   INITIAL STATE
   ========================================================= */

if (navbar)     navbar.style.display = 'none';
if (phone)      phone.style.display  = 'none';
if (lockscreen) lockscreen.style.pointerEvents = '';