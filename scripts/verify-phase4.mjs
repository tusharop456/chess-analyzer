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
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();

    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    const externalRequests = [];
    const stockfishRequests = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url || '';
        consoleErrors.push(loc ? `${msg.text()} [${loc}]` : msg.text());
      }
    });

    page.on('pageerror', (err) => {
      pageErrors.push(err.message || String(err));
    });

    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });

    page.on('response', (res) => {
      const url = res.url();
      const status = res.status();
      if (url.includes('/stockfish/')) {
        stockfishRequests.push(`${status} ${url}`);
      }
      if (status >= 400) {
        failedRequests.push(`${status} ${url}`);
      }
      if (
        !url.startsWith(TARGET_URL) &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:')
      ) {
        externalRequests.push(url);
      }
    });

    const docResponse = await page.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 20000 });
    if (!docResponse) {
      throw new Error('No document response received from ' + TARGET_URL);
    }

    // 1. Isolation & Headers
    const headers = docResponse.headers();
    const coop = headers['cross-origin-opener-policy'];
    const coep = headers['cross-origin-embedder-policy'];
    const isolated = await page.evaluate(() => window.crossOriginIsolated === true);
    record(
      'Isolation & Headers',
      isolated === true && coop === 'same-origin' && coep === 'require-corp',
      `crossOriginIsolated=${isolated}, COOP=${coop}, COEP=${coep}`
    );

    // 2. Import Tabs render cleanly (Paste PGN, Chess.com, Lichess, Saved Vault)
    const tabLabels = await page.locator('[role="tablist"] [role="tab"]').allTextContents();
    await page.click('[role="tab"]:has-text("Chess.com")');
    const hasChessComInput = await page.isVisible('input[aria-label="Chess.com username"]');
    await page.click('[role="tab"]:has-text("Lichess")');
    const hasLichessInput = await page.isVisible('input[aria-label="Lichess username"]');
    await page.click('[role="tab"]:has-text("Saved Vault")');
    await page.click('[role="tab"]:has-text("Paste PGN")');
    record(
      'Import Tabs',
      tabLabels.length === 4 && hasChessComInput && hasLichessInput,
      `tabs=${JSON.stringify(tabLabels)}`
    );

    // Wait for Stockfish initialization
    await page.waitForFunction(
      () => {
        const depth = Number(
          document.querySelector('[data-testid="engine-depth"]')?.textContent?.trim() || '0'
        );
        return depth >= 1;
      },
      { timeout: 10000 }
    );

    // 3. Run Review on sample PGN & verify Saved Vault persistence
    await page.click('button:has-text("Review Game")');

    await page.waitForFunction(
      () => {
        const whiteAcc = document.querySelector('[data-testid="accuracy-white"]');
        const vaultTab = Array.from(document.querySelectorAll('[role="tab"]')).find((t) =>
          (t.textContent || '').includes('Saved Vault')
        );
        return Boolean(whiteAcc) && (vaultTab?.textContent || '').includes('(1)');
      },
      null,
      { timeout: 60000 }
    );

    // 4. Load a short game with a clear mate-in-1 blunder (3... Nf6?? allowing Qxf7#), review, and enter Drill Mode
    await page.fill('#pgn-textarea', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
    await page.click('button[type="submit"]:has-text("Load PGN")');
    await page.waitForFunction(
      () =>
        (document.querySelector('section[aria-label="Move list and navigation"]')?.textContent || '').includes(
          'Qxf7#'
        ),
      null,
      { timeout: 5000 }
    );

    await page.click('button:has-text("Review Game")');

    await page.waitForFunction(
      () => {
        const retryBtn = Array.from(document.querySelectorAll('button')).find((b) =>
          (b.textContent || '').includes('Retry Mistakes')
        );
        const whiteAcc = document.querySelector('[data-testid="accuracy-white"]');
        const vaultTab = Array.from(document.querySelectorAll('[role="tab"]')).find((t) =>
          (t.textContent || '').includes('Saved Vault')
        );
        return (
          Boolean(whiteAcc) &&
          Boolean(retryBtn) &&
          (vaultTab?.textContent || '').includes('(2)')
        );
      },
      null,
      { timeout: 60000 }
    );

    await page.click('[role="tab"]:has-text("Saved Vault")');
    const vaultCount = await page.locator('[data-testid^="vault-item-"]').count();
    record('Review Auto-Save to Vault', vaultCount >= 2, `vaultItems=${vaultCount}`);

    // 5. Enter Retry Mistakes Drill Mode, verify engine hidden, Hint & Exit
    await page.click('button:has-text("Retry Mistakes")');
    await page.waitForSelector('section[aria-label="Mistake drill mode"]', { timeout: 5000 });
    await page.waitForFunction(
      () => document.querySelectorAll('svg.cg-shapes > g > *').length === 0,
      null,
      { timeout: 3000 }
    );

    const drillState = await page.evaluate(() => ({
      engineHidden: Boolean(document.querySelector('[data-testid="engine-drill-hidden"]')),
      arrowsOnEnter: document.querySelectorAll('svg.cg-shapes > g > *').length,
    }));

    // Click Hint -> highlights origin square (1 shape)
    await page.click('button:has-text("Hint")');
    await page.waitForFunction(
      () => document.querySelectorAll('svg.cg-shapes > g > *').length >= 1,
      { timeout: 3000 }
    );

    // Click Exit Drill -> returns cleanly to analysis mode with MoveList & ImportModal
    await page.click('button:has-text("Exit Drill")');
    await page.waitForSelector('section[aria-label="Move list and navigation"]', { timeout: 5000 });
    record(
      'Mistake Drill Mode',
      drillState.engineHidden && drillState.arrowsOnEnter === 0,
      `engineHidden=${drillState.engineHidden}, arrowsHiddenOnEnter=${drillState.arrowsOnEnter === 0}, exitedCleanly=true`
    );

    // 5. Mobile Viewport Check (375x812)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    const mobileMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    record(
      'Mobile Viewport Check (375x812)',
      mobileMetrics.scrollWidth <= mobileMetrics.innerWidth,
      `scrollWidth=${mobileMetrics.scrollWidth} <= innerWidth=${mobileMetrics.innerWidth}`
    );

    // 6. Zero Errors & Zero Unprompted External Requests
    const zeroErrorsPass =
      consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0;
    record(
      'Zero Console/Page/Network Errors',
      zeroErrorsPass,
      zeroErrorsPass
        ? `0 errors (${stockfishRequests.length} stockfish assets loaded)`
        : `consoleErrors=${JSON.stringify(consoleErrors)}, pageErrors=${JSON.stringify(pageErrors)}, failedRequests=${JSON.stringify(failedRequests)}`
    );
    record(
      'Zero Unprompted External Requests',
      externalRequests.length === 0,
      externalRequests.length === 0
        ? '0 external requests'
        : `external=${JSON.stringify(externalRequests)}`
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
