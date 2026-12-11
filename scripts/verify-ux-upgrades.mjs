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
    // 1. Desktop (1280x800): Review, On-Board Badge, PlayerBar Swap, Explanation Card + Follow-Up
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await desktopCtx.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    const externalRequests = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
      const u = res.url();
      if (!u.startsWith(TARGET_URL) && !u.startsWith('data:') && !u.startsWith('blob:')) {
        externalRequests.push(u);
      }
    });

    await page.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 20000 });

    // Check Top & Bottom PlayerBars and Flip Board swap
    const topBefore = await page.textContent('[data-testid="player-bar-top"]');
    const bottomBefore = await page.textContent('[data-testid="player-bar-bottom"]');
    const topColorBefore = await page.getAttribute('[data-testid="player-bar-top"]', 'data-color');

    await page.click('button[aria-label="Flip Board"]');
    const topAfter = await page.textContent('[data-testid="player-bar-top"]');
    const bottomAfter = await page.textContent('[data-testid="player-bar-bottom"]');
    const topColorAfter = await page.getAttribute('[data-testid="player-bar-top"]', 'data-color');

    const playerSwapPass =
      Boolean(topBefore?.includes('Duke Karl')) &&
      Boolean(bottomBefore?.includes('Paul Morphy')) &&
      topColorBefore === 'black' &&
      topColorAfter === 'white' &&
      Boolean(topAfter?.includes('Paul Morphy')) &&
      Boolean(bottomAfter?.includes('Duke Karl'));

    record(
      'PlayerBar Top/Bottom & Flip Swap',
      playerSwapPass,
      `before=(top:${topColorBefore}, "${topBefore?.trim()}") after=(top:${topColorAfter}, "${topAfter?.trim()}")`
    );

    // Flip back to White
    await page.click('button[aria-label="Flip Board"]');

    // Wait for engine init and run Review on sample PGN (Opera House Game)
    await page.waitForFunction(
      () => Number(document.querySelector('[data-testid="engine-depth"]')?.textContent || '0') >= 1,
      null,
      { timeout: 10000 }
    );
    await page.click('button:has-text("Review Game")');

    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-testid="accuracy-white"]')),
      null,
      { timeout: 60000 }
    );

    // Step to ply 1 (1. e4) and ply 19 (10. Nxb5) via visible desktop MoveList nav buttons
    const desktopStartBtn = page
      .locator('section[aria-label="Move list and navigation"] button[aria-label="Start — jump to initial position"]')
      .locator('visible=true');
    const desktopNextBtn = page
      .locator('section[aria-label="Move list and navigation"] button[aria-label="Next — next move"]')
      .locator('visible=true');

    await desktopStartBtn.click();
    await desktopNextBtn.click();

    await page.waitForSelector('[data-testid="board-move-badge"]', { timeout: 5000 });
    const badgeInfo = await page.evaluate(() => {
      const badge = document.querySelector('[data-testid="board-move-badge"]');
      return {
        square: badge?.getAttribute('data-square'),
        classification: badge?.getAttribute('data-classification'),
        text: badge?.textContent?.trim() || '',
        hasSvg: Boolean(badge?.querySelector('svg')),
      };
    });

    // Step to a non-book move (e.g., ply 19: 10. Nxb5)
    for (let i = 1; i < 19; i++) {
      await desktopNextBtn.click();
    }
    await page.waitForFunction(
      () => document.querySelector('[data-testid="board-move-badge"]')?.getAttribute('data-square') === 'b5',
      null,
      { timeout: 5000 }
    );

    const b5Badge = await page.evaluate(() => {
      const badge = document.querySelector('[data-testid="board-move-badge"]');
      return {
        square: badge?.getAttribute('data-square'),
        classification: badge?.getAttribute('data-classification'),
        text: badge?.textContent?.trim() || '',
      };
    });

    record(
      'On-Board Move Badge Overlay',
      badgeInfo.square === 'e4' &&
        (badgeInfo.hasSvg || badgeInfo.text.length > 0) &&
        b5Badge.square === 'b5' &&
        b5Badge.text.length > 0,
      `ply1=(${badgeInfo.square}, ${badgeInfo.classification}), ply19=(${b5Badge.square}, ${b5Badge.classification}, "${b5Badge.text}")`
    );

    // Verify Move Explanation Card & Show Follow-Up
    await page.waitForSelector('[data-testid="move-explanation-card"]', { timeout: 5000 });
    const explanationText =
      (await page.textContent('[data-testid="move-explanation-detail"]'))?.trim() || '';

    // Find a ply with "Show Follow-Up" (if ply 19 already has one, click it; otherwise step forward/back)
    const showFollowUpBtn = page.locator('[data-testid="move-explanation-card"] button:has-text("Show Follow-Up")');
    await showFollowUpBtn.waitFor({ state: 'visible', timeout: 5000 });
    await showFollowUpBtn.click();

    await page.waitForSelector('[data-testid="move-explanation-card"] button:has-text("Back to Game")', {
      timeout: 5000,
    });
    await page.click('[data-testid="move-explanation-card"] button:has-text("Back to Game")');
    await showFollowUpBtn.waitFor({ state: 'visible', timeout: 5000 });

    record(
      'Move Explanation Card & Follow-Up',
      explanationText.length > 10,
      `detail="${explanationText}", followUpPreviewToggled=true`
    );

    await desktopCtx.close();

    // 2. Mobile Viewport Check (375x812)
    const mobileCtx = await browser.newContext({
      viewport: { width: 375, height: 812 },
    });
    const mobilePage = await mobileCtx.newPage();
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    mobilePage.on('pageerror', (err) => pageErrors.push(err.message));

    await mobilePage.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 20000 });
    const mobileMetrics = await mobilePage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const nextBox = await mobilePage
      .locator('[data-testid="mobile-thumb-dock"] button:has-text("Next")')
      .boundingBox();

    record(
      'Mobile (375x812) Zero Overflow & Thumb Dock',
      mobileMetrics.scrollWidth <= mobileMetrics.innerWidth &&
        Boolean(nextBox) &&
        nextBox.y + nextBox.height <= 812,
      `scrollWidth=${mobileMetrics.scrollWidth} <= innerWidth=${mobileMetrics.innerWidth}, nextBottom=${nextBox ? Math.round(nextBox.y + nextBox.height) : 'none'}px`
    );

    await mobileCtx.close();

    const zeroErrorsPass =
      consoleErrors.length === 0 &&
      pageErrors.length === 0 &&
      failedRequests.length === 0 &&
      externalRequests.length === 0;
    record(
      'Zero Console/Page/Network Errors & External Requests',
      zeroErrorsPass,
      zeroErrorsPass
        ? '0 errors, 0 external requests'
        : `console=${JSON.stringify(consoleErrors)}, page=${JSON.stringify(pageErrors)}, failed=${JSON.stringify(failedRequests)}, ext=${JSON.stringify(externalRequests)}`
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
