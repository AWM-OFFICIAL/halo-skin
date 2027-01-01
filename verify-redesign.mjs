// Zero-dependency verification suite for the Halo Skin redesign.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const htmlFiles = ['index.html', 'faq.html'];
const textFiles = ['index.html', 'faq.html', 'skin.css', 'skin.js'];

const contents = {};
for (const file of textFiles) {
  contents[file] = fs.readFileSync(path.join(root, file), 'utf8');
}

let failures = 0;
function check(name, ok, detail = '') {
  if (ok) {
    console.log(`PASS  ${name}${detail ? ` (${detail})` : ''}`);
  } else {
    failures++;
    console.log(`FAIL  ${name}${detail ? ` (${detail})` : ''}`);
  }
}

// 1. Reference leftovers check
const leftoverTerms = [
  'duyu', 'dops', 'thyroid', 'endocrine', 'modern gothic',
  'plantin', 'playfair', 'lenis', 'swiper', 'gsap', '800 million',
  'temrysh', 'artem', 'gavrysh', 'starting in the noise', 'finding the core'
];
const leftoverHits = [];
for (const file of textFiles) {
  const lower = contents[file].toLowerCase();
  for (const term of leftoverTerms) {
    if (lower.includes(term)) {
      leftoverHits.push(`${file}:${term}`);
    }
  }
}
check('Zero reference leftovers', leftoverHits.length === 0, leftoverHits.join(', '));

// 2. Copy hygiene check
const bannedWords = [
  'delve', 'tapestry', 'seamless', 'seamlessly', 'elevate', 'empower',
  'supercharge', 'underscore', 'genuinely', 'crucial', 'pivotal', 'vibrant',
  'robust', 'comprehensive', 'highlighting', 'showcasing', 'enhancing',
  'emphasizing', 'harnessing', 'transformative', 'streamline', 'remarkable',
  'stunning', 'profound', 'effortlessly', 'utilize', 'commence', 'facilitate',
  'game-changing', 'cutting-edge', 'groundbreaking', 'testament'
];
const hygieneHits = [];
for (const file of textFiles) {
  const txt = contents[file];
  if (txt.includes('\u2014')) hygieneHits.push(`${file}:em-dash`);
  if (txt.includes('\u2013')) hygieneHits.push(`${file}:en-dash`);
  if (/[\u2018\u2019\u201c\u201d]/.test(txt)) hygieneHits.push(`${file}:curly-quote`);
  if (/[\u00b7\u2022]/.test(txt)) hygieneHits.push(`${file}:filler-dot`);
  if (file === 'skin.css' && /transition\s*:\s*all\b/i.test(txt)) {
    hygieneHits.push(`${file}:transition-all`);
  }
  // Check spaced hyphens outside JS/CSS code expressions (in HTML prose)
  if (file.endsWith('.html')) {
    const visible = txt
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ');
    if (/\s-\s/.test(visible)) hygieneHits.push(`${file}:spaced-hyphen`);
    const lowerVis = visible.toLowerCase();
    for (const w of bannedWords) {
      const re = new RegExp(`\\b${w}\\b`, 'i');
      if (re.test(lowerVis)) hygieneHits.push(`${file}:banned:${w}`);
    }
    // Check trailing periods on h1-h6
    const hMatches = [...txt.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi)];
    for (const m of hMatches) {
      const hText = m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (hText.endsWith('.')) {
        hygieneHits.push(`${file}:heading-period:${hText}`);
      }
    }
  }
}
check('Copy hygiene (dashes, quotes, dots, transitions, slop, heading periods)', hygieneHits.length === 0, hygieneHits.join(', '));

// 3. Overflow safety on html, body, main, and sticky ancestors
const css = contents['skin.css'];
const badOverflowHits = [];
const ruleBlocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
for (const [, sel, body] of ruleBlocks) {
  if (/overflow\s*:\s*hidden/i.test(body)) {
    const s = sel.trim();
    if (/\b(html|body|main|jar-showcase|jar-layout|hydration-portal)\b/i.test(s)) {
      badOverflowHits.push(s);
    }
  }
}
check('No overflow:hidden on html, body, main, or sticky ancestors', badOverflowHits.length === 0, badOverflowHits.join(', '));

// 4. Image audit
const diskImages = fs.readdirSync(path.join(root, 'images'))
  .filter(f => /\.(webp|png|jpe?g|avif)$/i.test(f))
  .sort();
const referencedSet = new Set();
const imgIssues = [];

