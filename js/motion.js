/**
 * GHANEM FURNITURE
 * Unified Performance-First Motion Engine
 *
 * Principles:
 * - GPU-composited transforms & opacity only (zero layout-thrashing width/height/top/left animations)
 * - Heavy desktop enhancements (cursor, magnetic buttons, parallax) strictly gated to >=1025px fine pointer
 * - Respects prefers-reduced-motion across all modules
 * - RTL & LTR synchronized automatically
 */

(function () {
  'use strict';

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isDesktopFine = window.matchMedia && window.matchMedia('(min-width: 1025px) and (hover: hover) and (pointer: fine)').matches;

  // --- 1. Session Preloader (once per session, non-LCP-blocking) ---
  function initSessionPreloader() {
    if (prefersReducedMotion) return;
    try {
      if (sessionStorage.getItem('ghanem_preloader_seen') === '1') return;
      sessionStorage.setItem('ghanem_preloader_seen', '1');
    } catch (e) {
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'site-preloader';
    overlay.id = 'sitePreloader';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML =
      '<div class="site-preloader-inner">' +
      '  <div class="site-preloader-brand">GHANEM <span>FURNITURE</span></div>' +
      '  <div class="site-preloader-track"><div class="site-preloader-fill"></div></div>' +
      '</div>';

    document.body.appendChild(overlay);

    const dismiss = function () {
      if (overlay.classList.contains('is-done')) return;
      overlay.classList.add('is-done');
      setTimeout(function () {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      }, 360);
    };

    // Exit swiftly right after initial parse so LCP stays well within budget
    requestAnimationFrame(function () {
      setTimeout(dismiss, 110);
    });
    setTimeout(dismiss, 900);
  }

  // --- 2. Smooth Page Transitions (SEO-safe native <a> preservation) ---
  function initPageTransitions() {
    document.body.classList.add('motion-page-ready');

    window.addEventListener('pageshow', function (e) {
      if (e.persisted) {
        document.body.classList.remove('motion-page-leaving');
        document.body.classList.add('motion-page-ready');
      }
    });

    if (prefersReducedMotion) return;

    document.addEventListener('click', function (e) {
      const link = e.target.closest('a[href]');
      if (!link) return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (link.target === '_blank' || link.hasAttribute('download')) return;

      const rawHref = link.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) return;

      let targetUrl;
      try {
        targetUrl = new URL(link.href, window.location.href);
      } catch (err) {
        return;
      }

      if (targetUrl.origin !== window.location.origin) return;
      if (targetUrl.pathname === window.location.pathname && targetUrl.hash) return;

      e.preventDefault();
      document.body.classList.add('motion-page-leaving');
      setTimeout(function () {
        window.location.href = targetUrl.href;
      }, 170);
    });
  }

  // --- 3. Scroll Progress Bar (GPU scaleX) & Smart Glass Header ---
  function initScrollChrome() {
    const bar = document.createElement('div');
    bar.className = 'scroll-progress-bar';
    bar.id = 'scrollProgressBar';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);

    const headerTarget = document.getElementById('siteHeaderWrap') || document.querySelector('.site-header');
    const siteHeader = document.querySelector('.site-header');
    const mobileDrawer = document.getElementById('mobileDrawer');

    let lastY = window.scrollY || 0;
    let ticking = false;

    function updateChrome() {
      ticking = false;
      const y = window.scrollY || window.pageYOffset || 0;
      const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const progress = Math.max(0, Math.min(1, y / docH));
      bar.style.transform = 'scaleX(' + progress.toFixed(4) + ')';

      if (siteHeader) {
        siteHeader.classList.toggle('header-glass-compact', y > 40);
      }

      if (headerTarget) {
        const drawerOpen = mobileDrawer && mobileDrawer.classList.contains('open');
        const delta = y - lastY;
        if (drawerOpen || y <= 140) {
          headerTarget.classList.remove('header-auto-hidden');
        } else if (delta > 8 && y > 180) {
          headerTarget.classList.add('header-auto-hidden');
        } else if (delta < -6) {
          headerTarget.classList.remove('header-auto-hidden');
        }
      }
      lastY = y;
    }

    window.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateChrome);
      }
    }, { passive: true });

    updateChrome();
  }

  // --- 4. Text Mask Reveals, Card Stagger & Gallery Dynamic Hook ---
  function initRevealsAndStagger() {
    const titleTargets = document.querySelectorAll('.section-title, .design-3d-title, .page-title');
    titleTargets.forEach(function (heading) {
      if (heading.parentElement && heading.parentElement.classList.contains('motion-mask-box')) return;
      const wrapper = document.createElement('div');
      wrapper.className = 'motion-mask-box';
      heading.parentNode.insertBefore(wrapper, heading);
      wrapper.appendChild(heading);
      heading.classList.add('motion-mask-item');
    });

    function observeBatch(elements) {
      if (!elements || elements.length === 0) return;

      if (prefersReducedMotion || !('IntersectionObserver' in window)) {
        elements.forEach(function (el) { el.classList.add('is-revealed'); });
        return;
      }

      const io = new IntersectionObserver(function (entries, observer) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -30px 0px', threshold: 0.08 });

      elements.forEach(function (el, idx) {
        if (!el.classList.contains('is-revealed')) {
          el.style.setProperty('--stagger-delay', ((idx % 4) * 75) + 'ms');
          io.observe(el);
        }
      });
    }

    observeBatch(Array.from(document.querySelectorAll('.motion-mask-item')));
    observeBatch(Array.from(document.querySelectorAll('.service-card, .feature-card, .testimonial-card, .workshop-spec-card, .faq-item, .design-step-card')));

    // Support dynamically injected gallery cards
    function bindGalleryCards() {
      const cards = Array.from(document.querySelectorAll('#galleryGrid .gallery-item'));
      cards.forEach(function (c) { c.classList.add('motion-gallery-card'); });
      observeBatch(cards);
    }

    bindGalleryCards();
    window.addEventListener('galleryRendered', bindGalleryCards);
  }

  // --- 5. Animated Counters (+30, +1500, 100%) ---
  function animateCounterEl(el) {
    if (!el || el.dataset.counterDone === '1') return;
    const raw = (el.textContent || '').trim();
    if (!raw || raw.includes('/')) return; // Skip ratios like 24/7

    const match = raw.match(/^([+~]?)(\d+(?:,\d+)*)([+%]?)$/);
    if (!match) return;

    el.dataset.counterDone = '1';
    const prefix = match[1] || '';
    const targetNum = parseInt(match[2].replace(/,/g, ''), 10);
    const suffix = match[3] || '';
    if (!Number.isFinite(targetNum) || targetNum <= 0 || prefersReducedMotion) return;

    const startTime = performance.now();
    const duration = targetNum >= 500 ? 1150 : 850;

    function tick(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(targetNum * eased);
      el.textContent = prefix + val + suffix;
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        el.textContent = raw;
      }
    }
    requestAnimationFrame(tick);
  }

  function initCounters() {
    const heroCounters = Array.from(document.querySelectorAll('.hero-stat-num'));
    window.addEventListener('heroStage2Visible', function () {
      heroCounters.forEach(animateCounterEl);
    });

    const pageCounters = Array.from(document.querySelectorAll('.legacy-floating-num, .stat-num'));
    if (pageCounters.length === 0) return;

    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      pageCounters.forEach(animateCounterEl);
      return;
    }

    const io = new IntersectionObserver(function (entries, observer) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animateCounterEl(entry.target);
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.35 });

    pageCounters.forEach(function (el) { io.observe(el); });
  }

  // --- 6. Desktop-Only Service Card Image Parallax (IntersectionObserver-gated) ---
  function initDesktopParallax() {
    if (!isDesktopFine || prefersReducedMotion) return;
    const section = document.querySelector('.services-grid');
    if (!section) return;

    const imgs = Array.from(section.querySelectorAll('.service-img-wrap img'));
    if (imgs.length === 0) return;

    let active = false;
    let rafPending = false;

    function updateParallax() {
      rafPending = false;
      if (!active) return;
      const vh = window.innerHeight || 900;
      imgs.forEach(function (img) {
        const rect = img.parentElement.getBoundingClientRect();
        const centerOffset = ((rect.top + rect.height * 0.5) - vh * 0.5) / vh;
        const shift = Math.max(-12, Math.min(12, centerOffset * 18));
        img.style.transform = 'translate3d(0, ' + shift.toFixed(1) + 'px, 0) scale(1.07)';
      });
    }

    const io = new IntersectionObserver(function (entries) {
      active = entries.some(function (e) { return e.isIntersecting; });
      if (active && !rafPending) {
        rafPending = true;
        requestAnimationFrame(updateParallax);
      }
    }, { rootMargin: '150px 0px' });

    io.observe(section);
    window.addEventListener('scroll', function () {
      if (active && !rafPending) {
        rafPending = true;
        requestAnimationFrame(updateParallax);
      }
    }, { passive: true });
  }

  // --- 7. Sticky Storytelling: How We Work Section ---
  function initProcessStorytelling() {
    const section = document.getElementById('howWeWorkSection');
    if (!section) return;

    const steps = Array.from(section.querySelectorAll('.process-step-card'));
    const stageNum = document.getElementById('processStageNum');
    const stageFill = document.getElementById('processStageFill');
    const stageSvg = document.getElementById('processStageSvg');
    const stageIconWrap = document.getElementById('processStageIconWrap');
    const stageTitle = document.getElementById('processStageTitle');
    const stageDesc = document.getElementById('processStageDesc');

    if (steps.length === 0) return;

    let currentIdx = 0;

    function activateStep(idx) {
      const target = steps[idx];
      if (!target) return;

      steps.forEach(function (s, i) {
        s.classList.toggle('is-active', i === idx);
      });

      if (stageNum) stageNum.textContent = '0' + (idx + 1);
      if (stageFill) {
        const ratio = (idx + 1) / steps.length;
        stageFill.style.transform = 'scaleX(' + ratio.toFixed(2) + ')';
      }

      const h3 = target.querySelector('h3');
      const p = target.querySelector('p');
      const svg = target.querySelector('.process-step-icon svg');

      if (stageTitle && h3) stageTitle.textContent = h3.textContent;
      if (stageDesc && p) stageDesc.textContent = p.textContent;

      if (stageSvg && svg && currentIdx !== idx) {
        stageSvg.innerHTML = svg.innerHTML;
        if (stageIconWrap && !prefersReducedMotion) {
          stageIconWrap.classList.remove('icon-pop');
          void stageIconWrap.offsetWidth;
          stageIconWrap.classList.add('icon-pop');
        }
      }
      currentIdx = idx;
    }

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            const idx = parseInt(entry.target.getAttribute('data-step') || '0', 10);
            activateStep(idx);
          }
        });
      }, { rootMargin: '-30% 0px -42% 0px', threshold: 0.15 });

      steps.forEach(function (step) { io.observe(step); });
    }

    steps.forEach(function (step, idx) {
      step.addEventListener('click', function () { activateStep(idx); });
    });

    window.addEventListener('languageChanged', function () {
      requestAnimationFrame(function () { activateStep(currentIdx); });
    });

    activateStep(0);
  }

  // --- 8. Magnetic CTA Buttons (Desktop Fine Pointer Only) ---
  function initMagneticButtons() {
    if (!isDesktopFine || prefersReducedMotion) return;

    const buttons = document.querySelectorAll('.btn-gold, .hero-cta-group .btn, .b2b-cta-banner .btn');
    buttons.forEach(function (btn) {
      btn.addEventListener('mousemove', function (e) {
        const rect = btn.getBoundingClientRect();
        const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
        const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
        const dx = Math.max(-6, Math.min(6, relX * 6));
        const dy = Math.max(-5, Math.min(5, relY * 5));
        btn.style.transform = 'translate3d(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px, 0)';
      });

      btn.addEventListener('mouseleave', function () {
        btn.style.transform = '';
      });
    });
  }

  // --- 9. Lightweight Custom Cursor (Desktop Fine Pointer Only) ---
  function initCustomCursor() {
    if (!isDesktopFine || prefersReducedMotion) return;

    const cursor = document.createElement('div');
    cursor.className = 'custom-cursor';
    cursor.id = 'customCursor';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.innerHTML = '<div class="custom-cursor-ring"></div><div class="custom-cursor-dot"></div>';
    document.body.appendChild(cursor);

    let targetX = -100;
    let targetY = -100;
    let curX = -100;
    let curY = -100;
    let rafId = null;
    let visible = false;

    function tick() {
      const dx = targetX - curX;
      const dy = targetY - curY;
      if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) {
        curX = targetX;
        curY = targetY;
        cursor.style.transform = 'translate3d(' + curX.toFixed(1) + 'px, ' + curY.toFixed(1) + 'px, 0)';
        rafId = null;
        return;
      }
      curX += dx * 0.22;
      curY += dy * 0.22;
      cursor.style.transform = 'translate3d(' + curX.toFixed(1) + 'px, ' + curY.toFixed(1) + 'px, 0)';
      rafId = requestAnimationFrame(tick);
    }

    document.addEventListener('mousemove', function (e) {
      targetX = e.clientX;
      targetY = e.clientY;
      if (!visible) {
        visible = true;
        curX = targetX;
        curY = targetY;
        cursor.classList.add('is-visible');
      }
      if (rafId === null) {
        rafId = requestAnimationFrame(tick);
      }
    }, { passive: true });

    document.addEventListener('mouseleave', function () {
      visible = false;
      cursor.classList.remove('is-visible');
    });

    document.addEventListener('mouseover', function (e) {
      const mediaTarget = e.target.closest('.gallery-item, .service-card, .hero-portrait-frame, .imac-mockup-frame');
      const linkTarget = e.target.closest('a, button, .filter-btn, .faq-question');
      cursor.classList.toggle('is-hover-media', !!mediaTarget);
      cursor.classList.toggle('is-hover-link', !mediaTarget && !!linkTarget);
    }, { passive: true });
  }

  function bootMotion() {
    initSessionPreloader();
    initPageTransitions();
    initScrollChrome();
    initRevealsAndStagger();
    initCounters();
    initDesktopParallax();
    initProcessStorytelling();
    initMagneticButtons();
    initCustomCursor();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootMotion);
  } else {
    bootMotion();
  }
})();
