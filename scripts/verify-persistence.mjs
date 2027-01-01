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
  const server = await chromium.launchServer({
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
    const browser = await chromium.connect(server.wsEndpoint());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    let archiveFetchCount = 0;

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
    });

    // Deterministically mock api.chess.com offline-safely with COEP-compatible CORS headers
    await page.route('https://api.chess.com/**', async (route) => {
      const url = route.request().url();
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      };

      if (url.endsWith('/games/archives')) {
        archiveFetchCount += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers,
          body: JSON.stringify({
            archives: ['https://api.chess.com/pub/player/hikaru/games/2026/12'],
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers,
        body: JSON.stringify({
          games: [
            {
              uuid: 'mock-chesscom-1',
              end_time: 1700005000,
              time_class: 'blitz',
              white: { username: 'Hikaru', result: 'win' },
              black: { username: 'Opponent', result: 'resigned' },
              pgn: `[Event "Live Chess"]\n[White "Hikaru"]\n[Black "Opponent"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`,
            },
          ],
        }),
      });
    });

    await page.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 20000 });

    // 1. Open Chess.com tab, enter username, fetch games
    const chessComTab = page
      .locator('section[aria-label="Game import and saved vault"] [role="tab"]:has-text("Chess.com")')
      .locator('visible=true');
    await chessComTab.click();

    const usernameInput = page.locator('input[aria-label="Chess.com username"]').locator('visible=true');
    await usernameInput.fill('Hikaru');
    await page
      .locator('section[aria-label="Game import and saved vault"] button:has-text("Fetch Games")')
      .locator('visible=true')
      .click();

    await page.waitForSelector('[data-testid="saved-chip-chesscom"]', { timeout: 5000 });
    await page.waitForSelector('button:has-text("Hikaru vs Opponent")', { timeout: 5000 });
    const hasQuickSync = await page.isVisible('[data-testid="quick-sync-btn"]');

    record(
      'Fetch & Persist Chess.com Username',
      hasQuickSync && archiveFetchCount >= 1,
      `chipVisible=true, quickSyncVisible=${hasQuickSync}, fetches=${archiveFetchCount}`
    );

    // 2. Reload page and verify Chess.com tab + saved username + auto-fetch restore automatically
    const fetchesBeforeReload = archiveFetchCount;
    await page.reload({ waitUntil: 'networkidle', timeout: 20000 });

    await page.waitForSelector('[data-testid="saved-chip-chesscom"]', { timeout: 5000 });
    await page.waitForSelector('button:has-text("Hikaru vs Opponent")', { timeout: 5000 });

    const restoredInputVal = await page
      .locator('input[aria-label="Chess.com username"]')
      .locator('visible=true')
      .inputValue();
    const isChessComTabSelected = await page
      .locator('section[aria-label="Game import and saved vault"] [role="tab"]:has-text("Chess.com")')
      .locator('visible=true')
      .getAttribute('aria-selected');

    record(
      'Restore Tab, Username & Auto-Fetch After Reload',
      restoredInputVal === 'Hikaru' &&
        isChessComTabSelected === 'true' &&
        archiveFetchCount > fetchesBeforeReload,
      `restoredTabSelected=${isChessComTabSelected}, inputValue="${restoredInputVal}", autoFetched=${archiveFetchCount > fetchesBeforeReload}`
    );

    // 3. Test Switch Account (Clear) removes saved username and hides quick-sync
    await page
      .locator('[data-testid="saved-chip-chesscom"] button:has-text("Switch Account")')
      .locator('visible=true')
      .click();

    await page.waitForFunction(
      () => !document.querySelector('[data-testid="saved-chip-chesscom"]'),
      null,
      { timeout: 3000 }
    );
    const clearedInputVal = await page
      .locator('input[aria-label="Chess.com username"]')
      .locator('visible=true')
      .inputValue();
    const quickSyncAfterClear = await page.isVisible('[data-testid="quick-sync-btn"]');

    record(
      'Switch Account / Clear Profile',
      clearedInputVal === '' && !quickSyncAfterClear,
      `inputAfterClear="${clearedInputVal}", quickSyncHidden=${!quickSyncAfterClear}`
    );

    // 4. Mobile (375x812) overflow check with saved profile + Sync button visible
    await usernameInput.fill('Hikaru');
    await page
      .locator('section[aria-label="Game import and saved vault"] button:has-text("Fetch Games")')
      .locator('visible=true')
      .click();
    await page.waitForSelector('[data-testid="quick-sync-btn"]', { timeout: 5000 });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    const mobileMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      syncBtnVisible: Boolean(document.querySelector('[data-testid="quick-sync-btn"]')),
    }));

    record(
      'Mobile (375x812) Zero Overflow With Sync Button',
      mobileMetrics.scrollWidth <= mobileMetrics.innerWidth && mobileMetrics.syncBtnVisible,
      `scrollWidth=${mobileMetrics.scrollWidth} <= innerWidth=${mobileMetrics.innerWidth}, syncBtnVisible=${mobileMetrics.syncBtnVisible}`
    );

    // Unload engine workers before draining the browser context.
    await page.goto('about:blank', { timeout: 10000 });
    await context.close();

    const zeroErrors =
      consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0;
    record(
      'Zero Console/Page/Network Errors',
      zeroErrors,
      zeroErrors
        ? '0 errors'
        : `console=${JSON.stringify(consoleErrors)}, page=${JSON.stringify(pageErrors)}, failed=${JSON.stringify(failedRequests)}`
    );

    if (!results.every((r) => r.pass)) {
      process.exitCode = 1;
    }
  } finally {
    // Bound teardown to this runner's own child process, even on assertion failure.
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      void server.kill().catch(console.error);
    }, 10000);
    try {
      await server.close();
    } finally {
      clearTimeout(timer);
    }
    if (timedOut) throw new Error('Chromium did not exit gracefully within 10 seconds');
  }
}

run().catch((err) => {
  console.error('Verification runner crashed:', err);
  process.exit(1);
});
