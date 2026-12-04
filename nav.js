'use strict';

/* =========================================================
   NAV.JS — navigasi sistem RioOS
   ---------------------------------------------------------
   1. Back  : tiap app punya handler sendiri (sub-halaman,
              dialog, layar panggilan, dll.). Bila tidak ada
              yang bisa dikembalikan → app ditutup.
   2. Home  : tutup app / keluar dari Recents.
   3. Recents (aplikasi terbaru): jendela app ASLI dipakai
      sebagai kartu hidup, digerakkan dengan fisika spring.
        - geser kiri/kanan  = pindah kartu (momentum + snap)
        - geser kartu ke atas = tutup app
        - ketuk kartu = buka app (zoom dari kartu)
        - "Tutup semua"
   4. Dua mode: "3 tombol" (default) atau "Gestur"
      (pill, swipe-up-tahan = Recents, geser dari tepi = Back).
   5. Tombol senter & kamera di lockscreen.

   Memakai fungsi/variabel global script.js
   (openApp, closeApp, appIsOpen, ccOpen, settleCC, M, SP, ...).
   ========================================================= */

(() => {

  const html = document.documentElement;
  const $id  = id => document.getElementById(id);

  const recentsEl = $id('recents');
  const rcBg      = $id('rc-bg');
  const rcLabels  = $id('rc-labels');
  const rcEmpty   = $id('rc-empty');
  const rcClear   = $id('rc-clear');
  const btnBack   = $id('nav-back');
  const btnHome   = $id('nav-home');
  const btnRec    = $id('nav-recents');
  const hint      = $id('back-hint');

  const APP_NAMES = {
    app1: 'Kalkulator', app2: 'Musik', app3: 'Galeri', app4: 'Setelan',
    app5: 'Telepon',    app6: 'Pesan', app7: 'Jam',    app8: 'Setelan'
  };

  const isNav3 = () => html.classList.contains('nav-3');

  /* =======================================================
     MODE NAVIGASI
     ======================================================= */

  const MODE_KEY = 'rioos.nav';
  let mode = 'buttons';

  try {
    const v = localStorage.getItem(MODE_KEY);
    if (v === 'gesture' || v === 'buttons') mode = v;
  } catch (_) {}

  function paintModeUI() {
    const sub = $id('nav-sub');
    if (sub) sub.textContent = mode === 'buttons' ? '3 tombol' : 'Gestur';
    const a = $id('nav-sw-buttons');
    const b = $id('nav-sw-gesture');
    if (a) a.classList.toggle('on', mode === 'buttons');
    if (b) b.classList.toggle('on', mode === 'gesture');
  }

  function applyMode() {
    html.classList.toggle('nav-3', mode === 'buttons');
    paintModeUI();
    updateButtons();
  }

  function setMode(m) {
    if (m !== 'buttons' && m !== 'gesture') return;
    mode = m;
    try { localStorage.setItem(MODE_KEY, m); } catch (_) {}
    applyMode();
  }

  /* =======================================================
     RECENT LIST (urutan terbaru dulu)
     ======================================================= */

  const recent = [];

  function touch(id) {
    const i = recent.indexOf(id);
    if (i >= 0) recent.splice(i, 1);
    recent.unshift(id);
    if (recent.length > 8) recent.length = 8;
  }

  /* =======================================================
     BACK — handler tiap app. Return true bila ditangani.
     ======================================================= */

  const BACK = {
    app5() {                                   /* Telepon */
      const cs = $id('ph-call-screen');
      if (cs && cs.classList.contains('show')) { phEndCall(); return true; }
      const kp = $id('ph-p-keypad');
      if (kp && !kp.classList.contains('active')) {
        phGo('ph-p-keypad', document.querySelector('.ph-nav button'), 'Telepon');
        return true;
      }
      return false;
    },
    app6() {                                   /* Pesan */
      const ch = $id('msg-p-chat');
      if (ch && ch.classList.contains('active')) { backList(); return true; }
      return false;
    },
    app7() {                                   /* Jam */
      const d = $id('dlg');
      if (d && d.open) { d.close(); return true; }
      if (typeof cur !== 'undefined' && cur !== 'p-clock') {
        navTo('p-clock', 'Jam', document.querySelector('.clk-nav button'));
        return true;
      }
      return false;
    },
    app8() {                                   /* Setelan */
      const pg = document.querySelector('.set-page.active');
      if (pg) { closePage(pg.id); return true; }
      return false;
    }
  };

  /* Setel ulang app saat ditutup dari Recents (seperti "force close") */
  function resetApp(id) {
    try {
      if (id === 'app5') {
        phEndCall(); phClearAll();
        phGo('ph-p-keypad', document.querySelector('.ph-nav button'), 'Telepon');
      } else if (id === 'app6') {
        backList();
        const q = $id('msg-q'); if (q) { q.value = ''; renderList(''); }
      } else if (id === 'app7') {
        const d = $id('dlg'); if (d && d.open) d.close();
        if (cur !== 'p-clock') navTo('p-clock', 'Jam', document.querySelector('.clk-nav button'));
      } else if (id === 'app8') {
        document.querySelectorAll('.set-page.active').forEach(el => closePage(el.id));
      }
    } catch (_) {}
  }

  function goBack() {
    if (typeof ccOpen !== 'undefined' && ccOpen) { settleCC(false); return; }

    if (rc.open) {
      if (rc.closing) return;
      if (rc.fromId && $id(rc.fromId)) {
        const c = rc.cards.find(k => k.id === rc.fromId);
        if (c) { openFromCard(c); return; }
      }
      closeRecents();
      return;
    }

    if (appIsOpen() && appId) {
      const h = BACK[appId];
      if (!(h && h())) closeApp();
    }
  }

  function goHome() {
    if (typeof ccOpen !== 'undefined' && ccOpen) settleCC(false);
    if (rc.open) { if (!rc.closing) closeRecents(); return; }
    if (appIsOpen()) closeApp();
  }

  function toggleRecents() {
    if (rc.open) {
      if (rc.closing) return;
      const c = rc.cards[0];
      if (c) openFromCard(c); else closeRecents();
      return;
    }
    if (typeof ccOpen !== 'undefined' && ccOpen) settleCC(false);
    if (!phoneShown) return;
    if (appIsOpen()) openRecentsFromApp(); else openRecents();
  }

  function updateButtons() {
    if (!btnBack) return;
    const canBack =
      (typeof ccOpen !== 'undefined' && ccOpen) || rc.open || appIsOpen();
    btnBack.classList.toggle('dim', !canBack);
  }
  setInterval(updateButtons, 250);

  btnBack.addEventListener('click', goBack);
  btnHome.addEventListener('click', goHome);
  btnRec.addEventListener('click',  toggleRecents);

  /* =======================================================
     RECENTS — fisika & tata letak
     ======================================================= */

  const rc = {
    open: false, closing: false,
    cards: [], fromId: null,
    x: 0, xv: 0, xt: 0,
    bgA: 0, bgAv: 0, bgT: 0,
    drag: null, raf: 0, last: 0
  };

  const lerp = (a, b, t) => a + (b - a) * t;

  /* Pegas semi-implisit; return true bila masih bergerak */
  function step(o, key, target, k, c, dt) {
    const vk = key + 'v';
    let x = o[key], v = o[vk] || 0;
    const sub = 2, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      v += (-k * (x - target) - c * v) * h;
      x += v * h;
    }
    o[key] = x; o[vk] = v;
    return Math.abs(v) > 0.002 || Math.abs(x - target) > 0.0004;
  }

  function geom() {
    const w = window.innerWidth, h = window.innerHeight;
    const s  = 0.6;
    const cw = w * s, ch = h * s;
    const navH = parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 0;
    const top = Math.max(96, (h - navH - ch) / 2 - 18);
    return { w, h, s, cw, ch, top, pitch: cw + 18, cx: (w - cw) / 2 };
  }

  /* Pose kartu pada saat ini */
  function cardPose(c, g) {
    const slotL = g.cx + (c.i - rc.x + c.ox) * g.pitch;
    const slotT = g.top + c.dy;
    const a = c.ap, e = c.entry;
    const l  = e.l == null ? slotL : lerp(e.l, slotL, a);
    const t  = e.t == null ? slotT + (1 - a) * 36 : lerp(e.t, slotT, a);
    const s  = lerp(e.s == null ? g.s * .9 : e.s, g.s, a);
    const r  = lerp(e.r || 0, 26, a);
    const o  = lerp(e.o == null ? 0 : e.o, 1, Math.max(0, Math.min(1, a * 1.4)));
    return { l, t, s, r, o, slotL, slotT };
  }

  function applyCards() {
    const g = geom();

    rcBg.style.opacity = String(Math.max(0, Math.min(1, rc.bgA)));

    const hasCards = rc.cards.length > 0;
    const clearA = rc.closing ? 0 : Math.max(0, Math.min(1, rc.bgA));
    rcClear.style.opacity = String(hasCards ? clearA : 0);
    rcClear.classList.toggle('on', hasCards && !rc.closing && rc.bgA > .6);
    rcEmpty.style.opacity = String(!hasCards && !rc.closing ? Math.max(0, Math.min(1, rc.bgA)) : 0);

    for (const c of rc.cards) {
      const p = cardPose(c, g);
      const win = c.win;
      win.style.transform =
        `translate3d(${p.l}px,${p.t}px,0) scale(${p.s})`;
      win.style.borderRadius = `${p.r / p.s}px`;
      win.style.opacity = String(p.o);

      const fade = Math.max(0, Math.min(1, 1 + c.dy / 220));
      c.label.style.transform =
        `translate3d(${p.slotL}px,${p.slotT - 34}px,0)`;
      c.label.style.opacity =
        String(Math.max(0, Math.min(1, (c.ap * 1.3 - .3))) * fade);
    }
  }

  function frame(ts) {
    rc.raf = 0;
    const dt = Math.min(((ts - rc.last) / 1000) || 1 / 60, 1 / 30);
    rc.last = ts;

    let busy = false;
    busy = step(rc, 'bgA', rc.bgT, 170, 24, dt) || busy;

    if (!rc.drag || rc.drag.mode !== 'scroll') {
      busy = step(rc, 'x', rc.xt, 240, 29, dt) || busy;
    }

    for (const c of rc.cards) {
      busy = step(c, 'ap', c.apT, 190, 24, dt) || busy;
      busy = step(c, 'ox', 0, 220, 27, dt) || busy;
      if (!c.hold) busy = step(c, 'dy', c.dyT, 200, 25, dt) || busy;
    }

    /* Kartu yang sudah terlempar ke atas → buang */
    for (const c of rc.cards.slice()) {
      if (c.dismissing && c.dy < -(geom().top + geom().ch + 30)) removeCard(c);
    }

    applyCards();

    if (rc.closing && rc.bgA < .02 &&
        rc.cards.every(c => c.ap < .03)) {
      finishClose();
      return;
    }

    if (busy || rc.drag || rc.cards.some(c => c.dismissing)) {
      rc.raf = requestAnimationFrame(frame);
    }
  }

  function kick() {
    if (!rc.raf) {
      rc.last = performance.now();
      rc.raf = requestAnimationFrame(frame);
    }
  }

  /* ---------- membuat kartu ---------- */

  function setupWin(win) {
    win.style.display         = 'flex';
    win.style.visibility      = 'visible';
    win.style.pointerEvents   = 'none';
    win.style.transformOrigin = '0 0';
    win.style.transition      = 'none';
    win.style.willChange      = 'transform, opacity';
    win.style.boxShadow       = '0 14px 44px rgba(0,0,0,.5)';
  }

  function resetWinStyles(win) {
    ['display', 'visibility', 'pointerEvents', 'transformOrigin', 'transition',
     'willChange', 'boxShadow', 'transform', 'borderRadius', 'opacity']
      .forEach(k => { win.style[k] = ''; });
    win.classList.remove('open');
  }

  function makeLabel(id) {
    const el = document.createElement('div');
    el.className = 'rc-label';
    const icon = $id('icon-' + id);
    const img  = icon && icon.querySelector('img');
    if (img) {
      const im = document.createElement('img');
      im.src = img.getAttribute('src');
      im.alt = '';
      el.appendChild(im);
    }
    const sp = document.createElement('span');
    sp.textContent = APP_NAMES[id] || id;
    el.appendChild(sp);
    rcLabels.appendChild(el);
    return el;
  }

  function makeCard(id, i, entry) {
    const win = $id(id);
    setupWin(win);
    return {
      id, i, win,
      label: makeLabel(id),
      ap: 0, apv: 0, apT: 1,
      ox: 0, oxv: 0,
      dy: 0, dyv: 0, dyT: 0,
      hold: false, dismissing: false,
      entry: entry || {}
    };
  }

  function show() {
    rc.open = true;
    rc.closing = false;
    rc.x = 0; rc.xv = 0; rc.xt = 0;
    rc.bgA = 0; rc.bgAv = 0; rc.bgT = 1;
    rc.drag = null;
    recentsEl.classList.add('show');
    html.classList.add('rc-on');
  }

  /* Dari home */
  function openRecents() {
    if (rc.open || !phoneShown) return;
    rc.fromId = null;
    const ids = recent.filter(id => $id(id));
    rc.cards = ids.map((id, i) => makeCard(id, i, null));
    show();
    applyCards();
    kick();
  }

  /* Dari app yang sedang terbuka: jendela app mengecil jadi kartu */
  function openRecentsFromApp() {
    if (rc.open || !appIsOpen() || !appEl) return;

    const win = appEl;
    const id  = appId;
    const cs  = getComputedStyle(win);
    const m   = new DOMMatrixReadOnly(
      cs.transform && cs.transform !== 'none' ? cs.transform : 'none');

    const entry = {
      l: m.e, t: m.f, s: m.a,
      r: (parseFloat(cs.borderRadius) || 0) * m.a,
      o: parseFloat(cs.opacity)
    };

    /* serahkan jendela dari sistem app ke Recents */
    ++appSeq;
    stopAnims(win);
    win.classList.remove('open');
    appEl = null; appIconEl = null; appId = null; appPhase = 'closed';

    revealHome();

    touch(id);
    rc.fromId = id;
    const ids = recent.filter(k => $id(k));
    rc.cards = ids.map((k, i) =>
      makeCard(k, i, k === id ? entry : null));

    show();
    applyCards();
    kick();
  }

  /* Home muncul kembali di belakang Recents */
  function revealHome() {
    clearHomeFx();
    phone.classList.remove('app-open');
    phone.classList.remove('blur');
    if (grid) {
      const ga = grid.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 380, easing: 'ease-out', fill: 'forwards' });
      regHomeFx(ga, () => { grid.style.transition = ''; });
    }
    if (dock) {
      const da = dock.animate(
        [{ opacity: 0, transform: 'translateX(-50%)' },
         { opacity: 1, transform: 'translateX(-50%)' }],
        { duration: 380, easing: 'ease-out', fill: 'forwards' });
      regHomeFx(da, () => { dock.style.transition = ''; });
    }
  }

  /* ---------- menutup recents ---------- */

  function beginClose() {
    rc.closing = true;
    rc.bgT = 0;
    rc.drag = null;
    rc.cards.forEach(c => {
      c.apT = 0;
      c.entry = {};
      c.dismissing = false;
      c.hold = false;
      c.dyT = 0;
    });
    kick();
  }

  function finishClose() {
    rc.cards.forEach(c => {
      resetWinStyles(c.win);
      c.label.remove();
    });
    rc.cards = [];
    rcBg.style.opacity = '0';
    rcClear.style.opacity = '0';
    rcClear.classList.remove('on');
    rcEmpty.style.opacity = '0';
    recentsEl.classList.remove('show');
    html.classList.remove('rc-on');
    rc.open = false;
    rc.closing = false;
    rc.fromId = null;
    rc.raf = 0;
  }

  function closeRecents() {
    if (!rc.open || rc.closing) return;
    beginClose();
  }

  /* Langsung (tanpa animasi): dipakai saat layar dikunci */
  function cancelRecents() {
    if (!rc.open) return;
    if (rc.raf) { cancelAnimationFrame(rc.raf); rc.raf = 0; }
    finishClose();
  }

  /* ---------- buka app dari kartu ---------- */

  function openFromCard(card) {
    if (!rc.open || rc.closing) return;

    const g = geom();
    const p = cardPose(card, g);
    const icon = $id('icon-' + card.id);

    if (!icon) { closeRecents(); return; }

    /* lepas kartu ini dari Recents; sisanya memudar */
    rc.cards = rc.cards.filter(c => c !== card);
    card.label.remove();
    const win = card.win;
    ['visibility', 'boxShadow', 'willChange', 'pointerEvents']
      .forEach(k => { win.style[k] = ''; });

    beginClose();

    /* app yang dibuka harus langsung bisa disentuh */
    html.classList.remove('rc-on');

    touch(card.id);

    openApp(card.id, icon, {
      left: p.l, top: p.t,
      width: g.w * p.s, height: g.h * p.s,
      radius: p.r
    });
  }

  /* ---------- tutup kartu ---------- */

  function dismissCard(c, vel) {
    if (c.dismissing) return;
    c.dismissing = true;
    c.hold = false;
    c.dyT = -(geom().top + geom().ch + 80);
    c.dyv = Math.min(vel || 0, -900);
    kick();
  }

  function removeCard(c) {
    const k = rc.cards.indexOf(c);
    if (k < 0) return;

    rc.cards.splice(k, 1);
    resetWinStyles(c.win);
    c.label.remove();

    const idx = recent.indexOf(c.id);
    if (idx >= 0) recent.splice(idx, 1);
    resetApp(c.id);

    /* kartu di kanan bergeser mengisi celah dengan halus */
    rc.cards.forEach((o, n) => {
      if (n >= k) o.ox += 1;
      o.i = n;
    });
    rc.x  = Math.min(rc.x,  Math.max(0, rc.cards.length - 1));
    rc.xt = Math.min(rc.xt, Math.max(0, rc.cards.length - 1));

    if (!rc.cards.length && !rc.closing) {
      /* semua tertutup → kembali ke home */
      setTimeout(() => { if (rc.open && !rc.cards.length) closeRecents(); }, 260);
    }
    kick();
  }

  rcClear.addEventListener('click', () => {
    if (!rc.open || rc.closing) return;
    rc.cards.forEach((c, n) => {
      setTimeout(() => { if (rc.cards.includes(c)) dismissCard(c, -1400); }, n * 55);
    });
  });

  /* ---------- gesture di dalam recents ---------- */

  function hitCard(x, y) {
    const g = geom();
    for (const c of rc.cards) {
      const p = cardPose(c, g);
      if (x >= p.slotL && x <= p.slotL + g.cw &&
          y >= p.slotT && y <= p.slotT + g.ch) return c;
    }
    return null;
  }

  recentsEl.addEventListener('touchstart', e => {
    if (rc.closing) return;
    if (e.target.closest && e.target.closest('.rc-clear')) return;
    const t = e.touches[0];
    rc.drag = {
      x0: t.clientX, y0: t.clientY, t0: performance.now(),
      lx: t.clientX, ly: t.clientY, lt: performance.now(),
      vx: 0, vy: 0, mode: null,
      card: hitCard(t.clientX, t.clientY),
      xStart: rc.x
    };
    rc.xv = 0;
    rc.xt = rc.x;
    kick();
  }, { passive: true });

  recentsEl.addEventListener('touchmove', e => {
    const d = rc.drag;
    if (!d || rc.closing) return;
    if (e.cancelable) e.preventDefault();

    const t = e.touches[0];
    const now = performance.now();
    const dt  = Math.max(now - d.lt, 1);
    d.vx = (t.clientX - d.lx) / dt * 1000;
    d.vy = (t.clientY - d.ly) / dt * 1000;
    d.lx = t.clientX; d.ly = t.clientY; d.lt = now;

    const dx = t.clientX - d.x0, dy = t.clientY - d.y0;

    if (!d.mode && Math.hypot(dx, dy) > 8) {
      if (d.card && dy < 0 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        d.mode = 'dismiss'; d.card.hold = true;
      } else {
        d.mode = 'scroll';
      }
    }

    const g = geom();

    if (d.mode === 'dismiss') {
      d.card.dy = dy < 0 ? dy : dy * .22;
      d.card.dyv = 0;
    } else if (d.mode === 'scroll') {
      let x = d.xStart - dx / g.pitch;
      const max = Math.max(0, rc.cards.length - 1);
      if (x < 0)   x = x * .35;
      if (x > max) x = max + (x - max) * .35;
      rc.x = x;
    }
    kick();
  }, { passive: false });

  function endDrag(cancel) {
    const d = rc.drag;
    rc.drag = null;
    if (!d || rc.closing) return;

    const g = geom();
    const dt = performance.now() - d.t0;
    const idle = performance.now() - d.lt > 120;
    const vx = idle ? 0 : d.vx, vy = idle ? 0 : d.vy;

    if (d.mode === 'dismiss' && !cancel) {
      const c = d.card;
      if (c.dy < -90 || vy < -650) dismissCard(c, vy);
      else { c.hold = false; c.dyT = 0; c.dyv = vy; }
    } else if (d.mode === 'dismiss') {
      d.card.hold = false; d.card.dyT = 0;
    } else if (d.mode === 'scroll') {
      const max = Math.max(0, rc.cards.length - 1);
      const vIdx = -vx / g.pitch;              /* indeks / detik */
      rc.xv = vIdx;
      const proj = rc.x + vIdx * .18;
      rc.xt = Math.max(0, Math.min(max, Math.round(proj)));
    } else if (!cancel && dt < 350) {
      /* ketukan */
      if (d.card) openFromCard(d.card);
      else closeRecents();
    }
    kick();
  }

  /* preventDefault di touchend mencegah "ghost click": klik sintetis
     browser yang kalau tidak, mendarat di app yang baru terbuka
     (mis. menekan tombol angka di bawah jari). Hanya bila sentuhan
     dimulai di overlay — bukan di tombol "Tutup semua". */
  recentsEl.addEventListener('touchend', e => {
    if (rc.drag && e.cancelable) e.preventDefault();
    endDrag(false);
  });
  recentsEl.addEventListener('touchcancel', () => endDrag(true));

  /* mouse (uji di desktop) */
  recentsEl.addEventListener('click', e => {
    if (e.detail === 0 || rc.closing) return;
    if (performance.now() - (rc._lastTouch || 0) < 500) return;
    const c = hitCard(e.clientX, e.clientY);
    if (c) openFromCard(c); else if (e.target === recentsEl || e.target === rcBg) closeRecents();
  });
  recentsEl.addEventListener('touchend', () => { rc._lastTouch = performance.now(); });

  window.addEventListener('resize', () => { if (rc.open) { applyCards(); kick(); } });

  /* =======================================================
     GESTUR BACK dari tepi layar (mode Gestur)
     ======================================================= */

  let eg = null;

  document.addEventListener('touchstart', e => {
    if (isNav3() || !phoneShown || (typeof ccOpen !== 'undefined' && ccOpen)) return;
    if (!(appIsOpen() || rc.open)) return;
    const t = e.touches[0];
    const w = window.innerWidth;
    let side = null;
    if (t.clientX <= 16) side = 'left';
    else if (t.clientX >= w - 16) side = 'right';
    if (!side || t.clientY > window.innerHeight - 70) return;
    eg = { x0: t.clientX, y0: t.clientY, side, dx: 0, active: false };
  }, { passive: true, capture: true });

  document.addEventListener('touchmove', e => {
    if (!eg) return;
    const t = e.touches[0];
    const dx = eg.side === 'left' ? t.clientX - eg.x0 : eg.x0 - t.clientX;
    const dy = Math.abs(t.clientY - eg.y0);
    eg.dx = dx;

    if (!eg.active && dx > 10 && dy < dx * .9) {
      eg.active = true;
      stopAnims(hint);
      hint.classList.toggle('right', eg.side === 'right');
      hint.style.left  = eg.side === 'left'  ? '0' : 'auto';
      hint.style.right = eg.side === 'right' ? '0' : 'auto';
      hint.style.display = 'flex';
    }
    if (eg.active) {
      if (e.cancelable) e.preventDefault();
      const p = Math.min(dx, 110);
      const off = -60 + p * .9;
      hint.style.transform =
        `translateX(${eg.side === 'left' ? off : -off}px) scale(${.8 + Math.min(p / 110, 1) * .25})`;
      hint.style.opacity = String(Math.min(p / 50, 1));
    }
  }, { passive: false, capture: true });

  function endEdge(cancel) {
    if (!eg) return;
    const g = eg; eg = null;
    if (!g.active) return;
    const fire = !cancel && g.dx > 70;
    const sgn  = g.side === 'left' ? 1 : -1;
    const cur  = getComputedStyle(hint);
    const a = hint.animate(
      [
        { transform: cur.transform, opacity: cur.opacity },
        { transform: `translateX(${sgn * (fire ? 40 : -60)}px) scale(${fire ? 1.15 : .8})`,
          opacity: fire ? 1 : 0, offset: fire ? .4 : 1 },
        { transform: `translateX(${sgn * -60}px) scale(.8)`, opacity: 0 }
      ],
      { duration: fire ? 380 : 260, easing: 'ease-out', fill: 'forwards' }
    );
    const done = () => { try { a.cancel(); } catch (_) {} hint.style.display = 'none'; };
    a.onfinish = done; a.oncancel = done;
    if (fire) goBack();
  }
  document.addEventListener('touchend',    () => endEdge(false), { capture: true });
  document.addEventListener('touchcancel', () => endEdge(true),  { capture: true });

  /* =======================================================
     KEYBOARD (uji di desktop)
     ======================================================= */

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && rc.open) closeRecents();
    if (e.key === 'Backspace' && (e.target === document.body)) goBack();
  });

  /* =======================================================
     LOCKSCREEN: senter & kamera
     ======================================================= */

  const btnFlash  = $id('btn-flash');
  const btnCamera = $id('btn-camera');
  let torchTrack = null;

  async function setTorch(on) {
    try {
      if (on) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' }
        });
        const track = stream.getVideoTracks()[0];
        const caps  = track.getCapabilities ? track.getCapabilities() : {};
        if (caps && caps.torch) {
          await track.applyConstraints({ advanced: [{ torch: true }] });
          torchTrack = track;
          return true;
        }
        track.stop();
        return false;
      }
      if (torchTrack) {
        try { await torchTrack.applyConstraints({ advanced: [{ torch: false }] }); } catch (_) {}
        torchTrack.stop();
        torchTrack = null;
      }
      return true;
    } catch (_) { return false; }
  }

  if (btnFlash) {
    btnFlash.addEventListener('click', () => {
      const on = !btnFlash.classList.contains('on');
      btnFlash.classList.toggle('on', on);
      try { navigator.vibrate && navigator.vibrate(10); } catch (_) {}
      /* senter sungguhan bila perangkat/izin mendukung */
      setTorch(on);
    });
  }
  if (btnCamera) {
    btnCamera.addEventListener('click', () => {
      try { navigator.vibrate && navigator.vibrate(10); } catch (_) {}
    });
  }

  /* =======================================================
     API
     ======================================================= */

  window.RioNav = {
    touch, goBack, goHome, toggleRecents,
    openRecents, openRecentsFromApp, closeRecents, cancelRecents,
    setMode, getMode: () => mode,
    isRecentsOpen: () => rc.open,
    debug: () => ({ x: rc.x, xt: rc.xt, xv: rc.xv, drag: rc.drag && rc.drag.mode, closing: rc.closing, raf: !!rc.raf, cards: rc.cards.map(c => c.id + ':' + c.i + ':' + c.ap.toFixed(2)) }),
    isNav3
  };

  applyMode();

})();
