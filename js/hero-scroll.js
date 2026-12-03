/**
 * GHANEM FURNITURE
 * Cinematic Scroll-Driven Hero Motion (Desktop & Lightweight Mobile 9:16)
 * 
 * Architecture:
 * - section.hero.hero-scroll (400vh desktop, 300svh mobile) + .hero-stage (sticky, 100svh)
 * - Responsive sequence selection via matchMedia('(max-width: 768px)'):
 *   - Mobile (<=768px): 60 vertical 9:16 frames (540x960 WebP, ~1.24MB) in images/hero-frames-mobile/
 *     with automatic fallback to desktop 16:9 frames (via object-fit: cover) if mobile frames are missing
 *   - Desktop (>768px): 120 frames (1280x720 WebP) in images/hero-frames/desktop/
 * - Progressive loading: Frame 1 paints immediately over poster, first 8 frames prioritized,
 *   remaining frames loaded in background via requestIdleCallback
 * - Mobile browser resilience: ScrollTrigger.config({ ignoreMobileResize: true }),
 *   canvas/ScrollTrigger only refresh on width change or orientationchange (ignoring URL bar height shifts)
 * - Static fallback triggered ONLY on: prefers-reduced-motion, navigator.connection.saveData,
 *   2g/slow-2g connection, or frame load failure
 */

