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

    // 2. MultiPV 3 Engine Live & Chessground Arrows
    await page.waitForFunction(
      () => {
        const section = document.querySelector('section[aria-label="Stockfish engine telemetry"]');
        if (!section) return false;
        const depth = Number(
          section.querySelector('[data-testid="engine-depth"]')?.textContent?.trim() || '0'
        );
        const pv1 = section.querySelector('[data-testid="engine-pv-1"]')?.textContent?.trim() || '';
        const pv2 = section.querySelector('[data-testid="engine-pv-2"]')?.textContent?.trim() || '';
        const pv3 = section.querySelector('[data-testid="engine-pv-3"]')?.textContent?.trim() || '';
        const arrows = document.querySelectorAll('svg.cg-shapes g line, svg.cg-shapes g g').length;
        return depth >= 1 && pv1.length > 0 && pv2.length > 0 && pv3.length > 0 && arrows >= 1;
      },
      { timeout: 12000 }
    );

    const engineAndArrows = await page.evaluate(() => {
      const section = document.querySelector('section[aria-label="Stockfish engine telemetry"]');
      const text = section?.textContent || '';
      const modeMatch = text.match(/(MT WASM|1T WASM)/);
      const depth = Number(
        section?.querySelector('[data-testid="engine-depth"]')?.textContent?.trim() || '0'
      );
      const pv1 = section?.querySelector('[data-testid="engine-pv-1"]')?.textContent?.trim() || '';
      const pv2 = section?.querySelector('[data-testid="engine-pv-2"]')?.textContent?.trim() || '';
      const pv3 = section?.querySelector('[data-testid="engine-pv-3"]')?.textContent?.trim() || '';
      const arrowCount = document.querySelectorAll('svg.cg-shapes > g > *').length;
      return {
        mode: modeMatch ? modeMatch[1] : 'UNKNOWN',
        depth,
        pv1,
        pv2,
        pv3,
        arrowCount,
      };
    });

    record(
      'MultiPV 3 & Board Arrows',
      engineAndArrows.depth >= 1 && engineAndArrows.arrowCount >= 1,
      `mode=${engineAndArrows.mode}, depth=${engineAndArrows.depth}, arrows=${engineAndArrows.arrowCount}, pv1="${engineAndArrows.pv1}", pv2="${engineAndArrows.pv2}", pv3="${engineAndArrows.pv3}"`
    );

    // Toggle arrows off & back on
    await page.click('button:has-text("Arrows: On")');
    await page.waitForFunction(
      () => document.querySelectorAll('svg.cg-shapes > g > *').length === 0,
      { timeout: 3000 }
    );
    await page.click('button:has-text("Arrows: Off")');
    await page.waitForFunction(
      () => document.querySelectorAll('svg.cg-shapes > g > *').length >= 1,
      { timeout: 3000 }
    );

    // 3. PGN Load, Rapid Scrubbing & Mid-Game Variation Branching
    const pgnWithBranch = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *';
    await page.fill('#pgn-textarea', pgnWithBranch);
    await page.click('button[type="submit"]:has-text("Load PGN")');

    await page.waitForFunction(
      () => {
        const moveText =
          document.querySelector('section[aria-label="Move list and navigation"]')?.textContent ||
          '';
        return moveText.includes('PLY 1/6') && moveText.includes('Bb5');
      },
      { timeout: 5000 }
    );

    // Rapidly press ArrowRight 3 times (to 2... Nc6, PLY 4/6)
    await page.click('h1');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowRight');
    }

    await page.waitForFunction(
      () => {
        const moveText =
          document.querySelector('section[aria-label="Move list and navigation"]')?.textContent ||
          '';
        return moveText.includes('PLY 4/6');
      },
      { timeout: 5000 }
    );

    // Wait for MultiPV 3 on PLY 4/6 to offer a non-Bb5 alternative line, then click it to create a sideline
    await page.waitForFunction(
      () => {
        const pv1 =
          document.querySelector('[data-testid="engine-pv-1"]')?.textContent?.trim() || '';
        const pv2 =
          document.querySelector('[data-testid="engine-pv-2"]')?.textContent?.trim() || '';
        const pv3 =
          document.querySelector('[data-testid="engine-pv-3"]')?.textContent?.trim() || '';
        const firstMoveOf = (txt) => txt.replace(/^\d+\.+\s*/, '').split(/\s+/)[0] || '';
        return [pv1, pv2, pv3].some((t) => {
          const mv = firstMoveOf(t);
          return mv.length > 0 && mv !== 'Bb5';
        });
      },
      { timeout: 10000 }
    );

    const branchSelector = await page.evaluate(() => {
      const firstMoveOf = (txt) => txt.replace(/^\d+\.+\s*/, '').split(/\s+/)[0] || '';
      for (const id of ['engine-pv-2', 'engine-pv-3', 'engine-pv-1']) {
        const txt = document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() || '';
        const mv = firstMoveOf(txt);
        if (mv && mv !== 'Bb5') {
          return `[data-testid="${id}"]`;
        }
      }
      return '[data-testid="engine-pv-2"]';
    });
    await page.click(branchSelector);

    await page.waitForFunction(
      () => {
        const moveText =
          document.querySelector('section[aria-label="Move list and navigation"]')?.textContent ||
          '';
        return moveText.includes('(') && moveText.includes('Bb5') && moveText.includes('PLY 5/5');
      },
      { timeout: 5000 }
    );

    const variationInfo = await page.evaluate(() => {
      const moveSection = document.querySelector('section[aria-label="Move list and navigation"]');
      const hasParentheses = (moveSection?.textContent || '').includes('(');
      const hasPromoteBtn = Boolean(moveSection?.querySelector('button[title="Promote variation to mainline"]'));
      const plyText = moveSection?.textContent?.match(/PLY\s+\d+\/\d+/)?.[0] || '';
      return { hasParentheses, hasPromoteBtn, plyText };
    });

    record(
      'Variation Tree & Navigation',
      variationInfo.hasParentheses && variationInfo.hasPromoteBtn && variationInfo.plyText === 'PLY 5/5',
      `${variationInfo.plyText}, inlineVariation=${variationInfo.hasParentheses}, promoteButton=${variationInfo.hasPromoteBtn}`
    );

    // 4. Mobile Viewport Check (375x812)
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

    // 5. Zero Errors
    const zeroErrorsPass =
      consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0;
    record(
      'Zero Console/Page/Network Errors',
      zeroErrorsPass,
      zeroErrorsPass
        ? `0 errors (${stockfishRequests.length} stockfish assets loaded)`
        : `consoleErrors=${JSON.stringify(consoleErrors)}, pageErrors=${JSON.stringify(pageErrors)}, failedRequests=${JSON.stringify(failedRequests)}`
    );

    // 6. Zero External Requests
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
