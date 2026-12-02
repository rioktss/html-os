'use strict';

/* =========================================================
   DOCK LIQUID GLASS — preset "Regular Glass"
   Library: https://github.com/ybouane/liquidglass (MIT)

   Cara kerja:
   - #dock-glass-root berisi (1) canvas salinan wallpaper dan
     (2) elemen kaca #dock-glass. Library hanya "melihat"
     anak-anak root, jadi wallpaper harus ada di dalam root.
   - Dock asli (.dock) tetap di atas dan memegang ikon.
   - Tampil/hilangnya kaca mengikuti #mainPhone (display &
     class app-open) lewat MutationObserver, jadi script.js
     tidak perlu diubah.
   - Kalau WebGL / canvas gagal, kaca dimatikan dan dock
     kembali ke gaya CSS lama (backdrop-filter).
   ========================================================= */

(() => {

  /* Urutan: file lokal dulu, CDN sebagai cadangan.
     Taruh hasil `npm install @ybouane/liquidglass` (folder dist)
     di lib/liquidglass/ — lihat lib/liquidglass/README.txt */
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

  /* "Regular Glass" = nilai default library
     (refraction .69, fresnel 1, chromAberration .05,
      edgeHighlight .05, zRadius 40, blur 0).
     Hanya cornerRadius yang disesuaikan jadi pil 80px. */
  const GLASS_CONFIG = { cornerRadius: 40 };

  const root  = document.getElementById('dock-glass-root');
  const glass = document.getElementById('dock-glass');
  const bg    = root && root.querySelector('.dg-bg');
  const phone = document.getElementById('mainPhone');

  if (!root || !glass || !bg || !phone) return;

  let instance = null;
  let ready    = false;
  let wallImg  = null;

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

  /* Meniru background-size: cover; background-position: center */
  function paintBg() {
    if (!wallImg) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;

    bg.width  = Math.round(W * dpr);
    bg.height = Math.round(H * dpr);

    const ctx = bg.getContext('2d');
    const s  = Math.max(W / wallImg.naturalWidth, H / wallImg.naturalHeight);
    const dw = wallImg.naturalWidth  * s * dpr;
    const dh = wallImg.naturalHeight * s * dpr;

    ctx.drawImage(
      wallImg,
      (bg.width  - dw) / 2,
      (bg.height - dh) / 2,
      dw, dh
    );
  }

  /* ---------- tampil / sembunyi ---------- */

  function sync() {
    const shown   = phone.style.display === 'flex';
    const appOpen = phone.classList.contains('app-open');
    root.classList.toggle('on', ready && shown && !appOpen);
  }

  new MutationObserver(sync).observe(phone, {
    attributes: true,
    attributeFilter: ['style', 'class']
  });

  /* ---------- resize ---------- */

  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      paintBg();
      if (instance) instance.markChanged();
    }, 150);
  });

  /* ---------- fallback ---------- */

  function fallback(err) {
    console.warn('[RioOS] Liquid Glass dimatikan, memakai dock CSS biasa.', err);
    ready = false;
    document.documentElement.classList.remove('lg-on');
    document.documentElement.classList.add('lg-off');
    try { if (instance) instance.destroy(); } catch (_) {}
    root.remove();
  }

  /* ---------- init ---------- */

  async function init() {
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;

      wallImg = await loadImg(wallpaperUrl());
      paintBg();

      /* Canvas "tainted" (mis. dibuka lewat file://) akan
         membuat WebGL gagal — deteksi dari awal. */
      bg.getContext('2d').getImageData(0, 0, 1, 1);

      glass.dataset.config = JSON.stringify(GLASS_CONFIG);

      const LiquidGlass = await loadLib();

      instance = await LiquidGlass.init({
        root,
        glassElements: [glass]
      });

      /* Library menyisipkan <canvas> ke elemen kaca bila sukses */
      if (!glass.querySelector('canvas')) {
        throw new Error('Canvas kaca tidak terbentuk');
      }

      ready = true;
      document.documentElement.classList.add('lg-on');
      sync();

    } catch (err) {
      fallback(err);
    }
  }

  /* API kecil untuk Setelan (ganti wallpaper nanti) */
  window.RioDockGlass = {
    async setWallpaper(url) {
      if (!ready) return;
      wallImg = await loadImg(url);
      paintBg();
      instance.markChanged();
    },
    get instance() { return instance; }
  };

  init();

})();
