/* Halo Skin interactive and scroll engine.
   Preserves native scrolling and batches DOM reads before DOM writes inside
   a single requestAnimationFrame loop. */
(function () {
  'use strict';

  var qs = function (sel, root) { return (root || document).querySelector(sel); };
  var qsa = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var clamp = function (v, min, max) { return Math.min(max, Math.max(min, v)); };

  /* Resilient auto-updating copyright year */
  function initAutoYear() {
    var midnightTimer = null;
    var intervalId = null;

    function updateYear() {
      var year = String(new Date().getFullYear());
      var nodes = qsa('[data-current-year]');
      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].textContent !== year) {
          nodes[i].textContent = year;
        }
      }
      return year;
    }

    function scheduleMidnight() {
      if (midnightTimer !== null) {
        clearTimeout(midnightTimer);
        midnightTimer = null;
      }
      var now = new Date();
      var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
      var delay = Math.max(1000, next.getTime() - now.getTime());
      midnightTimer = setTimeout(function () {
        midnightTimer = null;
        updateYear();
        scheduleMidnight();
      }, delay);
    }

    function refresh() {
      updateYear();
      scheduleMidnight();
    }

    function onVisibilityChange() {
      if (!document.hidden) {
        refresh();
      }
    }

    refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    intervalId = setInterval(refresh, 3600000);

    window.HaloSkinYear = {
      update: updateYear,
      scheduleMidnight: scheduleMidnight,
      refresh: refresh,
      getPendingTimer: function () { return midnightTimer; },
      stop: function () {
        if (midnightTimer !== null) {
          clearTimeout(midnightTimer);
          midnightTimer = null;
        }
        if (intervalId !== null) {
          clearInterval(intervalId);
          intervalId = null;
        }
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('focus', refresh);
        window.removeEventListener('pageshow', refresh);
      }
    };
  }

  initAutoYear();

  /* Bail out gracefully when executed in a minimal non-visual test harness */
  if (!window.matchMedia || !document.body) {
    return;
  }

  var root = document.documentElement;
  var reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  var userPaused = false;
  try {
    userPaused = sessionStorage.getItem('halo-motion-paused') === '1';
  } catch (e) {}

  function isMotionPaused() {
    return userPaused || reduceMQ.matches;
  }

  var motionButtons = qsa('[data-motion-toggle]');
  function syncMotionUI() {
    var paused = isMotionPaused();
    if (paused) {
      root.setAttribute('data-motion', 'paused');
    } else {
      root.removeAttribute('data-motion');
    }
    motionButtons.forEach(function (btn) {
      btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      var mainLabel = qs('[data-motion-label]', btn);
      var stripLabel = qs('[data-marquee-label]', btn);
      if (mainLabel) {
        mainLabel.textContent = paused ? 'Resume motion' : 'Pause motion';
        btn.setAttribute('aria-label', paused ? 'Resume motion' : 'Pause motion');
      } else if (stripLabel) {
        stripLabel.textContent = paused ? 'Resume strip' : 'Pause strip';
        btn.setAttribute('aria-label', paused ? 'Resume scrolling strip' : 'Pause scrolling strip');
      }
      var rectA = qs('.motion-icon-pause-a', btn);
      var rectB = qs('.motion-icon-pause-b', btn);
      if (rectA && rectB) {
        rectA.setAttribute('width', paused ? '9' : '3.5');
        rectA.setAttribute('x', paused ? '4' : '3');
        rectB.setAttribute('opacity', paused ? '0' : '1');
      }
    });
  }

  motionButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      userPaused = !isMotionPaused();
      try {
        sessionStorage.setItem('halo-motion-paused', userPaused ? '1' : '0');
      } catch (e) {}
      syncMotionUI();
      if (isMotionPaused()) {
        resetScrollStyles();
      } else {
        wakeScrollLoop();
      }
    });
  });

  if (reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', function () {
      syncMotionUI();
      if (isMotionPaused()) {
        resetScrollStyles();
      } else {
        wakeScrollLoop();
      }
    });
  }

  syncMotionUI();

  /* Directional pill button hover classes */
  qsa('.cta').forEach(function (btn) {
    btn.addEventListener('pointerenter', function () {
      if (isMotionPaused()) return;
      btn.classList.remove('is-leaving');
      btn.classList.add('is-entering');
    });
    btn.addEventListener('pointerleave', function () {
      if (isMotionPaused()) return;
      btn.classList.remove('is-entering');
      btn.classList.add('is-leaving');
    });
  });

  /* Header and mobile drawer */
  var header = qs('#site-header');
  var menuToggle = qs('#menu-toggle');
  var mobileDrawer = qs('#mobile-drawer');

  function setDrawerOpen(open) {
    if (!menuToggle || !mobileDrawer || !header) return;
    menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    mobileDrawer.classList.toggle('is-open', open);
    mobileDrawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    header.classList.toggle('has-drawer', open);
    if (open) {
      header.classList.remove('is-hidden');
    }
  }

  if (menuToggle && mobileDrawer) {
    menuToggle.addEventListener('click', function () {
      var open = menuToggle.getAttribute('aria-expanded') === 'true';
      setDrawerOpen(!open);
    });
    qsa('a', mobileDrawer).forEach(function (link) {
      link.addEventListener('click', function () { setDrawerOpen(false); });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && mobileDrawer.classList.contains('is-open')) {
        setDrawerOpen(false);
        menuToggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1120 && mobileDrawer.classList.contains('is-open')) {
        setDrawerOpen(false);
      }
    });
  }

  /* Scroll-triggered reveal observer */
  var revealTargets = qsa('[data-reveal]');
  if ('IntersectionObserver' in window && revealTargets.length) {
    revealTargets.forEach(function (el) { el.classList.add('js-ready'); });
    var revealIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed');
          revealIO.unobserve(entry.target);
        }
      });
    }, { threshold: 0.16 });
    revealTargets.forEach(function (el) { revealIO.observe(el); });
  } else {
    revealTargets.forEach(function (el) { el.classList.add('is-revealed'); });
  }

  /* Ingredient interactive carousel */
  var ingImages = qsa('[data-ing-img]');
  var ingPanels = qsa('[data-ing-panel]');
  var ingTabs = qsa('[data-ing-tab]');
  var ingCounter = qs('#ing-counter');
  var ingPrev = qs('#ing-prev');
  var ingNext = qs('#ing-next');

  if (ingImages.length && ingPanels.length) {
    var ingIndex = 0;
    function setIngredient(nextIdx) {
      ingIndex = (nextIdx + ingPanels.length) % ingPanels.length;
      if (ingCounter) {
        ingCounter.textContent = '0' + (ingIndex + 1) + ' / 0' + ingPanels.length;
      }
      ingPanels.forEach(function (panel, i) {
        panel.hidden = i !== ingIndex;
      });
      ingTabs.forEach(function (tab, i) {
        tab.setAttribute('aria-pressed', i === ingIndex ? 'true' : 'false');
      });
      ingImages.forEach(function (img, i) {
        var active = i === ingIndex;
        img.classList.remove('is-entering');
        img.classList.toggle('is-active', active);
        if (active && !isMotionPaused()) {
          void img.offsetWidth;
          img.classList.add('is-entering');
        }
      });
    }
    if (ingPrev) ingPrev.addEventListener('click', function () { setIngredient(ingIndex - 1); });
    if (ingNext) ingNext.addEventListener('click', function () { setIngredient(ingIndex + 1); });
    ingTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        setIngredient(parseInt(tab.getAttribute('data-ing-tab'), 10) || 0);
      });
    });
  }

  /* Study notes popover */
  var studyToggle = qs('#study-toggle');
  var studyPopover = qs('#study-popover');
  if (studyToggle && studyPopover) {
    function setStudyOpen(open) {
      studyToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      studyPopover.hidden = !open;
    }
    studyToggle.addEventListener('click', function (event) {
      event.stopPropagation();
      setStudyOpen(studyPopover.hidden);
    });
    document.addEventListener('click', function (event) {
      if (!studyPopover.hidden && !studyPopover.contains(event.target) && event.target !== studyToggle) {
        setStudyOpen(false);
      }
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !studyPopover.hidden) {
        setStudyOpen(false);
        studyToggle.focus();
      }
    });
  }

  /* Metric count-up on entry */
  var counters = qsa('[data-count-to]');
  if (counters.length && 'IntersectionObserver' in window) {
    var countIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target;
        countIO.unobserve(el);
        var target = parseFloat(el.getAttribute('data-count-to'));
        var decimals = parseInt(el.getAttribute('data-count-decimals') || '0', 10);
        var suffix = el.getAttribute('data-count-suffix') || '';
        if (isMotionPaused() || isNaN(target)) {
          el.textContent = target.toFixed(decimals) + suffix;
          return;
        }
        var start = performance.now();
        var duration = 900;
        function step(now) {
          var t = clamp((now - start) / duration, 0, 1);
          var eased = 1 - Math.pow(1 - t, 3);
          el.textContent = (target * eased).toFixed(decimals) + suffix;
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            el.textContent = target.toFixed(decimals) + suffix;
          }
        }
        requestAnimationFrame(step);
      });
    }, { threshold: 0.35 });
    counters.forEach(function (el) { countIO.observe(el); });
  }

  /* Reviews carousel */
  var revCards = qsa('[data-rev-card]');
  var revCounter = qs('#rev-counter');
  var revPrev = qs('#rev-prev');
  var revNext = qs('#rev-next');
  if (revCards.length) {
    var revIndex = 0;
    function setReview(nextIdx) {
      revIndex = (nextIdx + revCards.length) % revCards.length;
      revCards.forEach(function (card, i) { card.hidden = i !== revIndex; });
      if (revCounter) {
        revCounter.textContent = (revIndex + 1) + ' / ' + revCards.length;
      }
    }
    if (revPrev) revPrev.addEventListener('click', function () { setReview(revIndex - 1); });
    if (revNext) revNext.addEventListener('click', function () { setReview(revIndex + 1); });
    setReview(0);
  }

  /* Smooth FAQ accordion */
  qsa('.faq-trigger').forEach(function (trigger) {
    trigger.addEventListener('click', function () {
      var panelId = trigger.getAttribute('aria-controls');
      var panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) return;
      var nextOpen = trigger.getAttribute('aria-expanded') !== 'true';
      trigger.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      panel.setAttribute('data-open', nextOpen ? 'true' : 'false');
    });
  });

  /* Working bag dialog with persistent quantity */
  var bagDialog = qs('#bag-dialog');
  var bagClose = qs('#bag-close');
  var bagItem = qs('#bag-item');
  var bagTotal = qs('#bag-total');
  var qtyOut = qs('#qty-out');
  var qtyDec = qs('#qty-dec');
  var qtyInc = qs('#qty-inc');
  var bagLabel = qs('[data-bag-label]');
  var bagLabelShort = qs('[data-bag-label-short]');
  var quantity = 0;

  function renderBag() {
    if (bagLabel) bagLabel.textContent = 'Open bag (' + quantity + ')';
    if (bagLabelShort) bagLabelShort.textContent = 'Bag (' + quantity + ')';
    if (qtyOut) qtyOut.textContent = String(quantity);
    if (bagItem) bagItem.hidden = quantity <= 0;
    if (bagTotal) {
      bagTotal.textContent = quantity > 0 ? 'Subtotal $' + (quantity * 38) : 'Your bag is empty.';
    }
  }

  function restoreBag() {
    try {
      quantity = Math.max(0, parseInt(localStorage.getItem('halo-quantity'), 10) || 0);
    } catch (e) {
      quantity = quantity || 0;
    }
    renderBag();
  }

  function adjustBag(delta) {
    quantity = Math.max(0, quantity + delta);
    try {
      localStorage.setItem('halo-quantity', String(quantity));
    } catch (e) {}
    renderBag();
    if (quantity === 0 && bagClose && bagDialog && bagDialog.open) {
      bagClose.focus();
    }
  }

  if (bagDialog) {
    qsa('[data-bag-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (mobileDrawer && mobileDrawer.classList.contains('is-open')) setDrawerOpen(false);
        bagDialog.showModal();
      });
    });
    if (bagClose) bagClose.addEventListener('click', function () { bagDialog.close(); });
    bagDialog.addEventListener('click', function (event) {
      if (event.target === bagDialog) bagDialog.close();
    });
    if (qtyDec) qtyDec.addEventListener('click', function () { adjustBag(-1); });
    if (qtyInc) qtyInc.addEventListener('click', function () { adjustBag(1); });
    qsa('[data-add-bag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (mobileDrawer && mobileDrawer.classList.contains('is-open')) setDrawerOpen(false);
        adjustBag(1);
        bagDialog.showModal();
      });
    });
    window.addEventListener('pageshow', restoreBag);
    window.addEventListener('storage', restoreBag);
    restoreBag();
  }

  /* 3D ceramic jar controller (optional WebGL enhancement with SVG fallback) */
  var jarStage = qs('#jar-stage');
  var jarCanvas = qs('#jar-canvas');
  var jar = null;
  var lastJarT = -1;

  function initJar() {
    if (!jarStage || !jarCanvas || !window.createHaloJar) return;
    try {
      jar = window.createHaloJar(jarCanvas);
      if (jar) {
        jarStage.classList.add('is-modeled');
        jar.resize();
        jar.draw(0.2);
        lastJarT = 0.2;
      }
    } catch (err) {
      jar = null;
      jarStage.classList.remove('is-modeled');
    }
    jarCanvas.addEventListener('webglcontextlost', function () {
      jar = null;
      jarStage.classList.remove('is-modeled');
    });
  }

  /* Single unified requestAnimationFrame scroll loop
     All DOM geometry reads execute strictly before any DOM or canvas writes. */
  var heroSection = qs('#product');
  var heroMedia = qs('[data-hero-media]');
  var heroCopy = qs('[data-hero-copy]');
  var curtainEl = qs('[data-curtain]');
  var curtainImg = curtainEl ? qs('img', curtainEl) : null;
  var jarSection = qs('#formula');
  var beats = qsa('.jar-beat');
  var portalSection = qs('#hydration-scale');
  var portalSvgWrap = qs('[data-portal-svg]');
  var portalCopy = qs('[data-portal-copy]');
  var closingBg = qs('[data-closing-bg]');
  var footerInner = qs('[data-footer-inner]');

  var targetY = window.scrollY || 0;
  var smoothY = targetY;
  var prevScrollY = targetY;
  var rafId = 0;

  function resetScrollStyles() {
    if (heroMedia) { heroMedia.style.transform = ''; heroMedia.style.opacity = ''; }
    if (heroCopy) { heroCopy.style.transform = ''; heroCopy.style.opacity = ''; }
    if (curtainEl) curtainEl.style.removeProperty('--curtain-inset');
    if (curtainImg) {
      curtainImg.style.removeProperty('--texture-shift');
      curtainImg.style.removeProperty('--texture-scale');
    }
    if (portalSvgWrap) {
      portalSvgWrap.style.removeProperty('--portal-scale');
      portalSvgWrap.style.removeProperty('--portal-opacity');
    }
    if (portalCopy) {
      portalCopy.style.removeProperty('--portal-copy-opacity');
      portalCopy.style.removeProperty('--portal-copy-y');
    }
    if (closingBg) closingBg.style.removeProperty('--closing-shift');
    if (footerInner) footerInner.style.removeProperty('--footer-shift');
    beats.forEach(function (b) { b.classList.add('is-active'); });
  }

  function readLayout() {
    var vh = window.innerHeight || 900;
    var vw = window.innerWidth || 1440;
    return {
      vh: vh,
      vw: vw,
      rawY: window.scrollY || 0,
      heroRect: heroSection ? heroSection.getBoundingClientRect() : null,
      curtainRect: curtainEl ? curtainEl.getBoundingClientRect() : null,
      jarRect: jarSection ? jarSection.getBoundingClientRect() : null,
      beatRects: beats.map(function (b) { return b.getBoundingClientRect(); }),
      portalRect: portalSection ? portalSection.getBoundingClientRect() : null,
      closingRect: closingBg && closingBg.parentElement ? closingBg.parentElement.getBoundingClientRect() : null,
      footerRect: footerInner && footerInner.parentElement ? footerInner.parentElement.getBoundingClientRect() : null
    };
  }

  function applyFrame(m) {
    /* Header scroll-morph state */
    if (header) {
      var scrolled = m.rawY > 40;
      header.classList.toggle('is-scrolled', scrolled);
      var drawerOpen = mobileDrawer && mobileDrawer.classList.contains('is-open');
      if (!drawerOpen && m.rawY > 180 && m.rawY > prevScrollY + 4) {
        header.classList.add('is-hidden');
      } else if (m.rawY < prevScrollY - 4 || m.rawY <= 120) {
        header.classList.remove('is-hidden');
      }
      prevScrollY = m.rawY;
    }

    if (isMotionPaused()) {
      resetScrollStyles();
      return;
    }

    var dampDelta = smoothY - targetY;

    /* Hero gentle scroll-out parallax and fade */
    if (m.heroRect && heroMedia && heroCopy) {
      var heroProgress = clamp((-m.heroRect.top) / Math.max(1, m.heroRect.height), 0, 1);
      heroMedia.style.transform = 'translate3d(0, ' + (heroProgress * 32).toFixed(2) + 'px, 0)';
      heroMedia.style.opacity = String((1 - heroProgress * 0.25).toFixed(3));
      heroCopy.style.transform = 'translate3d(0, ' + (heroProgress * 22).toFixed(2) + 'px, 0)';
      heroCopy.style.opacity = String((1 - heroProgress * 0.35).toFixed(3));
    }

    /* Expanding texture curtain */
    if (m.curtainRect && curtainEl && curtainImg) {
      var cProgress = clamp((m.vh - m.curtainRect.top) / Math.max(1, m.vh * 0.85), 0, 1);
      curtainEl.style.setProperty('--curtain-inset', (1 - cProgress).toFixed(4));
      var shift = (clamp((m.vh - m.curtainRect.top) / (m.vh + m.curtainRect.height), 0, 1) - 0.5) * -64 + dampDelta * 0.04;
      curtainImg.style.setProperty('--texture-shift', shift.toFixed(2) + 'px');
      curtainImg.style.setProperty('--texture-scale', (1.06 - cProgress * 0.06).toFixed(4));
    }

    /* Sticky 3D jar scrub + numbered beat focus */
    if (m.jarRect) {
      var jarSpan = Math.max(1, m.jarRect.height - m.vh);
      var jarProgress = clamp((-m.jarRect.top) / jarSpan, 0, 1);
      var jarT = jarProgress * 1.95;
      if (jar && Math.abs(jarT - lastJarT) > 0.002) {
        lastJarT = jarT;
        jar.draw(jarT);
      }
      var mid = m.vh * 0.5;
      var activeIdx = 0;
      var bestDist = Infinity;
      for (var i = 0; i < m.beatRects.length; i++) {
        var r = m.beatRects[i];
        var center = r.top + r.height * 0.5;
        var dist = Math.abs(center - mid);
        if (dist < bestDist) {
          bestDist = dist;
          activeIdx = i;
        }
      }
      for (var j = 0; j < beats.length; j++) {
        beats[j].classList.toggle('is-active', j === activeIdx);
      }
    }

    /* Pinned 72h portal zoom */
    if (m.portalRect && portalSvgWrap && portalCopy && m.vw >= 900) {
      var pSpan = Math.max(1, m.portalRect.height - m.vh);
      var pProg = clamp((-m.portalRect.top) / pSpan, 0, 1);
      var scale = 0.9 + pProg * 0.45;
      portalSvgWrap.style.setProperty('--portal-scale', scale.toFixed(4));
      portalSvgWrap.style.setProperty('--portal-opacity', String((1 - clamp((pProg - 0.55) * 1.6, 0, 0.5)).toFixed(3)));
      var copyReveal = clamp((pProg - 0.1) / 0.45, 0, 1);
      portalCopy.style.setProperty('--portal-copy-opacity', String((0.35 + copyReveal * 0.65).toFixed(3)));
      portalCopy.style.setProperty('--portal-copy-y', ((1 - copyReveal) * 20).toFixed(2) + 'px');
    }

    /* Closing CTA chiaroscuro parallax */
    if (m.closingRect && closingBg) {
      var clProg = clamp((m.vh - m.closingRect.top) / (m.vh + m.closingRect.height), 0, 1);
      var clShift = (clProg - 0.5) * 72;
      closingBg.style.setProperty('--closing-shift', clShift.toFixed(2) + 'px');
    }

    /* Footer subtle parallax settle */
    if (m.footerRect && footerInner) {
      var fProg = clamp((m.vh - m.footerRect.top) / Math.max(1, m.vh * 0.9), 0, 1);
      var fShift = (1 - fProg) * -36;
      footerInner.style.setProperty('--footer-shift', fShift.toFixed(2) + 'px');
    }
  }

  function tick() {
    rafId = 0;
    targetY = window.scrollY || 0;
    smoothY += (targetY - smoothY) * 0.14;
    var metrics = readLayout();
    applyFrame(metrics);
    if (!isMotionPaused() && Math.abs(targetY - smoothY) > 0.35) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function wakeScrollLoop() {
    if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  }

  var resizeTimer = 0;
  window.addEventListener('scroll', wakeScrollLoop, { passive: true });
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (jar) jar.resize();
      wakeScrollLoop();
    }, 120);
  });

  initJar();
  wakeScrollLoop();
})();
