'use strict';

/* =========================================================
   LIQUID GLASS — preset "Regular Glass"
   Library: https://github.com/ybouane/liquidglass (MIT)

   Dua "layer" kaca, masing-masing punya root + salinan wallpaper
   (canvas) sendiri, karena library hanya melihat anak-anak root:

     1. dock  → #dock-glass-root   (di bawah home, di atas .wallpaper)
     2. lock  → #lock-glass-root   (di dalam lockscreen: tombol senter & kamera)

   Elemen asli (ikon, gesture) tetap di atas kaca. Bila WebGL /
   library gagal, kaca dimatikan dan CSS lama dipakai kembali.
   ========================================================= */

(() => {

  const LIB_URLS = [
    'lib/liquidglass/index.js',
    'https://cdn.jsdelivr.net/npm/@ybouane/liquidglass@1.0.3/dist/index.js'
  ];

  async function loadLib() {
    let lastErr;
    for (const u of LIB_URLS) {
      try {
        const mod = await import(new URL(u, document.baseURI).href);
        console.info('[RioOS] LiquidGlass dimuat dari', u);
        return mod.LiquidGlass;
      } catch (e) {
        console.warn('[RioOS] Gagal memuat', u, e);
        lastErr = e;
      }
    }
    throw lastErr || new Error('Library LiquidGlass tidak bisa dimuat');
  }

  const html  = document.documentElement;
  const phone = document.getElementById('mainPhone');
  const lockscreen = document.getElementById('lockscreen');

  /* ---------- wallpaper -> canvas ---------- */

  function wallpaperUrl() {
    const wp = document.querySelector('.wallpaper');
    const bi = wp ? getComputedStyle(wp).backgroundImage : '';
    const m  = bi.match(/url\((['"]?)(.*?)\1\)/);
    return m ? m[2] : '1.jpg';
  }

  function loadImg(url) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload  = () => res(im);
      im.onerror = () => rej(new Error('Gagal memuat wallpaper: ' + url));
      im.src = url;
    });
  }

  let wallImg = null;

  /* Meniru background-size: cover; background-position: center.
     dim = 0..1 → meredupkan (setara filter: brightness(1 - dim)). */
  function paintBg(canvas, dim) {
    if (!wallImg) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;

    canvas.width  = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);

    const ctx = canvas.getContext('2d');
    const s  = Math.max(W / wallImg.naturalWidth, H / wallImg.naturalHeight);
    const dw = wallImg.naturalWidth  * s * dpr;
    const dh = wallImg.naturalHeight * s * dpr;

    ctx.drawImage(
      wallImg,
      (canvas.width  - dw) / 2,
      (canvas.height - dh) / 2,
      dw, dh
    );

    if (dim > 0) {
      ctx.fillStyle = `rgba(0,0,0,${dim})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  /* ---------- definisi layer ---------- */

  const LAYERS = [
    {
      name: 'dock',
      rootId: 'dock-glass-root',
      glass: { 'dock-glass': { cornerRadius: 40 } },
      dim: 0,
      onClass: 'lg-on',
      offClass: 'lg-off'
    },
    {
      name: 'lock',
      rootId: 'lock-glass-root',
      glass: {
        'lg-flash':  { cornerRadius: 25, zRadius: 25 },
        'lg-camera': { cornerRadius: 25, zRadius: 25 }
      },
      dim: 0.4,                       /* = brightness(.6) milik .lock-wallpaper */
      onClass: 'lg-lock-on',
      offClass: 'lg-lock-off'
    }
  ];

  const state = {};   /* name → { instance, ready, root, canvas, dim } */

  /* ---------- dock: tampil/sembunyi mengikuti home ---------- */

  function syncDock() {
    const st = state.dock;
    if (!st) return;
    const shown   = phone.style.display === 'flex';
    const appOpen = phone.classList.contains('app-open');
    st.root.classList.toggle('on', st.ready && shown && !appOpen);
  }

  new MutationObserver(syncDock).observe(phone, {
    attributes: true,
    attributeFilter: ['style', 'class']
  });

  /* ---------- lock: render ulang saat lockscreen muncul lagi ---------- */

  if (lockscreen) {
    new MutationObserver(() => {
      const st = state.lock;
      if (st && st.ready && lockscreen.style.display !== 'none') {
        st.instance.markChanged();
      }
    }).observe(lockscreen, { attributes: true, attributeFilter: ['style'] });
  }

  /* ---------- resize ---------- */

  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      Object.values(state).forEach(st => {
        paintBg(st.canvas, st.dim);
        if (st.instance) st.instance.markChanged();
      });
    }, 150);
  });

  /* ---------- init satu layer ---------- */

  async function initLayer(def, LiquidGlass) {

    const root   = document.getElementById(def.rootId);
    const canvas = root && root.querySelector('.dg-bg');
    if (!root || !canvas) throw new Error('Root kaca tidak ditemukan: ' + def.name);

    const st = state[def.name] = {
      root, canvas, dim: def.dim, instance: null, ready: false
    };

    paintBg(canvas, def.dim);

    /* Canvas "tainted" (mis. dibuka lewat file://) membuat WebGL
       gagal — deteksi dari awal. */
    canvas.getContext('2d').getImageData(0, 0, 1, 1);

    const els = [];
    for (const [id, cfg] of Object.entries(def.glass)) {
      const el = document.getElementById(id);
      if (!el) throw new Error('Elemen kaca tidak ada: ' + id);
      el.dataset.config = JSON.stringify(cfg);
      els.push(el);
    }

    st.instance = await LiquidGlass.init({ root, glassElements: els });

    if (!els.every(el => el.querySelector('canvas'))) {
      throw new Error('Canvas kaca tidak terbentuk: ' + def.name);
    }

    st.ready = true;
    html.classList.add(def.onClass);
    html.classList.remove(def.offClass);
  }

  function failLayer(def, err) {
    console.warn(`[RioOS] Liquid Glass "${def.name}" dimatikan, memakai CSS biasa.`, err);
    const st = state[def.name];
    if (st) {
      st.ready = false;
      try { if (st.instance) st.instance.destroy(); } catch (_) {}
    }
    html.classList.remove(def.onClass);
    html.classList.add(def.offClass);
    if (def.name === 'dock') {
      const r = document.getElementById(def.rootId);
      if (r) r.remove();
    }
  }

  async function init() {
    let LiquidGlass;
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      wallImg = await loadImg(wallpaperUrl());
      LiquidGlass = await loadLib();
    } catch (err) {
      LAYERS.forEach(def => failLayer(def, err));
      return;
    }

    /* Berurutan (bukan paralel) supaya render awal tidak berebut */
    for (const def of LAYERS) {
      try {
        await initLayer(def, LiquidGlass);
      } catch (err) {
        failLayer(def, err);
      }
    }
    syncDock();
  }

  /* API kecil untuk Setelan (ganti wallpaper nanti) */
  window.RioGlass = {
    state,
    async setWallpaper(url) {
      wallImg = await loadImg(url);
      Object.values(state).forEach(st => {
        if (!st.ready) return;
        paintBg(st.canvas, st.dim);
        st.instance.markChanged();
      });
    }
  };
  window.RioDockGlass = {
    setWallpaper: u => window.RioGlass.setWallpaper(u),
    get instance() { return state.dock && state.dock.instance; }
  };

  init();

})();