(function () {
  'use strict';

  const DEFAULT_CONFIG = {
    desktop: {
      framesCount: 120,
      framePath: function (index) {
        return 'images/hero-frames/desktop/frame-' + String(index).padStart(3, '0') + '.webp';
      }
    },
    mobile: {
      framesCount: 60,
      framePath: function (index) {
        return 'images/hero-frames-mobile/frame-' + String(index).padStart(3, '0') + '.webp';
      }
    },
    desktopFallbackFromMobile: {
      framesCount: 60,
      framePath: function (index) {
        // Sample every 2nd desktop frame if vertical mobile frames are unavailable
        const desktopIdx = Math.min(120, (index - 1) * 2 + 1);
        return 'images/hero-frames/desktop/frame-' + String(desktopIdx).padStart(3, '0') + '.webp';
      }
    }
  };

  const config = Object.assign({}, DEFAULT_CONFIG, window.HERO_MOTION_CONFIG || {});

  function initHeroScroll() {
    const heroSection = document.getElementById('heroMotionSection');
    const heroStage = document.getElementById('heroStage');
    const canvas = document.getElementById('heroCanvas');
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
      return total || (window.innerWidth <= 768 ? 67 : 142);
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

    // Strict fallback conditions only:
    // 1. prefers-reduced-motion
    // 2. navigator.connection.saveData
    // 3. 2g / slow-2g network
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const saveData = !!(conn && conn.saveData);
    const slowConnection = !!(conn && (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g'));

    if (prefersReducedMotion || saveData || slowConnection) {
      const reason = prefersReducedMotion ? 'prefers-reduced-motion' : (saveData ? 'saveData enabled' : 'slow network (' + conn.effectiveType + ')');
      activateStaticFallback(reason);
      window.addEventListener('orientationchange', updateHeaderDimensions, { passive: true });
      window.addEventListener('languageChanged', function () {
        requestAnimationFrame(updateHeaderDimensions);
      });
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      activateStaticFallback('no 2D canvas context');
      return;
    }

    // Profile selection via matchMedia
    const mobileMQ = window.matchMedia('(max-width: 768px)');
    let isMobileMode = mobileMQ.matches;
    let currentProfile = isMobileMode ? config.mobile : config.desktop;
    let totalFrames = currentProfile.framesCount;
    let images = new Array(totalFrames);
    let loadedCount = 0;
    let currentRenderedIndex = -1;
    let scrollTriggerInstance = null;
    let lastWidth = window.innerWidth;

    function resizeCanvas() {
      const rect = heroStage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2); // Cap DPR at 2 for mobile memory safety
      const displayWidth = Math.max(1, Math.round(rect.width || window.innerWidth));
      const displayHeight = Math.max(1, Math.round(rect.height || window.innerHeight));
      const targetWidth = Math.round(displayWidth * dpr);
      const targetHeight = Math.round(displayHeight * dpr);

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      if (currentRenderedIndex > 0) {
        renderFrame(currentRenderedIndex);
      } else if (fallbackImg && fallbackImg.complete && fallbackImg.naturalWidth > 0) {
        drawImageCover(fallbackImg);
      }
    }

    // Centered object-fit: cover canvas drawing math
    function drawImageCover(img) {
      if (!img || !img.complete || img.naturalWidth === 0) return;

      const cw = canvas.width;
      const ch = canvas.height;
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;

      if (cw === 0 || ch === 0 || nw === 0 || nh === 0) return;

      const canvasRatio = cw / ch;
      const imageRatio = nw / nh;

      let drawWidth, drawHeight, offsetX, offsetY;

      if (canvasRatio > imageRatio) {
        drawWidth = cw;
        drawHeight = cw / imageRatio;
        offsetX = 0;
        offsetY = (ch - drawHeight) / 2;
      } else {
        drawWidth = ch * imageRatio;
        drawHeight = ch;
        offsetX = (cw - drawWidth) / 2;
        offsetY = 0;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
    }

    function getBestAvailableImage(targetIndex) {
      const clampedIndex = Math.max(1, Math.min(totalFrames, targetIndex));
      if (images[clampedIndex - 1] && images[clampedIndex - 1].complete && images[clampedIndex - 1].naturalWidth > 0) {
        return { img: images[clampedIndex - 1], index: clampedIndex };
      }

      for (let i = clampedIndex - 2; i >= 0; i--) {
        if (images[i] && images[i].complete && images[i].naturalWidth > 0) {
          return { img: images[i], index: i + 1 };
        }
      }

      for (let i = clampedIndex; i < totalFrames; i++) {
        if (images[i] && images[i].complete && images[i].naturalWidth > 0) {
          return { img: images[i], index: i + 1 };
        }
      }

      if (fallbackImg && fallbackImg.complete && fallbackImg.naturalWidth > 0) {
        return { img: fallbackImg, index: 1 };
      }

      return null;
    }

    function renderFrame(frameIndex) {
      const best = getBestAvailableImage(frameIndex);
      if (best && best.img) {
        drawImageCover(best.img);
        currentRenderedIndex = best.index;

        if (!canvas.classList.contains('is-ready')) {
          canvas.classList.add('is-ready');
        }

        if (fallbackPic && !fallbackPic.classList.contains('hidden')) {
          setTimeout(function () {
            if (canvas.classList.contains('is-ready')) {
              fallbackPic.classList.add('hidden');
            }
          }, 180);
        }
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

    function loadImage(index) {
      return new Promise(function (resolve, reject) {
        const img = new Image();
        img.decoding = 'async';
        img.src = currentProfile.framePath(index);
        img.onload = function () {
          images[index - 1] = img;
          loadedCount++;
          updateProgress(loadedCount, totalFrames);
          resolve(img);
        };
        img.onerror = function (err) {
          images[index - 1] = null;
          reject(err);
        };
      });
    }

    // Immediate canvas setup & poster draw
    resizeCanvas();
    if (fallbackImg && fallbackImg.complete && fallbackImg.naturalWidth > 0) {
      drawImageCover(fallbackImg);
      canvas.classList.add('is-ready');
    }

    // Priority Loading:
    // 1. Load Frame 1 immediately and initialize ScrollTrigger right away
    // 2. Load Frames 2..8 immediately in parallel
    // 3. Stream remaining frames (9..totalFrames) lazily in idle callbacks
    function startFrameSequence() {
      loadImage(1).then(function () {
        renderFrame(1);
        setupScrollTrigger();
        loadPriorityInitialFrames();
      }).catch(function () {
        if (isMobileMode && currentProfile !== config.desktopFallbackFromMobile) {
          console.info('[hero-scroll] Vertical mobile frames unavailable, falling back to desktop frames with cover fit.');
          currentProfile = config.desktopFallbackFromMobile;
          totalFrames = currentProfile.framesCount;
          images = new Array(totalFrames);
          loadedCount = 0;
          loadImage(1).then(function () {
            renderFrame(1);
            setupScrollTrigger();
            loadPriorityInitialFrames();
          }).catch(function () {
            activateStaticFallback('failed to load initial frames');
          });
        } else {
          activateStaticFallback('failed to load initial frame');
        }
      });
    }

    function loadPriorityInitialFrames() {
      const initialLimit = Math.min(8, totalFrames);
      const priorityPromises = [];
      for (let i = 2; i <= initialLimit; i++) {
        priorityPromises.push(loadImage(i).catch(function () {}));
      }
      Promise.all(priorityPromises).then(function () {
        loadRemainingFrames(initialLimit + 1);
      });
    }

    function loadRemainingFrames(startIndex) {
      let nextIndex = startIndex;
      const CHUNK_SIZE = 4;

      function loadNextBatch() {
        if (nextIndex > totalFrames) return;
        const promises = [];
        for (let i = 0; i < CHUNK_SIZE && nextIndex <= totalFrames; i++, nextIndex++) {
          promises.push(loadImage(nextIndex).catch(function () {}));
        }

        Promise.all(promises).then(function () {
          if (nextIndex <= totalFrames) {
            if (window.requestIdleCallback) {
              window.requestIdleCallback(loadNextBatch, { timeout: 200 });
            } else {
              setTimeout(loadNextBatch, 30);
            }
          }
        });
      }

      if (window.requestIdleCallback) {
        window.requestIdleCallback(loadNextBatch, { timeout: 200 });
      } else {
        setTimeout(loadNextBatch, 30);
      }
    }

    function setupScrollTrigger() {
      if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') {
        activateStaticFallback('GSAP/ScrollTrigger unavailable');
        return;
      }

      gsap.registerPlugin(ScrollTrigger);
      // Prevent mobile URL bar show/hide from triggering unwanted ScrollTrigger refreshes
      ScrollTrigger.config({ ignoreMobileResize: true });

      if (scrollTriggerInstance) {
        scrollTriggerInstance.kill();
      }

      const motionSeq = { frame: 1 };

      if (stage1) gsap.set(stage1, { autoAlpha: 1, y: 0 });
      if (stage2) gsap.set(stage2, { autoAlpha: 0, y: 24 });
      if (stage3) gsap.set(stage3, { autoAlpha: 0, y: 24 });

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: heroSection,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.12,
          invalidateOnRefresh: true,
          onUpdate: function (self) {
            if (scrollPrompt) {
              if (self.progress > 0.05) {
                scrollPrompt.classList.add('scrolled-away');
              } else {
                scrollPrompt.classList.remove('scrolled-away');
              }
            }
          }
        }
      });

      scrollTriggerInstance = tl.scrollTrigger;

      tl.to(motionSeq, {
        frame: totalFrames,
        ease: 'none',
        duration: 1,
        onUpdate: function () {
          renderFrame(Math.round(motionSeq.frame));
        }
      }, 0);

      // Stage 1: Visible 0%..27%, fades out 27%..34%
      if (stage1) {
        tl.to(stage1, {
          autoAlpha: 0,
          y: -22,
          ease: 'power2.in',
          duration: 0.07
        }, 0.27);
      }

      // Stage 2 (Stats): Fades in 36%..43%, visible through 50%..62%, fades out 62%..68%
      if (stage2) {
        tl.fromTo(stage2,
          { autoAlpha: 0, y: 22 },
          { autoAlpha: 1, y: 0, ease: 'power2.out', duration: 0.07 },
          0.36
        );
        tl.to(stage2, {
          autoAlpha: 0,
          y: -22,
          ease: 'power2.in',
          duration: 0.06
        }, 0.62);
      }

      // Stage 3 (Explore): Fades in 70%..74%, visible through 75%..100%
      if (stage3) {
        tl.fromTo(stage3,
          { autoAlpha: 0, y: 22 },
          { autoAlpha: 1, y: 0, ease: 'power2.out', duration: 0.04 },
          0.70
        );
      }

      ScrollTrigger.refresh();
    }

    // Start loading frames cleanly
    startFrameSequence();

    // Fonts ready refresh
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        updateHeaderDimensions();
        resizeCanvas();
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      });
    }

    // Ignore height-only resize events (mobile URL bar expand/collapse); refresh ONLY on width or orientation change
    let resizeTimer = null;
    window.addEventListener('resize', function () {
      const currentWidth = window.innerWidth;
      if (Math.abs(currentWidth - lastWidth) <= 2) {
        return; // Height-only change (URL bar) -> intentionally ignored
      }
      lastWidth = currentWidth;
      updateHeaderDimensions();
      resizeCanvas();

      // Switch sequence profile if crossing the 768px breakpoint
      const nowMobile = mobileMQ.matches;
      if (nowMobile !== isMobileMode) {
        isMobileMode = nowMobile;
        currentProfile = isMobileMode ? config.mobile : config.desktop;
        totalFrames = currentProfile.framesCount;
        images = new Array(totalFrames);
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
