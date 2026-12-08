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
    const isolationPass =
      isolated === true && coop === 'same-origin' && coep === 'require-corp';
    record(
      'Isolation & Headers',
      isolationPass,
      `crossOriginIsolated=${isolated}, COOP=${coop}, COEP=${coep}`
    );

    // 4. Stockfish Engine Live (wait up to 10s for depth >= 1, valid eval score, and PV)
    let engineInfo = null;
    try {
      await page.waitForFunction(
        () => {
          const section = document.querySelector('section[aria-label="Stockfish engine telemetry"]');
          if (!section) return false;
          const depthText =
            section.querySelector('[data-testid="engine-depth"]')?.textContent?.trim() || '';
          const depth = Number(depthText);
          const scoreEl = section.querySelector('.text-lg');
          const scoreText = scoreEl?.textContent?.trim() || '';
          const pvEl = section.querySelector('p[title]');
          const pvText = pvEl?.textContent?.trim() || '';
          return (
            Number.isFinite(depth) &&
            depth >= 1 &&
            /^[+-]?\d+\.\d+$|^-?M\d+$/.test(scoreText) &&
            pvText.length > 0
          );
        },
        { timeout: 10000 }
      );
      engineInfo = await page.evaluate(() => {
        const section = document.querySelector('section[aria-label="Stockfish engine telemetry"]');
        const text = section?.textContent || '';
        const modeMatch = text.match(/(MT WASM|1T WASM)/);
        const depth = Number(
          section?.querySelector('[data-testid="engine-depth"]')?.textContent?.trim() || '0'
        );
        const scoreText = section?.querySelector('.text-lg')?.textContent?.trim() || '';
        const pvText = section?.querySelector('p[title]')?.textContent?.trim() || '';
        return {
          mode: modeMatch ? modeMatch[1] : 'UNKNOWN',
          depth,
          scoreText,
          pvText,
        };
      });
      record(
        'Stockfish Engine Live',
        true,
        `mode=${engineInfo.mode}, depth=${engineInfo.depth}, score=${engineInfo.scoreText}, pv="${engineInfo.pvText}"`
      );
    } catch (err) {
      const rawText = await page.evaluate(
        () => document.querySelector('section[aria-label="Stockfish engine telemetry"]')?.textContent || ''
      );
      record('Stockfish Engine Live', false, `Timed out waiting for live eval. Telemetry="${rawText}"`);
    }

    // 5. PGN Load & Navigation
    const testPgn = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O';
    await page.fill('#pgn-textarea', testPgn);
    await page.click('button[type="submit"]:has-text("Load PGN")');

    await page.waitForFunction(() => {
      const moveSection = document.querySelector('section[aria-label="Move list and navigation"]');
      const text = moveSection?.textContent || '';
      return text.includes('PLY 1/10') && text.includes('d4') && text.includes('O-O');
    }, { timeout: 5000 });

    const beforeNav = await page.evaluate(() => ({
      fenText: document.body.innerText.match(/FEN:\s*([^\n]+)/)?.[1] || '',
      evalTransform:
        document.querySelector('.eval-bar-fill')?.getAttribute('style') || '',
      pieceCount: document.querySelectorAll('cg-board piece').length,
    }));

    // Focus outside textarea and press ArrowRight 5 times
    await page.click('h1');
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(80);
    }

    await page.waitForFunction(() => {
      const moveSection = document.querySelector('section[aria-label="Move list and navigation"]');
      return (moveSection?.textContent || '').includes('PLY 6/10');
    }, { timeout: 5000 });

    // Wait briefly for Stockfish to emit depth >= 1 on the new position (ply 6)
    await page.waitForFunction(
      () => {
        const section = document.querySelector('section[aria-label="Stockfish engine telemetry"]');
        const pvText = section?.querySelector('p[title]')?.textContent?.trim() || '';
        return pvText.length > 0;
      },
      { timeout: 8000 }
    );

    const afterNav = await page.evaluate(() => ({
      plyText:
        document
          .querySelector('section[aria-label="Move list and navigation"]')
          ?.textContent?.match(/PLY\s+\d+\/\d+/)?.[0] || '',
      fenText: document.body.innerText.match(/FEN:\s*([^\n]+)/)?.[1] || '',
      evalLabel:
        document.querySelector('[aria-label^="Engine evaluation"]')?.textContent?.trim() || '',
      evalTransform:
        document.querySelector('.eval-bar-fill')?.getAttribute('style') || '',
      pieceCount: document.querySelectorAll('cg-board piece').length,
    }));

    const navPass =
      afterNav.plyText === 'PLY 6/10' &&
      afterNav.fenText !== beforeNav.fenText &&
      beforeNav.pieceCount === 32 &&
      afterNav.pieceCount === 32 &&
      afterNav.evalTransform.includes('scaleY(');

    record(
      'PGN Load & Navigation',
      navPass,
      `${afterNav.plyText}, pieces=${afterNav.pieceCount}, eval="${afterNav.evalLabel}", fenChanged=${afterNav.fenText !== beforeNav.fenText}`
    );

    // 6. Mobile Viewport Check (375x812)
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    const mobileMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const mobilePass = mobileMetrics.scrollWidth <= mobileMetrics.innerWidth;
    record(
      'Mobile Viewport Check (375x812)',
      mobilePass,
      `scrollWidth=${mobileMetrics.scrollWidth} <= innerWidth=${mobileMetrics.innerWidth}`
    );

    // 2. Zero Errors
    const zeroErrorsPass =
      consoleErrors.length === 0 && pageErrors.length === 0 && failedRequests.length === 0;
    record(
      'Zero Console/Page/Network Errors',
      zeroErrorsPass,
      zeroErrorsPass
        ? `0 errors (${stockfishRequests.length} stockfish assets loaded)`
        : `consoleErrors=${JSON.stringify(consoleErrors)}, pageErrors=${JSON.stringify(pageErrors)}, failedRequests=${JSON.stringify(failedRequests)}`
    );

    // 3. Zero External Requests
    const zeroExternalPass = externalRequests.length === 0;
    record(
      'Zero External Requests',
      zeroExternalPass,
      zeroExternalPass ? '0 external requests' : `external=${JSON.stringify(externalRequests)}`
    );

    const allPassed = results.every((r) => r.pass);
    if (!allPassed) {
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
