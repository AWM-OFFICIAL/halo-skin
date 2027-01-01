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
      } else {
        btn.setAttribute('aria-label', paused ? 'Resume motion' : 'Pause motion');
      }
      var rectA = qs('.motion-icon-pause-a', btn);
      var rectB = qs('.motion-icon-pause-b', btn);
      if (rectA && rectB) {
        rectA.setAttribute('width', paused ? '8.5' : '3');
        rectA.setAttribute('x', paused ? '3.75' : '3.5');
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

  /* Smooth anchor navigation handled in JS so native scroll-scrubbing stays 1:1 */
  qsa('a[href^="#"]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      var href = link.getAttribute('href');
      if (!href || href === '#') return;
      var target = document.getElementById(href.slice(1));
      if (!target) return;
      event.preventDefault();
      var headerOffset = header ? header.offsetHeight : 0;
      var top = href === '#top' ? 0 : Math.max(0, target.getBoundingClientRect().top + window.scrollY - (headerOffset > 0 ? 12 : 0));
      window.scrollTo({ top: top, behavior: isMotionPaused() ? 'auto' : 'smooth' });
      if (history.replaceState) {
        history.replaceState(null, '', href);
      }
    });
  });

  /* Word-by-word masked split reveal for [data-split] headings */
  function initSplitHeadings() {
    var headings = qsa('[data-split]');
    if (!headings.length) return;

    function splitNode(node, state) {
      if (node.nodeType === 3) {
        var parts = node.textContent.split(/(\s+)/);
        var frag = document.createDocumentFragment();
        parts.forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(part));
          } else {
            var mask = document.createElement('span');
            mask.className = 'word-mask';
            mask.setAttribute('aria-hidden', 'true');
            var inner = document.createElement('span');
            inner.className = 'word-inner';
            inner.style.setProperty('--wi', String(state.index++));
            inner.textContent = part;
            mask.appendChild(inner);
            frag.appendChild(mask);
          }
        });
        return frag;
      }
      if (node.nodeType === 1) {
        var clone = node.cloneNode(false);
        Array.prototype.slice.call(node.childNodes).forEach(function (child) {
          clone.appendChild(splitNode(child, state));
        });
        return clone;
      }
      return node.cloneNode(true);
    }

    headings.forEach(function (el) {
      var label = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!label) return;
      el.setAttribute('aria-label', label);
      var state = { index: 0 };
      var children = Array.prototype.slice.call(el.childNodes);
      el.innerHTML = '';
      children.forEach(function (child) {
        el.appendChild(splitNode(child, state));
      });
      el.classList.add('js-split-ready');
    });

    if ('IntersectionObserver' in window) {
      var splitIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            splitIO.unobserve(entry.target);
          }
        });
      }, { threshold: 0.2 });
      headings.forEach(function (el) { splitIO.observe(el); });
    } else {
      headings.forEach(function (el) { el.classList.add('is-revealed'); });
    }
  }

  initSplitHeadings();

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

  /* Dual-layer clip-path ingredient carousel with vertical sliding odometer */
  var ingImages = qsa('[data-ing-img]');
  var ingPanels = qsa('[data-ing-panel]');
  var ingTabs = qsa('[data-ing-tab]');
  var ingCounter = qs('#ing-counter');
  var ingReel = qs('#ing-reel');
  var ingPrev = qs('#ing-prev');
  var ingNext = qs('#ing-next');

  if (ingImages.length && ingPanels.length) {
    var ingIndex = 0;
    var exitTimer = 0;
    function setIngredient(nextIdx) {
      var resolved = (nextIdx + ingPanels.length) % ingPanels.length;
      if (resolved === ingIndex && exitTimer === 0) return;
      var prevIndex = ingIndex;
      ingIndex = resolved;

      if (ingReel) {
        ingReel.style.setProperty('--ing-idx', String(ingIndex));
      }
      if (ingCounter) {
        ingCounter.setAttribute('aria-label', 'Ingredient ' + (ingIndex + 1) + ' of ' + ingPanels.length);
      }
      ingPanels.forEach(function (panel, i) {
        panel.hidden = i !== ingIndex;
      });
      ingTabs.forEach(function (tab, i) {
        tab.setAttribute('aria-pressed', i === ingIndex ? 'true' : 'false');
      });

      clearTimeout(exitTimer);
      ingImages.forEach(function (img, i) {
        img.classList.remove('is-entering', 'is-exiting', 'is-active');
        if (i === prevIndex && prevIndex !== ingIndex && !isMotionPaused()) {
          img.classList.add('is-exiting');
        }
        if (i === ingIndex) {
          img.classList.add('is-active');
          if (!isMotionPaused() && prevIndex !== ingIndex) {
            void img.offsetWidth;
            img.classList.add('is-entering');
          }
        }
      });
      if (!isMotionPaused() && prevIndex !== ingIndex) {
        exitTimer = setTimeout(function () {
          ingImages.forEach(function (img) { img.classList.remove('is-exiting'); });
          exitTimer = 0;
        }, 680);
      }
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
        jar.draw(0.15);
        lastJarT = 0.15;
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

  /* Hero interactive Formula Lens */
  var lensButtons = qsa('[data-lens-idx]');
  var lensNote = qs('#hero-lens-note');
  var heroStage = qs('[data-hero-stage]');
  var lensData = [
    { note: 'Barrier lipids matched to skin\'s natural ratio.', scale: '1', rot: '0deg' },
    { note: 'Calms visible redness within the first hour.', scale: '1.035', rot: '9deg' },
    { note: 'Breathable seal that layers under daily SPF.', scale: '1.06', rot: '-10deg' }
  ];
  if (lensButtons.length && lensNote && heroStage) {
    lensButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = clamp(parseInt(btn.getAttribute('data-lens-idx'), 10) || 0, 0, lensData.length - 1);
        lensButtons.forEach(function (b, i) {
          b.setAttribute('aria-pressed', i === idx ? 'true' : 'false');
        });
        lensNote.textContent = lensData[idx].note;
        if (!isMotionPaused()) {
          heroStage.style.setProperty('--lens-scale', lensData[idx].scale);
          heroStage.style.setProperty('--arc-rot', lensData[idx].rot);
        }
      });
    });
  }

  /* Single unified requestAnimationFrame scroll loop
     All DOM geometry reads execute strictly before any DOM or canvas writes. */
  var heroSection = qs('#product');
  var heroEditorial = qs('[data-hero-editorial]');
  var textureSection = qs('#texture');
  var curtainEl = qs('[data-curtain]');
  var curtainImg = curtainEl ? qs('img', curtainEl) : null;
  var formulaRunway = qs('[data-formula-runway]');
  var beats = qsa('[data-beat]');
  var benefits = qsa('[data-benefit]');
  var portalSection = qs('#hydration-scale');
  var portalSvgWrap = qs('[data-portal-svg]');
  var portalCopy = qs('[data-portal-copy]');
  var closingBg = qs('[data-closing-bg]');
  var footerInner = qs('[data-footer-inner]');

  var targetY = window.scrollY || 0;
  var smoothY = targetY;
  var targetPx = 0;
  var targetPy = 0;
  var smoothPx = 0;
  var smoothPy = 0;
  var prevScrollY = targetY;
  var rafId = 0;

  if (heroStage) {
    heroStage.addEventListener('pointermove', function (event) {
      if (isMotionPaused() || window.innerWidth < 1024) return;
      var rect = heroStage.getBoundingClientRect();
      var nx = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
      var ny = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
      targetPx = clamp(nx * -20, -10, 10);
      targetPy = clamp(ny * -16, -8, 8);
      wakeScrollLoop();
    });
    heroStage.addEventListener('pointerleave', function () {
      targetPx = 0;
      targetPy = 0;
      wakeScrollLoop();
    });
  }

  function resetScrollStyles() {
    if (heroEditorial) {
      heroEditorial.style.removeProperty('--hero-editorial-y');
      heroEditorial.style.removeProperty('--hero-editorial-op');
    }
    if (heroStage) {
      heroStage.style.removeProperty('--hero-px');
      heroStage.style.removeProperty('--hero-py');
      heroStage.style.removeProperty('--hero-scroll-y');
      heroStage.style.removeProperty('--hero-scroll-scale');
      heroStage.style.removeProperty('--lens-scale');
      heroStage.style.removeProperty('--arc-rot');
    }
    if (curtainEl) curtainEl.style.removeProperty('--curtain-inset');
    if (textureSection) textureSection.style.removeProperty('--curtain-progress');
    if (curtainImg) {
      curtainImg.style.removeProperty('--texture-shift');
      curtainImg.style.removeProperty('--texture-scale');
    }
    beats.forEach(function (b) {
      b.style.removeProperty('--beat-opacity');
      b.style.removeProperty('--beat-y');
    });
    benefits.forEach(function (b) {
      b.style.removeProperty('--benefit-opacity');
      b.style.removeProperty('--benefit-y');
    });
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
      runwayRect: formulaRunway ? formulaRunway.getBoundingClientRect() : null,
      beatRects: beats.map(function (b) { return b.getBoundingClientRect(); }),
      benefitRects: benefits.map(function (b) { return b.getBoundingClientRect(); }),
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

    /* Section 1: Hero scroll-out handoff and damped pointer depth */
    if (m.heroRect && m.vw >= 1024) {
      var hProg = clamp((-m.heroRect.top) / Math.max(1, m.heroRect.height), 0, 1);
      if (heroEditorial) {
        heroEditorial.style.setProperty('--hero-editorial-y', (hProg * 36).toFixed(2) + 'px');
        heroEditorial.style.setProperty('--hero-editorial-op', (1 - hProg * 0.45).toFixed(3));
      }
      if (heroStage) {
        heroStage.style.setProperty('--hero-px', smoothPx.toFixed(2) + 'px');
        heroStage.style.setProperty('--hero-py', smoothPy.toFixed(2) + 'px');
        heroStage.style.setProperty('--hero-scroll-y', (hProg * 44).toFixed(2) + 'px');
        heroStage.style.setProperty('--hero-scroll-scale', (1 + hProg * 0.05).toFixed(4));
      }
    }

    /* Section 2: 100svh expanding curtain with deep parallax and ring progress */
    if (m.curtainRect && curtainEl && curtainImg) {
      var cOpen = clamp((m.vh - m.curtainRect.top) / Math.max(1, m.vh * 0.78), 0, 1);
      var cTravel = clamp((m.vh - m.curtainRect.top) / Math.max(1, m.vh + m.curtainRect.height), 0, 1);
      var maxShift = m.curtainRect.height * 0.14;
      var shift = (cTravel * 2 - 1) * -maxShift + dampDelta * 0.03;
      curtainEl.style.setProperty('--curtain-inset', (1 - cOpen).toFixed(4));
      curtainImg.style.setProperty('--texture-shift', shift.toFixed(2) + 'px');
      curtainImg.style.setProperty('--texture-scale', (1.06 - cOpen * 0.06).toFixed(4));
      if (textureSection) {
        textureSection.style.setProperty('--curtain-progress', cTravel.toFixed(4));
      }
    }

    /* Section 3A: Sticky 3D jar scrub + continuous rAF bell-curve beat opacity */
    if (m.runwayRect) {
      var rSpan = Math.max(1, m.runwayRect.height - m.vh);
      var rProg = clamp((-m.runwayRect.top) / rSpan, 0, 1);
      var jarT = rProg * 1.95;
      if (jar && Math.abs(jarT - lastJarT) > 0.002) {
        lastJarT = jarT;
        jar.draw(jarT);
      }
      if (m.vw >= 900) {
        var mid = m.vh * 0.5;
        for (var i = 0; i < beats.length; i++) {
          var br = m.beatRects[i];
          var bCenter = br.top + br.height * 0.5;
          var distRatio = clamp(Math.abs(bCenter - mid) / (m.vh * 0.55), 0, 1);
          var op = 1 - Math.pow(distRatio, 1.45) * 0.86;
          var by = ((bCenter - mid) / m.vh) * 28;
          beats[i].style.setProperty('--beat-opacity', op.toFixed(3));
          beats[i].style.setProperty('--beat-y', by.toFixed(2) + 'px');
        }
      }
    }

    /* Section 3B: Fog-masked centered italic focus band */
    if (benefits.length && m.vw >= 900) {
      var bMid = m.vh * 0.5;
      for (var k = 0; k < benefits.length; k++) {
        var fr = m.benefitRects[k];
        var fCenter = fr.top + fr.height * 0.5;
        var fDist = clamp(Math.abs(fCenter - bMid) / (m.vh * 0.48), 0, 1);
        var fOp = 1 - Math.pow(fDist, 1.6) * 0.9;
        var fy = ((fCenter - bMid) / m.vh) * 20;
        benefits[k].style.setProperty('--benefit-opacity', fOp.toFixed(3));
        benefits[k].style.setProperty('--benefit-y', fy.toFixed(2) + 'px');
      }
    }

    /* Section 6: Two-act pinned 72h portal zoom */
    if (m.portalRect && portalSvgWrap && portalCopy && m.vw >= 900) {
      var pSpan = Math.max(1, m.portalRect.height - m.vh);
      var pProg = clamp((-m.portalRect.top) / pSpan, 0, 1);
      var zoomProg = clamp(pProg / 0.72, 0, 1);
      var easedZoom = zoomProg * zoomProg * 0.85 + zoomProg * 0.15;
      var scale = 0.88 + easedZoom * 4.4;
      var svgOp = 1 - clamp((pProg - 0.48) / 0.24, 0, 1);
      var copyProg = clamp((pProg - 0.62) / 0.28, 0, 1);
      portalSvgWrap.style.setProperty('--portal-scale', scale.toFixed(4));
      portalSvgWrap.style.setProperty('--portal-opacity', svgOp.toFixed(3));
      portalCopy.style.setProperty('--portal-copy-opacity', copyProg.toFixed(3));
      portalCopy.style.setProperty('--portal-copy-y', ((1 - copyProg) * 28).toFixed(2) + 'px');
    }

    /* Section 10: Active chiaroscuro vertical parallax */
    if (m.closingRect && closingBg) {
      var clProg = clamp((m.vh - m.closingRect.top) / Math.max(1, m.vh + m.closingRect.height), 0, 1);
      var clShift = (clProg * 2 - 1) * 110;
      closingBg.style.setProperty('--closing-shift', clShift.toFixed(2) + 'px');
    }

    /* Section 11: Footer parallax settle */
    if (m.footerRect && footerInner && m.vw >= 900) {
      var fProg = clamp((m.vh - m.footerRect.top) / Math.max(1, m.vh * 0.9), 0, 1);
      var fShift = (1 - fProg) * -64;
      footerInner.style.setProperty('--footer-shift', fShift.toFixed(2) + 'px');
    }
  }

  function tick() {
    rafId = 0;
    targetY = window.scrollY || 0;
    smoothY += (targetY - smoothY) * 0.14;
    smoothPx += (targetPx - smoothPx) * 0.1;
    smoothPy += (targetPy - smoothPy) * 0.1;
    var metrics = readLayout();
    applyFrame(metrics);
    var movingScroll = Math.abs(targetY - smoothY) > 0.35;
    var movingPointer = Math.abs(targetPx - smoothPx) > 0.1 || Math.abs(targetPy - smoothPy) > 0.1;
    if (!isMotionPaused() && (movingScroll || movingPointer)) {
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