for (const file of htmlFiles) {
  const html = contents[file];
  const imgTags = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  if (imgTags.length === 0) imgIssues.push(`${file}:no-images`);
  const heroSrc = file === 'index.html' ? 'images/product-open.webp' : 'images/swatch.webp';
  let sawHero = false;

  for (const tag of imgTags) {
    const srcMatch = tag.match(/\bsrc="([^"]+)"/i);
    if (!srcMatch) { imgIssues.push(`${file}:missing-src`); continue; }
    const src = srcMatch[1];
    const abs = path.join(root, src);
    if (!fs.existsSync(abs)) imgIssues.push(`${file}:missing-file:${src}`);
    if (src.startsWith('images/')) referencedSet.add(path.basename(src));

    const isHero = src === heroSrc && /fetchpriority="high"/i.test(tag);
    if (isHero) {
      sawHero = true;
      if (/loading="lazy"/i.test(tag)) imgIssues.push(`${file}:hero-lazy:${src}`);
    } else {
      if (!/loading="lazy"/i.test(tag)) imgIssues.push(`${file}:not-lazy:${src}`);
      if (!/decoding="async"/i.test(tag)) imgIssues.push(`${file}:not-async:${src}`);
    }
  }
  if (!sawHero) imgIssues.push(`${file}:hero-missing-fetchpriority-high`);

  // Ensure zero duplicate images inside card/gallery grids
  const ingImgs = [...(html.match(/<div class="carousel-stage"[\s\S]*?<\/div>/i)?.[0] || '').matchAll(/src="([^"]+)"/gi)].map(m => m[1]);
  if (new Set(ingImgs).size !== ingImgs.length) {
    imgIssues.push(`${file}:duplicate-ingredient-images`);
  }
}

const unreferenced = diskImages.filter(f => !referencedSet.has(f));
if (unreferenced.length) imgIssues.push(`unreferenced:${unreferenced.join(',')}`);
check('Image inventory, LCP fetchpriority, lazy/async, zero grid duplicates', imgIssues.length === 0, imgIssues.join(', '));

// 5. JS syntax check
let jsOk = true;
let jsErr = '';
try {
  execFileSync(process.execPath, ['--check', 'skin.js'], { cwd: root });
} catch (err) {
  jsOk = false;
  jsErr = err.message;
}
check('JavaScript syntax (node --check skin.js)', jsOk, jsErr);

