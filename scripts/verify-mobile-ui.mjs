import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const TARGET_URL = process.env.VERIFY_URL || 'http://localhost:4173/';

function resolveExecutablePath() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(localAppData, 'ms-playwright', 'chromium-1254', 'chrome-win64', 'chrome.exe'),
    path.join(
      localAppData,
      'ms-playwright',
      'chromium_headless_shell-1254',
      'chrome-headless-shell-win64',
      'chrome-headless-shell.exe'
    ),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('Could not find a Chromium/Chrome/Edge executable for headless verification.');
}

async function run() {
  const executablePath = resolveExecutablePath();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const results = [];
  const record = (name, pass, detail) => {
    results.push({ name, pass, detail });
    console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}: ${detail}`);
  };

  try {
    // 1. Mobile Viewport (375x812)
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const mobilePage = await mobileContext.newPage();

    const mobileErrors = [];
    const mobileExternal = [];

    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') mobileErrors.push(msg.text());
    });
    mobilePage.on('pageerror', (err) => mobileErrors.push(err.message));
    mobilePage.on('response', (res) => {
      if (res.status() >= 400) mobileErrors.push(`${res.status()} ${res.url()}`);
      const u = res.url();
      if (!u.startsWith(TARGET_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) {
        mobileExternal.push(u);
      }
    });

    await mobilePage.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 20000 });

    const mobileOverflow = await mobilePage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollY: window.scrollY,
    }));
    record(
      'Mobile Overflow (375x812)',
      mobileOverflow.scrollWidth <= mobileOverflow.innerWidth,
      `scrollWidth=${mobileOverflow.scrollWidth} <= innerWidth=${mobileOverflow.innerWidth}`
    );

    const prevBtn = mobilePage.locator('[data-testid="mobile-thumb-dock"] button:has-text("Prev")');
    const nextBtn = mobilePage.locator('[data-testid="mobile-thumb-dock"] button:has-text("Next")');
    const prevBox = await prevBtn.boundingBox();
    const nextBox = await nextBtn.boundingBox();

    const thumbVisibleAboveFold =
      Boolean(prevBox) &&
      Boolean(nextBox) &&
      prevBox.y >= 0 &&
      prevBox.y + prevBox.height <= 812 &&
      nextBox.y >= 0 &&
      nextBox.y + nextBox.height <= 812 &&
      prevBox.height >= 44 &&
      nextBox.height >= 44;

    record(
      'Mobile Prev/Next Above Fold (min-h 44px)',
      thumbVisibleAboveFold,
      `prevBottom=${prevBox ? Math.round(prevBox.y + prevBox.height) : 'none'}px, nextBottom=${nextBox ? Math.round(nextBox.y + nextBox.height) : 'none'}px (viewport=812px, h=${nextBox?.height})`
    );

    const initialBanner = await mobilePage.textContent('[data-testid="active-move-banner"]');
    for (let i = 0; i < 3; i++) {
      await nextBtn.click();
    }
    await mobilePage.waitForFunction(
      () =>
        (document.querySelector('[data-testid="active-move-banner"]')?.textContent || '').includes(
          'Ply 4/33'
        ),
      null,
      { timeout: 5000 }
    );
    const updatedBanner = await mobilePage.textContent('[data-testid="active-move-banner"]');
    record(
      'Mobile Next x3 Navigation',
      (updatedBanner || '').includes('Ply 4/33'),
      `"${initialBanner?.trim()}" -> "${updatedBanner?.trim()}"`
    );

    // Switch through Moves -> Review -> Import tabs on mobile
    await mobilePage.click('[data-testid="mobile-tab-review"]');
    const reviewVisible = await mobilePage.isVisible('section[aria-label="Game review summary"]');
    const reviewOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );

    await mobilePage.click('[data-testid="mobile-tab-import"]');
    const importVisible = await mobilePage.isVisible('section[aria-label="Game import and saved vault"]');
    const importOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );

    await mobilePage.click('[data-testid="mobile-tab-moves"]');
    const movesVisible = await mobilePage.isVisible('section[aria-label="Move list and navigation"]');
    record(
      'Mobile 3-Tab Switcher (Moves/Review/Import)',
      reviewVisible && importVisible && movesVisible && reviewOverflow && importOverflow,
      `moves=${movesVisible}, review=${reviewVisible}, import=${importVisible}, zeroOverflow=${reviewOverflow && importOverflow}`
    );

    await mobileContext.close();

    // 2. Desktop Viewport (1280x800)
    const desktopContext = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const desktopPage = await desktopContext.newPage();

    const desktopErrors = [];
    const desktopExternal = [];

    desktopPage.on('console', (msg) => {
      if (msg.type() === 'error') desktopErrors.push(msg.text());
    });
    desktopPage.on('pageerror', (err) => desktopErrors.push(err.message));
    desktopPage.on('response', (res) => {
      if (res.status() >= 400) desktopErrors.push(`${res.status()} ${res.url()}`);
      const u = res.url();
      if (!u.startsWith(TARGET_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) {
        desktopExternal.push(u);
      }
    });

    await desktopPage.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 20000 });
    await desktopPage.waitForFunction(
      () => Number(document.querySelector('[data-testid="engine-depth"]')?.textContent || '0') >= 1,
      null,
      { timeout: 10000 }
    );

    const desktopLayout = await desktopPage.evaluate(() => {
      const thumbDock = document.querySelector('[data-testid="mobile-thumb-dock"]');
      const thumbHidden = thumbDock ? getComputedStyle(thumbDock).display === 'none' : true;
      const engineBox = document
        .querySelector('section[aria-label="Stockfish engine telemetry"]')
        ?.getBoundingClientRect();
      const boardBox = document.querySelector('cg-board')?.getBoundingClientRect();
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        thumbHidden,
        twoColumn: Boolean(engineBox && boardBox && engineBox.left > boardBox.right - 10),
        isolated: window.crossOriginIsolated === true,
      };
    });

    record(
      'Desktop 2-Column Layout (1280x800)',
      desktopLayout.twoColumn &&
        desktopLayout.thumbHidden &&
        desktopLayout.scrollWidth <= desktopLayout.innerWidth &&
        desktopLayout.isolated,
      `twoColumn=${desktopLayout.twoColumn}, thumbHidden=${desktopLayout.thumbHidden}, scrollWidth=${desktopLayout.scrollWidth}, isolated=${desktopLayout.isolated}`
    );

    await desktopContext.close();

    const allErrors = [...mobileErrors, ...desktopErrors];
    const allExternal = [...mobileExternal, ...desktopExternal];
    record(
      'Zero Console/Page/Network Errors & External Requests',
      allErrors.length === 0 && allExternal.length === 0,
      `errors=${allErrors.length}, external=${allExternal.length}`
    );

    if (!results.every((r) => r.pass)) {
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Verification runner crashed:', err);
  process.exit(1);
});
