/**
 * GHANEM FURNITURE
 * Cinematic Scroll-Driven Hero Motion (Sticky Stage + Canvas Frame Sequence + 3 Clean Text Stages)
 * 
 * Architecture:
 * - section.hero.hero-scroll (height: 400vh) with .hero-stage (position: sticky; top: 0; height: 100vh)
 * - Pure CSS sticky eliminates GSAP position:fixed/pin-spacer conflicts in RTL & LTR
 * - Canvas sized dynamically using devicePixelRatio on load & resize, drawn with centered cover math
 * - 3 non-overlapping narrative text stages (opacity 0 <-> 1):
 *   Stage 1 (0%..27%): Headline + Heritage Badge + CTAs
 *   Stage 2 (43%..62%): Trust Stats (+30, +1500, 100%, 24/7)
 *   Stage 3 (74%..100%): Discovery & Consultation Invitation
 * - Fallback mode on mobile (<=768px), prefers-reduced-motion, or failed frames: static hero-poster.webp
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
        return 'images/hero-frames/mobile/frame-' + String(index).padStart(3, '0') + '.webp';
      }
    },
    fallbackPoster: 'images/hero-poster.webp'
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

    // Measure fixed header height so content padding always stays perfectly centered below header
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
      // Reset any GSAP inline styles on stages so static CSS layout applies cleanly
      [stage1, stage2, stage3].forEach(function (el) {
        if (el) el.removeAttribute('style');
      });
    }

    // Requirement 7: Static hero-poster.webp fallback on mobile (<= 768px) or prefers-reduced-motion
    const isMobileViewport = window.innerWidth <= 768;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isMobileViewport || prefersReducedMotion) {
      activateStaticFallback(isMobileViewport ? 'mobile viewport' : 'prefers-reduced-motion');
      window.addEventListener('resize', updateHeaderDimensions, { passive: true });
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

    const currentProfile = config.desktop;
    const totalFrames = currentProfile.framesCount;
    const images = new Array(totalFrames);
    let loadedCount = 0;
    let currentRenderedIndex = -1;
    let scrollTriggerInstance = null;

    // Canvas sizing strictly synchronized with heroStage * DPR
    function resizeCanvas() {
      const rect = heroStage.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
          }, 200);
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
          if (typeof ScrollTrigger !== 'undefined') {
            ScrollTrigger.refresh();
          }
        }, 250);
      }
    }

    function loadImage(index) {
      return new Promise(function (resolve, reject) {
        const img = new Image();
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

    // Load Frame 1 then setup ScrollTrigger + stream remaining frames
    loadImage(1).then(function () {
      renderFrame(1);
      setupScrollTrigger();
      loadRemainingFrames();
    }).catch(function () {
      activateStaticFallback('failed to load initial hero frame');
    });

    function loadRemainingFrames() {
      let nextIndex = 2;
      const CHUNK_SIZE = 8;

      function loadNextBatch() {
        if (nextIndex > totalFrames) return;
        const promises = [];
        for (let i = 0; i < CHUNK_SIZE && nextIndex <= totalFrames; i++, nextIndex++) {
          promises.push(loadImage(nextIndex).catch(function () {}));
        }

        Promise.all(promises).then(function () {
          if (nextIndex <= totalFrames) {
            if (window.requestIdleCallback) {
              window.requestIdleCallback(loadNextBatch, { timeout: 120 });
            } else {
              setTimeout(loadNextBatch, 20);
            }
          }
        });
      }

      loadNextBatch();
    }

    function setupScrollTrigger() {
      if (typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') {
        activateStaticFallback('GSAP/ScrollTrigger unavailable');
        return;
      }

      gsap.registerPlugin(ScrollTrigger);

      const motionSeq = { frame: 1 };

      // Initialize clean explicit stage states (mutually exclusive opacity 0 <-> 1)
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

      // Scrub video frames evenly across full 0 -> 1 scroll progress
      tl.to(motionSeq, {
        frame: totalFrames,
        ease: 'none',
        duration: 1,
        onUpdate: function () {
          renderFrame(Math.round(motionSeq.frame));
        }
      }, 0);

      // Stage 1: Holds crisp opacity 1 from 0% to 27%, fades cleanly out 27% -> 34%
      if (stage1) {
        tl.to(stage1, {
          autoAlpha: 0,
          y: -24,
          ease: 'power2.in',
          duration: 0.07
        }, 0.27);
      }

      // Stage 2 (Stats): Fades in 36% -> 43%, holds crisp opacity 1 through 50% until 62%, fades out 62% -> 68%
      if (stage2) {
        tl.fromTo(stage2,
          { autoAlpha: 0, y: 24 },
          { autoAlpha: 1, y: 0, ease: 'power2.out', duration: 0.07 },
          0.36
        );
        tl.to(stage2, {
          autoAlpha: 0,
          y: -24,
          ease: 'power2.in',
          duration: 0.06
        }, 0.62);
      }

      // Stage 3 (Explore Invitation): Fades in 70% -> 74%, holds crisp opacity 1 through 75% and 100%
      if (stage3) {
        tl.fromTo(stage3,
          { autoAlpha: 0, y: 24 },
          { autoAlpha: 1, y: 0, ease: 'power2.out', duration: 0.04 },
          0.70
        );
      }

      ScrollTrigger.refresh();
    }

    // Refresh handlers: fonts, resize, and language switch (Requirement 6)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        updateHeaderDimensions();
        resizeCanvas();
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      });
    }

    let resizeTimer = null;
    window.addEventListener('resize', function () {
      updateHeaderDimensions();

      if (window.innerWidth <= 768) {
        activateStaticFallback('resized to mobile');
        return;
      }

      if (heroSection.classList.contains('motion-fallback-active') && window.innerWidth > 768 && !prefersReducedMotion) {
        // Re-enable desktop scroll mode if resized back above 768px
        heroSection.classList.remove('motion-fallback-active');
        if (!scrollTriggerInstance) {
          setupScrollTrigger();
        }
      }

      resizeCanvas();
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (typeof ScrollTrigger !== 'undefined') {
          ScrollTrigger.refresh();
        }
      }, 120);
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