// 6. Anchor resolution across both pages
const idsByFile = {};
for (const file of htmlFiles) {
  idsByFile[file] = new Set([...contents[file].matchAll(/\bid="([^"]+)"/gi)].map(m => m[1]));
}
const brokenAnchors = [];
for (const file of htmlFiles) {
  const hrefs = [...contents[file].matchAll(/\bhref="([^"]+)"/gi)].map(m => m[1]);
  for (const href of hrefs) {
    if (href.startsWith('http') || href.startsWith('data:') || href.startsWith('mailto:')) continue;
    if (href.startsWith('#')) {
      const targetId = href.slice(1);
      if (targetId && !idsByFile[file].has(targetId)) {
        brokenAnchors.push(`${file}->${href}`);
      }
    } else if (href.includes('#')) {
      const [targetFile, targetId] = href.split('#');
      if (idsByFile[targetFile] && targetId && !idsByFile[targetFile].has(targetId)) {
        brokenAnchors.push(`${file}->${href}`);
      }
    } else if (href.endsWith('.html') && !fs.existsSync(path.join(root, href))) {
      brokenAnchors.push(`${file}->${href}`);
    }
  }
}
check('Internal and cross-page anchors resolve to real IDs', brokenAnchors.length === 0, brokenAnchors.join(', '));

// 7. Semantic landmarks, skip link, ARIA, focus-visible, pause/resume toggle
const a11yIssues = [];
for (const file of htmlFiles) {
  const h = contents[file];
  if (!/<header\b/i.test(h)) a11yIssues.push(`${file}:no-header`);
  if (!/<nav\b/i.test(h)) a11yIssues.push(`${file}:no-nav`);
  if (!/<main\b/i.test(h)) a11yIssues.push(`${file}:no-main`);
  if (!/<footer\b/i.test(h)) a11yIssues.push(`${file}:no-footer`);
  if (!/class="skip-link"/i.test(h)) a11yIssues.push(`${file}:no-skip-link`);
  if (!/aria-expanded="/i.test(h)) a11yIssues.push(`${file}:no-aria-expanded`);
  if (!/aria-pressed="/i.test(h)) a11yIssues.push(`${file}:no-aria-pressed`);
  if (!/aria-controls="/i.test(h)) a11yIssues.push(`${file}:no-aria-controls`);
  if (!/aria-live="/i.test(h)) a11yIssues.push(`${file}:no-aria-live`);
  if (!/data-motion-toggle/i.test(h)) a11yIssues.push(`${file}:no-motion-toggle`);
}
if (!/:focus-visible/.test(css)) a11yIssues.push('skin.css:no-focus-visible');
check('Semantic landmarks, skip link, ARIA states, focus-visible, Pause/Resume toggle', a11yIssues.length === 0, a11yIssues.join(', '));

// 8. Auto-year updater static + dynamic Node vm test
const yearIssues = [];
for (const file of htmlFiles) {
  const h = contents[file];
  if (!/<span data-current-year>2027<\/span>/i.test(h)) {
    yearIssues.push(`${file}:missing-2027-fallback`);
  }
  const inlineMatch = h.match(/<script>\(function\(\)\{[\s\S]*?data-current-year[\s\S]*?<\/script>\s*<script defer src="[^"]*"><\/script>[\s\S]*?<\/body>/i);
  if (!inlineMatch) {
    yearIssues.push(`${file}:missing-inline-year-script-before-body-end`);
  }
}
const jsSrc = contents['skin.js'];
for (const hook of ['visibilitychange', 'focus', 'pageshow', 'setInterval', 'setTimeout', 'clearTimeout']) {
  if (!jsSrc.includes(hook)) yearIssues.push(`skin.js:missing-hook:${hook}`);
}

// Dynamic VM execution test
try {
  let mockNow = new Date(2031, 5, 15, 12, 0, 0, 0).getTime();
  class MockDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(mockNow);
      else super(...args);
    }
    static now() { return mockNow; }
  }

  let nextTimerId = 1;
  const activeTimeouts = new Map();
  const activeIntervals = new Map();
  const listeners = { document: {}, window: {} };
  const yearNode = { textContent: '2027' };

  const sandbox = {
    Date: MockDate,
    console,
    Math,
    String,
    Array,
    document: {
      hidden: false,
      body: null,
      querySelector: () => null,
      querySelectorAll: sel => (sel === '[data-current-year]' ? [yearNode] : []),
      addEventListener: (type, fn) => { (listeners.document[type] ||= []).push(fn); },
      removeEventListener: () => {}
    },
    window: {
      addEventListener: (type, fn) => { (listeners.window[type] ||= []).push(fn); },
      removeEventListener: () => {},
      matchMedia: null
    },
    setTimeout: (fn, delay) => {
      const id = nextTimerId++;
      activeTimeouts.set(id, { fn, delay });
      return id;
    },
    clearTimeout: id => { activeTimeouts.delete(id); },
    setInterval: (fn, delay) => {
      const id = nextTimerId++;
      activeIntervals.set(id, { fn, delay });
      return id;
    },
    clearInterval: id => { activeIntervals.delete(id); }
  };

  vm.runInNewContext(jsSrc, sandbox, { filename: 'skin.js' });

  // (a) Immediate update to mocked future year 2031
  if (yearNode.textContent !== '2031') {
    yearIssues.push(`vm:expected-2031-got-${yearNode.textContent}`);
  }
  // (b) Trigger Dec 31 2027 23:59:59 -> Jan 1 2028 00:00:01 rollover
  mockNow = new Date(2027, 11, 31, 23, 59, 59, 0).getTime();
  sandbox.window.HaloSkinYear.refresh();
  if (yearNode.textContent !== '2027') {
    yearIssues.push(`vm:expected-2027-before-midnight-got-${yearNode.textContent}`);
  }
  // Fire repeated wake hooks and confirm timer deduplication (exactly 1 active midnight timeout)
  (listeners.window.focus || []).forEach(fn => fn());
  (listeners.window.pageshow || []).forEach(fn => fn());
  (listeners.document.visibilitychange || []).forEach(fn => fn());
  if (activeTimeouts.size !== 1) {
    yearIssues.push(`vm:timer-dedup-failed-count-${activeTimeouts.size}`);
  }
  const [[midnightId, { fn: midnightFn, delay: midnightDelay }]] = [...activeTimeouts.entries()];
  if (midnightDelay < 1500 || midnightDelay > 3000) {
    yearIssues.push(`vm:unexpected-midnight-delay-${midnightDelay}`);
  }
  mockNow = new Date(2028, 0, 1, 0, 0, 1, 0).getTime();
  activeTimeouts.delete(midnightId);
  midnightFn();
  if (yearNode.textContent !== '2028') {
    yearIssues.push(`vm:expected-2028-after-midnight-got-${yearNode.textContent}`);
  }
  if (activeTimeouts.size !== 1) {
    yearIssues.push(`vm:expected-rescheduled-single-timer-got-${activeTimeouts.size}`);
  }
  sandbox.window.HaloSkinYear.stop();
} catch (err) {
  yearIssues.push(`vm-error:${err.message}`);
}
check('Auto-year updater (fallback, inline init, wake hooks, vm rollover + dedup)', yearIssues.length === 0, yearIssues.join(', '));

// 9. Dynamic WCAG 2.2 AA contrast audit parsed from :root tokens
const rootBlock = css.match(/:root\s*\{([^}]+)\}/)?.[1] || '';
const tokens = {};
for (const m of rootBlock.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
  tokens[m[1]] = m[2].trim();
}
function parseColor(str) {
  if (!str) throw new Error(`Missing color token`);
  if (str.startsWith('#')) {
    const h = str.slice(1);
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)).concat([1]);
  }
  const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!m) throw new Error(`Unrecognized color: ${str}`);
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
}
function blend(fg, bg) {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
    1
  ];
}
function luminance(c) {
  const lin = c.slice(0, 3).map(v => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function ratio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const contrastPairs = [
  ['--ink-primary', '--surface-canvas', 4.5],
  ['--ink-secondary', '--surface-canvas', 4.5],
  ['--ink-secondary', '--surface-subtle', 4.5],
  ['--accent-gold', '--surface-canvas', 4.5],
  ['--ink-on-sage', '--surface-sage', 4.5],
  ['--ink-on-sage', '--surface-sage-deep', 4.5],
  ['--ink-on-dark', '--surface-dark', 4.5],
  ['--ink-on-dark-muted', '--surface-dark', 4.5],
  ['--accent-gold-dark', '--surface-dark', 4.5],
  ['--ink-on-dark', '--surface-dark-hover', 4.5],
  ['--border-control', '--surface-canvas', 3.0],
  ['--border-control-dark', '--surface-dark', 3.0],
  ['--focus-ring', '--surface-canvas', 3.0],
  ['--focus-ring', '--surface-sage', 3.0],
  ['--focus-ring-dark', '--surface-dark', 3.0],
  ['--ink-hero', '--surface-hero', 4.5],
  ['--ink-hero-muted', '--surface-hero', 4.5],
  ['--accent-gold-dark', '--surface-hero', 4.5],
  ['--border-hero-control', '--surface-hero', 3.0],
  ['--focus-ring-dark', '--surface-hero', 3.0]
];
const contrastFails = [];
for (const [fgTok, bgTok, min] of contrastPairs) {
  const r = ratio(parseColor(tokens[fgTok]), parseColor(tokens[bgTok]));
  if (r < min) contrastFails.push(`${fgTok}/${bgTok}=${r.toFixed(2)}<${min}`);
}
// Composited scrolled header check over light, botanical dark, and near-black surfaces
const glass = parseColor(tokens['--surface-header-glass']);
const inkPrimary = parseColor(tokens['--ink-primary']);
for (const under of ['--surface-canvas', '--surface-dark', '--ink-primary']) {
  const comp = blend(glass, parseColor(tokens[under]));
  const r = ratio(inkPrimary, comp);
  if (r < 4.5) contrastFails.push(`header-glass@${under}=${r.toFixed(2)}<4.5`);
}
check('WCAG 2.2 AA contrast from :root tokens (incl. translucent header)', contrastFails.length === 0, contrastFails.join(', '));

// 10. Progressive enhancement, reduced-motion, and single rAF loop read/write batching
const archIssues = [];
if (!/@supports\s*\(\s*backdrop-filter\s*:/i.test(css)) archIssues.push('missing:@supports-backdrop-filter');
if (!/prefers-reduced-transparency\s*:\s*reduce/i.test(css)) archIssues.push('missing:prefers-reduced-transparency');
if (!/prefers-contrast\s*:\s*more/i.test(css)) archIssues.push('missing:prefers-contrast-more');
if (!/prefers-reduced-motion\s*:\s*reduce/i.test(css)) archIssues.push('missing:prefers-reduced-motion');
if (!/150ms/.test(css)) archIssues.push('missing:150ms-reduced-fade');
if (!/data-curtain/.test(contents['index.html'])) archIssues.push('missing:curtain-hook');
if (!/data-portal-svg/.test(contents['index.html'])) archIssues.push('missing:portal-hook');
if (!/data-closing-bg/.test(contents['index.html'])) archIssues.push('missing:closing-parallax-hook');

const readIdx = jsSrc.indexOf('var metrics = readLayout()');
const writeIdx = jsSrc.indexOf('applyFrame(metrics)');
if (readIdx === -1 || writeIdx === -1 || readIdx > writeIdx) {
  archIssues.push('rAF-read-before-write-missing-or-wrong-order');
}
const rafScrollLoops = (jsSrc.match(/requestAnimationFrame\s*\(\s*tick\s*\)/g) || []).length;
if (rafScrollLoops !== 2) {
  archIssues.push(`expected-single-rAF-loop-got-${rafScrollLoops}-calls`);
}
check('Progressive enhancement, tiered reduced-motion, single rAF read-before-write loop', archIssues.length === 0, archIssues.join(', '));

if (failures > 0) {
  console.log(`\nVerification failed with ${failures} failing check(s).`);
  process.exit(1);
}
console.log('\nAll verification checks passed.');
