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

  /* Study notes popover and methodology deep-links */
  var studyToggle = qs('#study-toggle');
  var studyPopover = qs('#study-popover');
  function setStudyOpen(open) {
    if (!studyToggle || !studyPopover) return;
    studyToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    studyPopover.hidden = !open;
  }
  if (studyToggle && studyPopover) {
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
  qsa('[data-open-study]').forEach(function (link) {
    link.addEventListener('click', function () {
      setStudyOpen(true);
    });
  });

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

  /* Smooth FAQ accordion (auto-opens targeted FAQ item from URL hash) */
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
  if (window.location && window.location.hash) {
    var hashItem = document.getElementById(window.location.hash.slice(1));
    if (hashItem && hashItem.classList.contains('faq-item')) {
      var hashTrigger = qs('.faq-trigger', hashItem);
      var hashPanel = qs('.faq-panel', hashItem);
      if (hashTrigger && hashPanel) {
        hashTrigger.setAttribute('aria-expanded', 'true');
        hashPanel.setAttribute('data-open', 'true');
      }
    }
  }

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

  /* Hero 3-act interactive dark-room lipid & moisture canvas */
  var heroSection = qs('#product');
  var heroViewport = qs('[data-hero-viewport]');
  var heroCanvas = qs('#hero-canvas');
  var heroTitleItems = qsa('[data-hero-title]');
  var heroNoteItems = qsa('[data-hero-note]');
  var heroRailItems = qsa('[data-hero-act]');
  var heroProgSegs = qsa('[data-hero-prog]');
  var heroPrevBtn = qs('#hero-prev');
  var heroNextBtn = qs('#hero-next');
  var heroNextLabel = qs('#hero-next-label');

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

  var heroCtx = heroCanvas ? heroCanvas.getContext('2d') : null;
  var heroW = 0;
  var heroH = 0;
  var heroDpr = 1;
  var heroManualAct = 0;
  var heroTargetS = 0;
  var heroSmoothS = 0;
  var heroActiveAct = -1;
  var heroTime = 0;
  var heroSprites = [];
  var heroParticles = [];
  var orbX = 0.75;
  var orbY = 0.50;
  var orbVx = 0;
  var orbVy = 0;
  var ptrNormX = 0.75;
  var ptrNormY = 0.50;
  var ptrActive = false;

  var heroNextNames = ['Next: Barrier', 'Next: Seal', 'Explore texture'];
  var heroBgStops = [
    [7, 10, 15],
    [10, 16, 19],
    [5, 7, 9]
  ];

  function buildDropletSprite(kind) {
    var sz = 128;
    var c = document.createElement('canvas');
    c.width = sz;
    c.height = sz;
    var g = c.getContext('2d');
    var cx = sz * 0.5;
    var r = sz * 0.46;

    /* Base refractive body */
    var base = g.createRadialGradient(cx - r * 0.24, cx - r * 0.24, r * 0.08, cx, cx, r);
    if (kind === 0) {
      base.addColorStop(0, 'rgba(255, 240, 210, 0.92)');
      base.addColorStop(0.35, 'rgba(209, 174, 118, 0.48)');
      base.addColorStop(0.76, 'rgba(64, 48, 30, 0.42)');
      base.addColorStop(1, 'rgba(224, 190, 123, 0.72)');
    } else if (kind === 1) {
      base.addColorStop(0, 'rgba(232, 246, 255, 0.9)');
      base.addColorStop(0.38, 'rgba(132, 174, 218, 0.45)');
      base.addColorStop(0.78, 'rgba(22, 34, 52, 0.52)');
      base.addColorStop(1, 'rgba(176, 214, 248, 0.68)');
    } else {
      base.addColorStop(0, 'rgba(182, 198, 218, 0.56)');
      base.addColorStop(0.45, 'rgba(42, 54, 72, 0.52)');
      base.addColorStop(0.84, 'rgba(12, 16, 24, 0.72)');
      base.addColorStop(1, 'rgba(164, 188, 216, 0.36)');
    }
    g.fillStyle = base;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.fill();

    /* Crisp upper-left specular highlight */
    var spec = g.createRadialGradient(cx - r * 0.34, cx - r * 0.36, 0, cx - r * 0.34, cx - r * 0.36, r * 0.42);
    spec.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    spec.addColorStop(0.35, 'rgba(255, 255, 255, 0.35)');
    spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = spec;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.fill();

    /* Bottom internal bounce rim */
    var bounce = g.createRadialGradient(cx + r * 0.25, cx + r * 0.38, 0, cx + r * 0.25, cx + r * 0.38, r * 0.48);
    bounce.addColorStop(0, kind === 0 ? 'rgba(248, 218, 162, 0.52)' : 'rgba(170, 214, 255, 0.46)');
    bounce.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = bounce;
    g.beginPath();
    g.arc(cx, cx, r, 0, Math.PI * 2);
    g.fill();

    return c;
  }

  function initHeroCanvas() {
    if (!heroCanvas || !heroCtx || !heroViewport) return;
    heroSprites = [buildDropletSprite(0), buildDropletSprite(1), buildDropletSprite(2)];
    var count = window.innerWidth < 1024 ? 42 : 72;
    heroParticles = [];
    var golden = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < count; i++) {
      var u = (i + 0.5) / count;
      var phi = Math.acos(1 - 2 * u);
      var theta = golden * i;
      var rCore = 0.16 + (i % 6) * 0.011;
      heroParticles.push({
        fx: (Math.sin(i * 12.9898) * 0.5 + Math.cos(i * 4.13) * 0.5) * 0.42,
        fy: (Math.sin(i * 7.21) * 0.5 + Math.cos(i * 3.17) * 0.5) * 0.34,
        fz: Math.sin(i * 19.31) * 0.55,
        cx: Math.sin(phi) * Math.cos(theta) * rCore,
        cy: Math.cos(phi) * rCore,
        cz: Math.sin(phi) * Math.sin(theta) * rCore,
        size: 0.42 + ((i * 37) % 100) / 100 * 0.85,
        kind: i % 5 === 0 ? 0 : (i % 3 === 0 ? 2 : 1),
        phase: (i * 1.618) % (Math.PI * 2)
      });
    }
    sizeHeroCanvas();
  }

  function sizeHeroCanvas() {
    if (!heroCanvas || !heroViewport || !heroCtx) return;
    var rect = heroViewport.getBoundingClientRect();
    heroW = Math.max(1, Math.round(rect.width));
    heroH = Math.max(1, Math.round(rect.height));
    heroDpr = Math.min(window.devicePixelRatio || 1, 2);
    heroCanvas.width = Math.round(heroW * heroDpr);
    heroCanvas.height = Math.round(heroH * heroDpr);
    heroCtx.setTransform(heroDpr, 0, 0, heroDpr, 0, 0);
  }

  function setHeroActUI(act) {
    if (act === heroActiveAct) return;
    heroActiveAct = act;
    heroTitleItems.forEach(function (el, i) {
      el.classList.toggle('is-active', i === act);
      el.classList.toggle('is-past', i < act);
      if (i === 0) {
        el.removeAttribute('aria-hidden');
      } else {
        el.setAttribute('aria-hidden', i === act ? 'false' : 'true');
      }
    });
    heroNoteItems.forEach(function (el, i) {
      el.classList.toggle('is-active', i === act);
      el.setAttribute('aria-hidden', i === act ? 'false' : 'true');
    });
    heroRailItems.forEach(function (el, i) {
      el.classList.toggle('is-active', i === act);
      el.setAttribute('aria-pressed', i === act ? 'true' : 'false');
    });
    heroProgSegs.forEach(function (el, i) {
      el.classList.toggle('is-active', i === act);
      el.classList.toggle('is-done', i < act);
    });
    if (heroPrevBtn) {
      heroPrevBtn.disabled = act === 0;
    }
    if (heroNextLabel) {
      heroNextLabel.textContent = heroNextNames[act] || 'Explore texture';
    }
  }

  function jumpToHeroAct(act) {
    var clamped = clamp(act, 0, 2);
    heroManualAct = clamped;
    heroTargetS = clamped;
    setHeroActUI(clamped);
    wakeScrollLoop();
  }

  heroRailItems.forEach(function (btn) {
    btn.addEventListener('click', function () {
      jumpToHeroAct(parseInt(btn.getAttribute('data-hero-act'), 10) || 0);
    });
  });
  if (heroPrevBtn) {
    heroPrevBtn.addEventListener('click', function () { jumpToHeroAct(heroManualAct - 1); });
  }
  if (heroNextBtn) {
    heroNextBtn.addEventListener('click', function () {
      if (heroManualAct < 2) {
        jumpToHeroAct(heroManualAct + 1);
      } else if (textureSection) {
        window.scrollTo({
          top: textureSection.getBoundingClientRect().top + window.scrollY,
          behavior: isMotionPaused() ? 'auto' : 'smooth'
        });
      }
    });
  }

  if (heroViewport) {
    heroViewport.addEventListener('pointermove', function (event) {
      if (isMotionPaused() || window.innerWidth < 1024) return;
      var rect = heroViewport.getBoundingClientRect();
      ptrNormX = clamp((event.clientX - rect.left) / Math.max(1, rect.width), 0.60, 0.88);
      ptrNormY = clamp((event.clientY - rect.top) / Math.max(1, rect.height), 0.24, 0.72);
      ptrActive = true;
      wakeScrollLoop();
    });
    heroViewport.addEventListener('pointerleave', function () {
      ptrActive = false;
    });
  }

  function renderHeroCanvas(S, t) {
    if (!heroCtx || !heroW || !heroH || !heroSprites.length) return;
    var ctx = heroCtx;
    ctx.clearRect(0, 0, heroW, heroH);

    var isMobile = heroW < 1024;
    var centerX = isMobile ? heroW * 0.52 : heroW * 0.75;
    var centerY = isMobile ? heroH * 0.74 : heroH * 0.50;
    var safeLeft = isMobile ? 0 : heroW * 0.52;
    var safeTop = isMobile ? heroH * 0.52 : 0;
    var unit = Math.min(heroW, heroH);

    /* Act blending weights */
    var coreW = clamp(1 - Math.abs(S - 1), 0, 1);
    var smoothCore = coreW * coreW * (3 - 2 * coreW);
    var sealW = clamp((S - 1) / 1, 0, 1);
    var smoothSeal = sealW * sealW * (3 - 2 * sealW);
    var flockW = 1 - clamp(S, 0, 1);
    var smoothFlock = flockW * flockW * (3 - 2 * flockW);

    /* Calm spring-damped luminous orb inside right safe zone */
    var aimX = ptrActive && !isMobile ? ptrNormX : (centerX / heroW) + Math.sin(t * 0.22) * 0.025;
    var aimY = ptrActive && !isMobile ? ptrNormY : (centerY / heroH) + Math.cos(t * 0.18) * 0.02;
    orbVx = (orbVx + (aimX - orbX) * 0.018) * 0.86;
    orbVy = (orbVy + (aimY - orbY) * 0.018) * 0.86;
    orbX += orbVx;
    orbY += orbVy;

    var ox = Math.max(safeLeft + unit * 0.08, orbX * heroW);
    var oy = Math.max(safeTop + unit * 0.06, orbY * heroH);
    var horizonY = isMobile ? heroH * 0.88 : heroH * 0.76;

    /* Horizon atmospheric sheen */
    var hGrad = ctx.createRadialGradient(centerX, horizonY, 0, centerX, horizonY, unit * 0.55);
    hGrad.addColorStop(0, 'rgba(136, 174, 214, ' + (0.12 * (1 - smoothSeal * 0.55)).toFixed(3) + ')');
    hGrad.addColorStop(0.55, 'rgba(30, 44, 66, 0.06)');
    hGrad.addColorStop(1, 'rgba(7, 10, 15, 0)');
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, heroW, heroH);

    /* Primary ambient light orb behind particles */
    var orbRad = unit * (0.24 + smoothCore * 0.06);
    var oGrad = ctx.createRadialGradient(ox, oy, 0, ox, oy, orbRad);
    oGrad.addColorStop(0, 'rgba(255, 252, 244, ' + (0.72 * (1 - smoothSeal * 0.7)).toFixed(3) + ')');
    oGrad.addColorStop(0.2, 'rgba(182, 216, 255, ' + (0.38 * (1 - smoothSeal * 0.6)).toFixed(3) + ')');
    oGrad.addColorStop(0.48, 'rgba(224, 190, 123, ' + (0.15 * (smoothCore + 0.4)).toFixed(3) + ')');
    oGrad.addColorStop(1, 'rgba(7, 10, 15, 0)');
    ctx.fillStyle = oGrad;
    ctx.beginPath();
    ctx.arc(ox, oy, orbRad, 0, Math.PI * 2);
    ctx.fill();

    /* Mirrored water reflection of the light orb (strongest in Act 0) */
    if (smoothFlock > 0.05) {
      var refY = horizonY + (horizonY - oy) * 0.36;
      var refGrad = ctx.createRadialGradient(ox, refY, 0, ox, refY, unit * 0.14);
      refGrad.addColorStop(0, 'rgba(210, 232, 255, ' + (0.28 * smoothFlock).toFixed(3) + ')');
      refGrad.addColorStop(0.45, 'rgba(148, 184, 224, ' + (0.09 * smoothFlock).toFixed(3) + ')');
      refGrad.addColorStop(1, 'rgba(7, 10, 15, 0)');
      ctx.save();
      ctx.translate(ox, refY);
      ctx.scale(1.5, 0.42);
      ctx.translate(-ox, -refY);
      ctx.fillStyle = refGrad;
      ctx.beginPath();
      ctx.arc(ox, refY, unit * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    /* Act 0 & Act 1: Calm, safe-zone lipid and moisture spheres */
    var pAlpha = 1 - smoothSeal * 0.88;
    if (pAlpha > 0.02) {
      var rotY = t * 0.065 + (ptrNormX - 0.72) * 0.14;
      var cosR = Math.cos(rotY);
      var sinR = Math.sin(rotY);
      var drawList = [];

      for (var i = 0; i < heroParticles.length; i++) {
        var p = heroParticles[i];
        var driftX = p.fx + Math.sin(t * 0.18 + p.phase) * 0.018;
        var driftY = p.fy + Math.cos(t * 0.15 + p.phase) * 0.016;
        var driftZ = p.fz + Math.sin(t * 0.12 + p.phase * 1.3) * 0.02;

        var bx = driftX * (1 - smoothCore) + p.cx * smoothCore;
        var by = driftY * (1 - smoothCore) + p.cy * smoothCore;
        var bz = driftZ * (1 - smoothCore) + p.cz * smoothCore;

        var shrink = 1 - smoothSeal * 0.55;
        bx *= shrink;
        by *= shrink;
        bz *= shrink;

        var rx = bx * cosR - bz * sinR;
        var rz = bx * sinR + bz * cosR;
        var persp = 1.65 / (1.85 + rz);
        var sx = centerX + rx * unit * 0.56 * persp;
        var sy = centerY + by * unit * 0.54 * persp;
        var sr = p.size * unit * 0.021 * persp * (1 + smoothCore * 0.24);

        if (sr < 1 || sx - sr < safeLeft || sy - sr < safeTop || sx > heroW + sr || sy > heroH + sr) continue;
        drawList.push({ x: sx, y: sy, z: rz, r: sr, kind: p.kind });
      }

      drawList.sort(function (a, b) { return b.z - a.z; });
      for (var j = 0; j < drawList.length; j++) {
        var d = drawList[j];
        var depthFade = clamp(0.72 - d.z * 0.28, 0.2, 0.72);
        ctx.globalAlpha = depthFade * pAlpha;
        ctx.drawImage(heroSprites[d.kind], d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
      }
      ctx.globalAlpha = 1;
    }

    /* Act 2: Sculpted translucent liquid cushion and luminous floor caustics */
    if (smoothSeal > 0.04) {
      var blobX = centerX + (ptrNormX - 0.75) * 20;
      var blobY = centerY - unit * 0.03 + Math.sin(t * 0.32) * 4;
      var br = unit * (0.14 + smoothSeal * 0.065);

      /* Caustic horizon rings */
      var cY = horizonY + unit * 0.06;
      ctx.save();
      ctx.globalAlpha = smoothSeal * 0.55;
      for (var c = 0; c < 4; c++) {
        var phase = ((t * 0.18 + c * 0.25) % 1);
        var rxC = unit * (0.1 + phase * 0.34);
        var ryC = rxC * 0.22;
        ctx.strokeStyle = c % 2 === 0 ? 'rgba(182, 218, 255, ' + (0.65 * (1 - phase)).toFixed(3) + ')' : 'rgba(224, 190, 123, ' + (0.52 * (1 - phase)).toFixed(3) + ')';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(blobX, cY, rxC, ryC, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      /* Organic liquid contour */
      ctx.save();
      ctx.globalAlpha = smoothSeal;
      ctx.beginPath();
      var steps = 64;
      for (var s = 0; s <= steps; s++) {
        var ang = (s / steps) * Math.PI * 2;
        var wobble = 1 + 0.055 * Math.sin(ang * 3 + t * 0.85) + 0.032 * Math.cos(ang * 5 - t * 0.65);
        var px = blobX + Math.cos(ang) * br * wobble;
        var py = blobY + Math.sin(ang) * br * 0.92 * wobble;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      var bFill = ctx.createRadialGradient(blobX - br * 0.28, blobY - br * 0.32, br * 0.05, blobX, blobY, br * 1.15);
      bFill.addColorStop(0, 'rgba(202, 224, 248, 0.54)');
      bFill.addColorStop(0.28, 'rgba(42, 62, 92, 0.68)');
      bFill.addColorStop(0.72, 'rgba(12, 18, 28, 0.86)');
      bFill.addColorStop(1, 'rgba(182, 212, 242, 0.48)');
      ctx.fillStyle = bFill;
      ctx.fill();

      ctx.strokeStyle = 'rgba(224, 236, 250, 0.36)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      /* Soft champagne-white specular pools inside the cushion */
      var bSpec = ctx.createRadialGradient(blobX - br * 0.26, blobY - br * 0.3, 0, blobX - br * 0.26, blobY - br * 0.3, br * 0.55);
      bSpec.addColorStop(0, 'rgba(255, 252, 244, 0.82)');
      bSpec.addColorStop(0.32, 'rgba(196, 226, 255, 0.28)');
      bSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = bSpec;
      ctx.fill();
      ctx.restore();
    }
  }

  /* Single unified requestAnimationFrame scroll and hero canvas loop
     All DOM geometry reads execute strictly before any DOM or canvas writes. */
  var targetY = window.scrollY || 0;
  var smoothY = targetY;
  var prevScrollY = targetY;
  var rafId = 0;

  function resetScrollStyles() {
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
    if (heroSection) {
      renderHeroCanvas(heroManualAct, 0.4);
    }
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
    /* Header state: dark transparent over hero, frosted white elsewhere */
    var drawerOpen = mobileDrawer && mobileDrawer.classList.contains('is-open');
    var overHero = Boolean(m.heroRect && m.heroRect.bottom > 84 && !drawerOpen);
    if (header) {
      header.classList.toggle('is-over-hero', overHero);
      header.classList.toggle('is-scrolled', !overHero && m.rawY > 40);
      if (!drawerOpen && m.rawY > 180 && m.rawY > prevScrollY + 4 && !overHero) {
        header.classList.add('is-hidden');
      } else if (m.rawY < prevScrollY - 4 || m.rawY <= 120 || overHero) {
        header.classList.remove('is-hidden');
      }
      prevScrollY = m.rawY;
    }

    var heroVisible = Boolean(m.heroRect && m.heroRect.bottom > 0 && m.heroRect.top < m.vh);
    if (heroSection && heroVisible) {
      heroTargetS = heroManualAct;
      heroSmoothS += (heroTargetS - heroSmoothS) * (isMotionPaused() ? 1 : 0.1);
      setHeroActUI(heroManualAct);

      /* Interpolate dark canvas ground across acts */
      var seg = Math.min(1, Math.floor(heroSmoothS));
      var frac = clamp(heroSmoothS - seg, 0, 1);
      var c0 = heroBgStops[seg];
      var c1 = heroBgStops[Math.min(2, seg + 1)];
      var bgR = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
      var bgG = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
      var bgB = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
      if (heroViewport) {
        heroViewport.style.setProperty('--hero-bg', 'rgb(' + bgR + ',' + bgG + ',' + bgB + ')');
      }

      if (!isMotionPaused()) {
        heroTime += 0.008;
      }
      renderHeroCanvas(heroSmoothS, heroTime);
    }

    if (isMotionPaused()) {
      resetScrollStyles();
      return;
    }

    var dampDelta = smoothY - targetY;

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
    var metrics = readLayout();
    applyFrame(metrics);
    var heroOnScreen = Boolean(metrics.heroRect && metrics.heroRect.bottom > 0 && metrics.heroRect.top < metrics.vh);
    var movingScroll = Math.abs(targetY - smoothY) > 0.35;
    if (!isMotionPaused() && (movingScroll || heroOnScreen)) {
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
      sizeHeroCanvas();
      wakeScrollLoop();
    }, 120);
  });

  initHeroCanvas();
  initJar();
  wakeScrollLoop();
})();
