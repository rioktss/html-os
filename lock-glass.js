'use strict';

/* =========================================================
   LOCKSCREEN LIQUID GLASS — Flash & Kamera
   Library: https://github.com/ybouane/liquidglass (MIT)

   Cara kerja:
   - #lock-glass-root berisi (1) canvas salinan wallpaper dan
     (2) dua elemen kaca. Library hanya "melihat" anak-anak
     root, jadi wallpaper harus ada di dalam root.
   - Tombol asli (.flash / .camera) tetap di atas kaca dan
     memegang ikon + gesture. Background CSS-nya dilepas
     setelah kaca berhasil dirender (html.lg-lock-on).
   - Kalau WebGL / canvas gagal, kaca dimatikan dan tombol
     kembali ke gaya CSS lama (backdrop-filter).
   ========================================================= */

(() => {

  /* Urutan: file lokal dulu, CDN sebagai cadangan. */
  const LIB_URLS = [
    'lib/liquidglass/index.js',
    'https://cdn.jsdelivr.net/npm/@ybouane/liquidglass@1.0.3/dist/index.js'
  ];

  async function loadLib() {
    let lastErr;
    for (const u of LIB_URLS) {
      try {
        const mod = await import(new URL(u, document.baseURI).href);
        console.info('[RioOS] LiquidGlass lockscreen dimuat dari', u);
        return mod.LiquidGlass;
      } catch (e) {
        console.warn('[RioOS] Gagal memuat', u, e);
        lastErr = e;
      }
    }
    throw lastErr || new Error('Library LiquidGlass tidak bisa dimuat');
  }

  /* "Regular Glass" = nilai default library, sama seperti dock.
     cornerRadius 25 karena tombolnya lingkaran 50px. */
  const GLASS_CONFIG = { cornerRadius: 25 };

  const lockscreen   = document.getElementById('lockscreen');
  const root         = document.getElementById('lock-glass-root');
  const bg           = root && root.querySelector('.lg-bg');
  const flash        = document.getElementById('lock-glass-flash');
  const camera       = document.getElementById('lock-glass-camera');
  const lockWallpaper = document.querySelector('.lock-wallpaper');
  const flashBtn     = document.querySelector('.flash');
  const cameraBtn    = document.querySelector('.camera');

  if (!lockscreen || !root || !bg || !flash || !camera) return;

  let instance = null;
  let ready    = false;
  let wallImg  = null;

  /* ---------- wallpaper -> canvas ---------- */

  function wallpaperUrl() {
    const bi = lockWallpaper ? getComputedStyle(lockWallpaper).backgroundImage : '';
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

  /* Samakan dengan filter brightness(.6) di .lock-wallpaper */
  function wallpaperDim() {
    if (!lockWallpaper) return 1;
    const f = getComputedStyle(lockWallpaper).filter;
    const m = f && f.match(/brightness\(\s*([\d.]+)(%?)\s*\)/);
    if (!m) return 1;
    let v = parseFloat(m[1]);
    if (m[2]) v /= 100;
    return Math.min(Math.max(v, 0), 1);
  }

  /* Meniru background-size: cover; background-position: center */
  function paintBg() {
    if (!wallImg) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = lockscreen.getBoundingClientRect();
    const W = rect.width  || window.innerWidth  || 1;
    const H = rect.height || window.innerHeight || 1;

    bg.width  = Math.round(W * dpr);
    bg.height = Math.round(H * dpr);

    const ctx = bg.getContext('2d');
    const s  = Math.max(W / wallImg.naturalWidth, H / wallImg.naturalHeight);
    const dw = wallImg.naturalWidth  * s * dpr;
    const dh = wallImg.naturalHeight * s * dpr;

    ctx.clearRect(0, 0, bg.width, bg.height);
    ctx.drawImage(
      wallImg,
      (bg.width  - dw) / 2,
      (bg.height - dh) / 2,
      dw, dh
    );

    const dim = wallpaperDim();
    if (dim < 1) {
      ctx.fillStyle = `rgba(0,0,0,${1 - dim})`;
      ctx.fillRect(0, 0, bg.width, bg.height);
    }
  }

  /* ---------- parallax ---------- */

  function setParallax(transform) {
    if (bg) bg.style.transform = transform || '';
    if (ready && instance) instance.markChanged();
  }

  /* ---------- press sync ---------- */

  function bindPress(button, glassEl) {
    if (!button || !glassEl) return;

    const press   = () => glassEl.classList.add('pressed');
    const release = () => glassEl.classList.remove('pressed');

    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
  }

  bindPress(flashBtn, flash);
  bindPress(cameraBtn, camera);

  /* Jaga-jaga bila pointerup tidak sampai ke tombol (mis. lockscreen
     sedang mengunci balik) — jangan sampai kaca tertahan mengecil. */
  const releaseAll = () => {
    flash.classList.remove('pressed');
    camera.classList.remove('pressed');
  };
  window.addEventListener('pointerup', releaseAll);
  window.addEventListener('pointercancel', releaseAll);

  /* ---------- resize ---------- */

  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      paintBg();
      if (ready && instance) instance.markChanged();
    }, 150);
  });

  /* ---------- fallback ---------- */

  function fallback(err) {
    console.warn('[RioOS] Liquid Glass lockscreen dimatikan, memakai tombol CSS biasa.', err);
    ready = false;
    document.documentElement.classList.remove('lg-lock-on');
    document.documentElement.classList.add('lg-lock-off');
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

      flash.dataset.config  = JSON.stringify(GLASS_CONFIG);
      camera.dataset.config = JSON.stringify(GLASS_CONFIG);

      const LiquidGlass = await loadLib();

      instance = await LiquidGlass.init({
        root,
        glassElements: [flash, camera]
      });

      /* Library menyisipkan <canvas> ke elemen kaca bila sukses */
      if (!flash.querySelector('canvas') || !camera.querySelector('canvas')) {
        throw new Error('Canvas kaca tidak terbentuk');
      }

      ready = true;

      /* Tunggu frame pertama kaca benar-benar tergambar,
         baru lepas background CSS tombol asli. */
      await new Promise(res => {
        let done = false;
        const finish = () => { if (!done) { done = true; res(); } };
        requestAnimationFrame(() => requestAnimationFrame(finish));
        setTimeout(finish, 120);
      });

      document.documentElement.classList.add('lg-lock-on');
      root.classList.add('on');

    } catch (err) {
      fallback(err);
    }
  }

  /* API kecil untuk script.js (parallax) dan ganti wallpaper */
  window.RioLockGlass = {
    async setWallpaper(url) {
      if (!ready) return;
      wallImg = await loadImg(url);
      paintBg();
      instance.markChanged();
    },
    /* Panggil saat lockscreen ditampilkan lagi — jaga-jaga bila
       ukuran viewport berubah saat lockscreen sedang hidden. */
    refresh() {
      paintBg();
      if (ready && instance) instance.markChanged();
    },
    setParallax,
    get instance() { return instance; }
  };

  init();

})();
