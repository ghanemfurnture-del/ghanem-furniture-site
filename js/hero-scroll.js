/**
 * GHANEM FURNITURE
 * Cinema-Grade Scroll-Driven Hero Motion
 * 
 * Core Engineering:
 * 1. Manifest-Driven Config: Reads frame counts, paths, and dimensions from hero-frames.json
 * 2. Smooth Playhead Interpolation: targetFrame (from ScrollTrigger) -> exponential lerp (0.10) -> currentFrame
 *    with automatic rAF idle shutdown when settled (difference < 0.01)
 * 3. Frame Blending: Draws floor(currentFrame) + ceil(currentFrame) with globalAlpha = fractional part
 * 4. Off-Main-Thread Decoding: Uses fetch + createImageBitmap (zero main-thread jank), first 12 prioritized
 * 5. Zero Layout Thrashing: Caches canvas/container dimensions on init/width-resize/orientationchange only
 * 6. Lenis + GSAP ScrollTrigger sync (disabled on prefers-reduced-motion; syncTouch: false on mobile)
 * 7. Text Stages synced cleanly to currentFrame with cubic easing
 */

(function () {
  'use strict';

  const FALLBACK_MANIFEST = {
    desktop: {
      count: 94,
      path: 'images/hero-frames/desktop-vertical/frame-{index}.webp',
      width: 1080,
      height: 1920,
      pad: 3
    },
    mobile: {
      count: 94,
      path: 'images/hero-frames-mobile/frame-{index}.webp',
      width: 720,
      height: 1280,
      pad: 3
    }
  };

  function formatFrameUrl(profile, index) {
    const padLen = profile.pad || 3;
    const padded = String(index).padStart(padLen, '0');
    return String(profile.path).replace('{index}', padded);
  }

  function easeInCubic(t) {
    return t * t * t;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  async function loadFramesManifest() {
    try {
      const res = await fetch('hero-frames.json', { cache: 'no-cache' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.desktop && data.mobile) {
          return data;
        }
      }
    } catch (e) {
      console.info('[hero-scroll] Could not fetch hero-frames.json, using defaults.');
    }
    return FALLBACK_MANIFEST;
  }

  async function initHeroScroll() {
    const heroSection = document.getElementById('heroMotionSection');
    const heroStage = document.getElementById('heroStage');
    const portraitFrame = document.getElementById('heroPortraitFrame');
    const canvas = document.getElementById('heroCanvas');
    const blurCanvas = document.getElementById('heroBlurCanvas');
    const blurFallbackPic = document.getElementById('heroBlurFallback');
    const fallbackPic = document.getElementById('heroFallbackPicture');
    const fallbackImg = document.getElementById('heroFallbackImg');
    const preloader = document.getElementById('heroPreloader');
    const preloaderBar = document.getElementById('heroPreloaderBar');
    const scrollPrompt = document.getElementById('heroScrollPrompt');

    const stage1 = document.getElementById('heroStage1');
    const stage2 = document.getElementById('heroStage2');
    const stage3 = document.getElementById('heroStage3');

    if (!heroSection || !heroStage || !canvas) {
      return;
    }

    function updateHeaderDimensions() {
      const headerWrap = document.getElementById('siteHeaderWrap');
      const topBar = document.querySelector('.top-bar');
      const siteHeader = document.querySelector('.site-header');
      let total = 0;

      if (headerWrap) {
        total = headerWrap.offsetHeight;
      } else {
        if (topBar && window.getComputedStyle(topBar).display !== 'none') {
          total += topBar.offsetHeight;
        }
        if (siteHeader && window.getComputedStyle(siteHeader).display !== 'none') {
          total += siteHeader.offsetHeight;
        }
      }

      if (total > 0) {
        document.documentElement.style.setProperty('--header-total-height', total + 'px');
      }
    }

    updateHeaderDimensions();

    function activateStaticFallback(reason) {
      if (reason) {
        console.info('[hero-scroll] Static fallback active:', reason);
      }
      if (preloader) preloader.classList.add('done');
      heroSection.classList.add('motion-fallback-active');
      if (fallbackPic) fallbackPic.classList.remove('hidden');

      if (typeof ScrollTrigger !== 'undefined') {
        ScrollTrigger.getAll().forEach(function (st) {
          if (st.vars && st.vars.trigger === heroSection) {
            st.kill();
          }
        });
      }
      [stage1, stage2, stage3].forEach(function (el) {
        if (el) el.removeAttribute('style');
      });
    }

    // Strict fallback conditions: prefers-reduced-motion, saveData, 2g/slow-2g
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const saveData = !!(conn && conn.saveData);
    const slowConnection = !!(conn && (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g'));

    if (prefersReducedMotion || saveData || slowConnection) {
      const reason = prefersReducedMotion ? 'prefers-reduced-motion' : (saveData ? 'saveData' : 'slow-2g/2g');
      activateStaticFallback(reason);
      window.addEventListener('orientationchange', updateHeaderDimensions, { passive: true });
      window.addEventListener('languageChanged', function () {
        requestAnimationFrame(updateHeaderDimensions);
      });
      return;
    }

    // Opaque canvas for faster compositing + high-quality smoothing
    const ctx = canvas.getContext('2d', { alpha: false });
    const blurCtx = blurCanvas ? blurCanvas.getContext('2d', { alpha: false }) : null;
    if (!ctx) {
      activateStaticFallback('no 2D canvas context');
      return;
    }

    const manifest = await loadFramesManifest();
    // <= 1024px uses 720x1280 vertical frames; >= 1025px desktop hybrid uses 1080x1920 vertical frames
    const mobileMQ = window.matchMedia('(max-width: 1024px)');
    let isMobileMode = mobileMQ.matches;
    let currentProfile = isMobileMode ? manifest.mobile : manifest.desktop;
    let totalFrames = currentProfile.count || 94;
    let bitmaps = new Array(totalFrames);
    let loadedCount = 0;

    // Cached canvas pixel dimensions (zero getBoundingClientRect calls inside rAF)
    let cachedCw = 0;
    let cachedCh = 0;
    let lastWidth = window.innerWidth;

    // Playhead state
    let targetFrame = 1;
    let currentFrame = 1;
    let lastDrawnFrame = -1;
    let rafId = null;
    let lastTickTime = 0;
    const LERP_FACTOR = isMobileMode ? 0.135 : 0.10; // Mobile: 0.12-0.15 responsive catchup; Desktop: 0.10 cinema smooth
    let stage2Triggered = false;

    // Stage cache to avoid redundant style writes
    const stageCache = {
      s1: { op: -1, y: -999 },
      s2: { op: -1, y: -999 },
      s3: { op: -1, y: -999 }
    };

    let lenisInstance = null;
    let scrollTriggerInstance = null;

    function resizeCanvas() {
      const targetContainer = (!isMobileMode && portraitFrame) ? portraitFrame : heroStage;
      const rect = targetContainer.getBoundingClientRect();
      const displayWidth = Math.max(1, Math.round(rect.width || window.innerWidth));
      const displayHeight = Math.max(1, Math.round(rect.height || window.innerHeight));

      // Never upscale frame pixels above 1.2x original dimensions (both desktop 1080x1920 & mobile 720x1280)
      const frameW = currentProfile.width || (isMobileMode ? 720 : 1080);
      const frameH = currentProfile.height || (isMobileMode ? 1280 : 1920);
      const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
      const maxScaleW = (frameW * 1.2) / displayWidth;
      const maxScaleH = (frameH * 1.2) / displayHeight;
      const effectiveDpr = Math.max(1, Math.min(rawDpr, maxScaleW, maxScaleH));

      const targetWidth = Math.round(displayWidth * effectiveDpr);
      const targetHeight = Math.round(displayHeight * effectiveDpr);

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      if (!isMobileMode && blurCanvas) {
        if (blurCanvas.width !== 24 || blurCanvas.height !== 42) {
          blurCanvas.width = 24;
          blurCanvas.height = 42;
        }
        if (blurCtx) {
          blurCtx.imageSmoothingEnabled = true;
          blurCtx.imageSmoothingQuality = 'low';
        }
      }

      cachedCw = canvas.width;
      cachedCh = canvas.height;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Force clean redraw at currentFrame after resize
      lastDrawnFrame = -1;
      renderAtFrame(currentFrame);
    }

    function getBitmapSize(bmp) {
      if (!bmp) return null;
      if (typeof ImageBitmap !== 'undefined' && bmp instanceof ImageBitmap) {
        return bmp.width > 0 ? { w: bmp.width, h: bmp.height } : null;
      }
      return bmp.complete && bmp.naturalWidth > 0 ? { w: bmp.naturalWidth, h: bmp.naturalHeight } : null;
    }

    function getNearestBitmap(targetIndex) {
      const idx = Math.max(1, Math.min(totalFrames, targetIndex));
      if (getBitmapSize(bitmaps[idx - 1])) {
        return bitmaps[idx - 1];
      }
      // Search outward for nearest already-decoded frame
      for (let offset = 1; offset < totalFrames; offset++) {
        if (idx - 1 - offset >= 0 && getBitmapSize(bitmaps[idx - 1 - offset])) {
          return bitmaps[idx - 1 - offset];
        }
        if (idx - 1 + offset < totalFrames && getBitmapSize(bitmaps[idx - 1 + offset])) {
          return bitmaps[idx - 1 + offset];
        }
      }
      if (getBitmapSize(fallbackImg)) {
        return fallbackImg;
      }
      return null;
    }

    // Pure geometry math using cachedCw / cachedCh — zero DOM reads
    function drawBitmapCover(bmp, alpha) {
      const dims = getBitmapSize(bmp);
      if (!dims || cachedCw === 0 || cachedCh === 0) return;

      const canvasRatio = cachedCw / cachedCh;
      const imageRatio = dims.w / dims.h;

      let drawWidth, drawHeight, offsetX, offsetY;
      if (canvasRatio > imageRatio) {
        drawWidth = cachedCw;
        drawHeight = cachedCw / imageRatio;
        offsetX = 0;
        offsetY = (cachedCh - drawHeight) / 2;
      } else {
        drawWidth = cachedCh * imageRatio;
        drawHeight = cachedCh;
        offsetX = (cachedCw - drawWidth) / 2;
        offsetY = 0;
      }

      const intW = Math.round(drawWidth);
      const intH = Math.round(drawHeight);
      const intX = Math.round(offsetX);
      const intY = Math.round(offsetY);

      ctx.globalAlpha = alpha;
      ctx.drawImage(bmp, intX, intY, intW, intH);
    }

    // Draw floor(frame) + ceil(frame) blended with globalAlpha = fraction
    function drawBlendedFrame(frameFloat) {
      const clamped = Math.max(1, Math.min(totalFrames, frameFloat));
      const floorIdx = Math.floor(clamped);
      const ceilIdx = Math.min(totalFrames, floorIdx + 1);
      const frac = clamped - floorIdx;

      const bmpA = getNearestBitmap(floorIdx);
      if (!bmpA) return false;

      drawBitmapCover(bmpA, 1);
      const hasBlend = ceilIdx !== floorIdx && frac > 0.015 && frac < 0.985;
      const bmpB = hasBlend ? getNearestBitmap(ceilIdx) : null;
      if (bmpB && bmpB !== bmpA) {
        drawBitmapCover(bmpB, frac);
      }
      ctx.globalAlpha = 1;

      // Mirror frame onto tiny 24x42 desktop ambient backdrop canvas (GPU bilinear upscale -> 60fps)
      if (!isMobileMode && blurCtx && blurCanvas) {
        blurCtx.globalAlpha = 1;
        blurCtx.drawImage(bmpA, 0, 0, blurCanvas.width, blurCanvas.height);
        if (bmpB && bmpB !== bmpA) {
          blurCtx.globalAlpha = frac;
          blurCtx.drawImage(bmpB, 0, 0, blurCanvas.width, blurCanvas.height);
        }
        blurCtx.globalAlpha = 1;
      }

      return true;
    }

    function applyStageVisual(el, cacheObj, opacityVal, yPx) {
      if (!el) return;
      const opRounded = Math.round(opacityVal * 1000) / 1000;
      const yRounded = Math.round(yPx * 10) / 10;

      if (cacheObj.op !== opRounded || cacheObj.y !== yRounded) {
        cacheObj.op = opRounded;
        cacheObj.y = yRounded;
        el.style.opacity = String(opRounded);
        el.style.transform = 'translate3d(0, ' + yRounded + 'px, 0)';
        el.style.visibility = opRounded > 0.005 ? 'visible' : 'hidden';
        el.style.pointerEvents = opRounded > 0.5 ? 'auto' : 'none';
      }
    }

    // Sync the 3 text stages directly to currentFrame (not raw scroll)
    function updateTextStages(frameVal) {
      const p = (frameVal - 1) / Math.max(1, totalFrames - 1);

      // Stage 1: 0.00..0.27 full -> fades out 0.27..0.34
      let op1 = 1;
      let y1 = 0;
      if (p > 0.27 && p < 0.34) {
        const t = easeInCubic(clamp01((p - 0.27) / 0.07));
        op1 = 1 - t;
        y1 = -22 * t;
      } else if (p >= 0.34) {
        op1 = 0;
        y1 = -22;
      }
      applyStageVisual(stage1, stageCache.s1, op1, y1);

      // Stage 2: fades in 0.36..0.43 -> full 0.43..0.62 -> fades out 0.62..0.68
      let op2 = 0;
      let y2 = 22;
      if (p > 0.36 && p < 0.43) {
        const t = easeOutCubic(clamp01((p - 0.36) / 0.07));
        op2 = t;
        y2 = 22 * (1 - t);
      } else if (p >= 0.43 && p <= 0.62) {
        op2 = 1;
        y2 = 0;
      } else if (p > 0.62 && p < 0.68) {
        const t = easeInCubic(clamp01((p - 0.62) / 0.06));
        op2 = 1 - t;
        y2 = -22 * t;
      } else if (p >= 0.68) {
        op2 = 0;
        y2 = -22;
      }
      applyStageVisual(stage2, stageCache.s2, op2, y2);
      if (!stage2Triggered && op2 > 0.45) {
        stage2Triggered = true;
        window.dispatchEvent(new CustomEvent('heroStage2Visible'));
      }

      // Stage 3: fades in 0.70..0.74 -> full 0.74..1.00
      let op3 = 0;
      let y3 = 22;
      if (p > 0.70 && p < 0.74) {
        const t = easeOutCubic(clamp01((p - 0.70) / 0.04));
        op3 = t;
        y3 = 22 * (1 - t);
      } else if (p >= 0.74) {
        op3 = 1;
        y3 = 0;
      }
      applyStageVisual(stage3, stageCache.s3, op3, y3);

      if (scrollPrompt) {
        if (p > 0.05) {
          scrollPrompt.classList.add('scrolled-away');
        } else {
          scrollPrompt.classList.remove('scrolled-away');
        }
      }
    }

    function renderAtFrame(frameVal) {
      if (drawBlendedFrame(frameVal)) {
        lastDrawnFrame = frameVal;
        if (!canvas.classList.contains('is-ready')) {
          canvas.classList.add('is-ready');
        }
        if (fallbackPic && !fallbackPic.classList.contains('hidden')) {
          fallbackPic.classList.add('hidden');
        }
        if (!isMobileMode && blurCanvas && !blurCanvas.classList.contains('is-ready')) {
          blurCanvas.classList.add('is-ready');
        }
        if (!isMobileMode && blurFallbackPic && !blurFallbackPic.classList.contains('hidden')) {
          blurFallbackPic.classList.add('hidden');
        }
      }
      updateTextStages(frameVal);
    }

    // Playhead rAF loop: runs ONLY while currentFrame is converging toward targetFrame
    function tickPlayhead(now) {
      if (!lastTickTime) lastTickTime = now;
      const dt = Math.min(50, Math.max(4, now - lastTickTime));
      lastTickTime = now;

      const diff = targetFrame - currentFrame;
      if (Math.abs(diff) < 0.01) {
        currentFrame = targetFrame;
        if (Math.abs(currentFrame - lastDrawnFrame) > 0.001) {
          renderAtFrame(currentFrame);
        }
        rafId = null;
        lastTickTime = 0;
        return;
      }

      // Frame-rate normalized exponential lerp
      const alpha = 1 - Math.pow(1 - LERP_FACTOR, dt / 16.667);
      currentFrame += diff * alpha;

      if (Math.abs(currentFrame - lastDrawnFrame) > 0.002) {
        renderAtFrame(currentFrame);
      }

      rafId = requestAnimationFrame(tickPlayhead);
    }

    function ensureTicking() {
      if (rafId === null) {
        lastTickTime = 0;
        rafId = requestAnimationFrame(tickPlayhead);
      }
    }

    function updateProgress(loaded, total) {
      if (!preloaderBar) return;
      const percent = Math.min(100, Math.round((loaded / total) * 100));
      preloaderBar.style.width = percent + '%';
      if (percent >= 100) {
        setTimeout(function () {
          if (preloader) preloader.classList.add('done');
        }, 250);
      }
    }

    // Decode off main thread via fetch -> Blob -> createImageBitmap
    function loadFrameBitmap(index) {
      const url = formatFrameUrl(currentProfile, index);

      if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
        return fetch(url)
          .then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.blob();
          })
          .then(function (blob) {
            return createImageBitmap(blob);
          })
          .then(function (bmp) {
            bitmaps[index - 1] = bmp;
            loadedCount++;
            updateProgress(loadedCount, totalFrames);
            return bmp;
          })
          .catch(function (err) {
            bitmaps[index - 1] = null;
            throw err;
          });
      }

      // Fallback Image() decoder
      return new Promise(function (resolve, reject) {
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
        img.onload = function () {
          bitmaps[index - 1] = img;
          loadedCount++;
          updateProgress(loadedCount, totalFrames);
          resolve(img);
        };
        img.onerror = function (err) {
          bitmaps[index - 1] = null;
          reject(err);
        };
      });
    }

    // Immediate canvas setup + poster paint
    resizeCanvas();
    if (getBitmapSize(fallbackImg)) {
      drawBitmapCover(fallbackImg, 1);
      canvas.classList.add('is-ready');
      if (!isMobileMode && blurCtx && blurCanvas) {
        blurCtx.drawImage(fallbackImg, 0, 0, blurCanvas.width, blurCanvas.height);
        blurCanvas.classList.add('is-ready');
      }
    }

    function startFrameSequence() {
      loadFrameBitmap(1).then(function () {
        lastDrawnFrame = -1;
        renderAtFrame(currentFrame);
        setupScrollAndLenis();
        loadPriorityInitialFrames();
      }).catch(function () {
        if (isMobileMode && currentProfile !== manifest.desktop) {
          console.info('[hero-scroll] Mobile frames unavailable, using desktop frames with cover fit.');
          currentProfile = manifest.desktop;
          totalFrames = currentProfile.count || 120;
          bitmaps = new Array(totalFrames);
          loadedCount = 0;
          loadFrameBitmap(1).then(function () {
            lastDrawnFrame = -1;
            renderAtFrame(currentFrame);
            setupScrollAndLenis();
            loadPriorityInitialFrames();
          }).catch(function () {
            activateStaticFallback('failed to load initial frames');
          });
        } else {
          activateStaticFallback('failed to load initial frame');
        }
      });
    }

    // Load first 8 mobile (12 desktop) frames cleanly, rest progressively on interaction or idle
    let backgroundStreamingStarted = false;
    function loadPriorityInitialFrames() {
      const priorityCount = isMobileMode ? Math.min(8, totalFrames) : Math.min(12, totalFrames);
      const triggerBg = function () {
        if (backgroundStreamingStarted) return;
        backgroundStreamingStarted = true;
        loadRemainingFrames(priorityCount + 1);
      };

      ['scroll', 'touchstart', 'wheel', 'pointerdown'].forEach(function (evt) {
        window.addEventListener(evt, triggerBg, { once: true, passive: true });
      });

      const startPriority = function () {
        const batch = [];
        for (let i = 2; i <= priorityCount; i++) {
          batch.push(loadFrameBitmap(i).catch(function () {}));
        }
        Promise.all(batch).then(function () {
          if (document.readyState === 'complete') {
            setTimeout(triggerBg, isMobileMode ? 3200 : 1800);
          } else {
            window.addEventListener('load', function () {
              setTimeout(triggerBg, isMobileMode ? 3200 : 1800);
            }, { once: true });
          }
        });
      };

      if (isMobileMode) {
        if (window.requestIdleCallback) {
          window.requestIdleCallback(startPriority, { timeout: 650 });
        } else {
          setTimeout(startPriority, 450);
        }
      } else {
        startPriority();
      }
    }

    function loadRemainingFrames(startIndex) {
      let nextIndex = startIndex;
      const CHUNK_SIZE = isMobileMode ? 3 : 6;

      function loadNextBatch() {
        if (nextIndex > totalFrames) return;
        const promises = [];
        for (let i = 0; i < CHUNK_SIZE && nextIndex <= totalFrames; i++, nextIndex++) {
          promises.push(loadFrameBitmap(nextIndex).catch(function () {}));
        }
        Promise.all(promises).then(function () {
          if (nextIndex <= totalFrames) {
            if (window.requestIdleCallback) {
              window.requestIdleCallback(loadNextBatch, { timeout: 250 });
            } else {
              setTimeout(loadNextBatch, 60);
            }
          }
        });
      }

      if (window.requestIdleCallback) {
        window.requestIdleCallback(loadNextBatch, { timeout: 250 });
      } else {
        setTimeout(loadNextBatch, 60);
      }
    }

    function setupScrollAndLenis() {
      if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') {
        activateStaticFallback('GSAP/ScrollTrigger unavailable');
        return;
      }

      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.config({ ignoreMobileResize: true });

      // Enable Lenis smooth wheel on non-touch / desktop pointers; preserve native touch scroll on mobile
      if (!isMobileMode && !lenisInstance && typeof Lenis !== 'undefined') {
        lenisInstance = new Lenis({
          duration: 1.15,
          easing: function (t) {
            return Math.min(1, 1.001 - Math.pow(2, -10 * t));
          },
          smoothWheel: true,
          syncTouch: false
        });
        window.ghanemLenis = lenisInstance;

        lenisInstance.on('scroll', ScrollTrigger.update);
        gsap.ticker.add(function (time) {
          lenisInstance.raf(time * 1000);
        });
        gsap.ticker.lagSmoothing(0);
      }

      if (scrollTriggerInstance) {
        scrollTriggerInstance.kill();
      }

      scrollTriggerInstance = ScrollTrigger.create({
        trigger: heroSection,
        start: 'top top',
        end: 'bottom bottom',
        invalidateOnRefresh: true,
        onUpdate: function (self) {
          targetFrame = 1 + self.progress * (totalFrames - 1);
          ensureTicking();
        }
      });

      // Set initial stage state cleanly
      targetFrame = 1 + (scrollTriggerInstance.progress || 0) * (totalFrames - 1);
      currentFrame = targetFrame;
      renderAtFrame(currentFrame);
      ScrollTrigger.refresh();
    }

    startFrameSequence();

    // Refresh on fonts ready
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        updateHeaderDimensions();
        resizeCanvas();
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      });
    }

    // Ignore mobile URL-bar height-only resizes; update ONLY on width change or orientationchange
    let resizeTimer = null;
    window.addEventListener('resize', function () {
      const currentWidth = window.innerWidth;
      if (Math.abs(currentWidth - lastWidth) <= 2) {
        return;
      }
      lastWidth = currentWidth;
      updateHeaderDimensions();
      resizeCanvas();

      const nowMobile = mobileMQ.matches;
      if (nowMobile !== isMobileMode) {
        isMobileMode = nowMobile;
        currentProfile = isMobileMode ? manifest.mobile : manifest.desktop;
        totalFrames = currentProfile.count || 120;
        bitmaps = new Array(totalFrames);
        loadedCount = 0;
        startFrameSequence();
      }

      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      }, 150);
    }, { passive: true });

    window.addEventListener('orientationchange', function () {
      setTimeout(function () {
        lastWidth = window.innerWidth;
        updateHeaderDimensions();
        resizeCanvas();
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      }, 180);
    }, { passive: true });

    window.addEventListener('languageChanged', function () {
      requestAnimationFrame(function () {
        updateHeaderDimensions();
        resizeCanvas();
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeroScroll);
  } else {
    initHeroScroll();
  }
})();
