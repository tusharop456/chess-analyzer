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

    // 2. Verify ECO opening detection on sample PGN
    const openingText = (await page.textContent('[data-testid="opening-name"]'))?.trim() || '';
    const openingPass = openingText.includes('C41') && openingText.includes('Philidor');
    record('Offline ECO Opening Detection', openingPass, `opening="${openingText}"`);

    // Wait for Stockfish to finish initialization before starting review
    await page.waitForFunction(
      () => {
        const depth = Number(
          document.querySelector('[data-testid="engine-depth"]')?.textContent?.trim() || '0'
        );
        return depth >= 1;
      },
      { timeout: 10000 }
    );

    // 3. Trigger Batch Game Review and wait for completion
    await page.click('button:has-text("Review Game")');

    await page.waitForFunction(
      () => {
        const whiteAcc = document.querySelector('[data-testid="accuracy-white"]')?.textContent?.trim();
        const blackAcc = document.querySelector('[data-testid="accuracy-black"]')?.textContent?.trim();
        const graph = document.querySelector('[data-testid="eval-graph-svg"]');
        return Boolean(whiteAcc && blackAcc && graph);
      },
      { timeout: 60000 }
    );

    const reviewInfo = await page.evaluate(() => {
      const whiteAcc = document.querySelector('[data-testid="accuracy-white"]')?.textContent?.trim() || '';
      const blackAcc = document.querySelector('[data-testid="accuracy-black"]')?.textContent?.trim() || '';
      const badgeCount = document.querySelectorAll('[data-testid^="move-badge-"]').length;
      const engineText =
        document.querySelector('section[aria-label="Stockfish engine telemetry"]')?.textContent || '';
      return { whiteAcc, blackAcc, badgeCount, engineText };
    });

    // Wait for MultiPV 3 to resume after review completes
    await page.waitForFunction(
      () => {
        const header =
          document.querySelector('section[aria-label="Stockfish engine telemetry"]')?.textContent || '';
        return header.includes('PV 3');
      },
      { timeout: 5000 }
    );

    record(
      'Batch Review & Classification Badges',
      /^\d+\.\d%$/.test(reviewInfo.whiteAcc) &&
        /^\d+\.\d%$/.test(reviewInfo.blackAcc) &&
        reviewInfo.badgeCount >= 10,
      `White=${reviewInfo.whiteAcc}, Black=${reviewInfo.blackAcc}, badges=${reviewInfo.badgeCount}, restoredMultiPV3=true`
    );

    // 4. Click SVG Eval Graph to jump to a ply (~60% along Opera House Game = ply ~20)
    const graphBox = await page.locator('[data-testid="eval-graph-svg"]').boundingBox();
    if (!graphBox) {
      throw new Error('EvalGraph bounding box not found');
    }
    const beforePly = await page.evaluate(
      () =>
        document
          .querySelector('section[aria-label="Move list and navigation"]')
          ?.textContent?.match(/PLY\s+\d+\/\d+/)?.[0] || ''
    );
    await page.mouse.click(graphBox.x + graphBox.width * 0.6, graphBox.y + graphBox.height * 0.5);

    await page.waitForFunction(
      (prev) => {
        const current =
          document
            .querySelector('section[aria-label="Move list and navigation"]')
            ?.textContent?.match(/PLY\s+\d+\/\d+/)?.[0] || '';
        return current !== prev && current.startsWith('PLY 2');
      },
      beforePly,
      { timeout: 5000 }
    );

    const afterPly = await page.evaluate(
      () =>
        document
          .querySelector('section[aria-label="Move list and navigation"]')
          ?.textContent?.match(/PLY\s+\d+\/\d+/)?.[0] || ''
    );
    record('Clickable SVG Eval Graph', true, `jumped from "${beforePly}" to "${afterPly}"`);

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

    // 6. Zero Errors & Zero External Requests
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
      'Zero External Requests',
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
