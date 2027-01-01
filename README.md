# Chess Analyzer

Review a game in the browser, find where the evaluation changed and replay the position as a drill. Stockfish 19 Lite runs locally through WebAssembly. You can start with a pasted PGN without an account, a service key or a separate engine installation.

**React · TypeScript · Chessground · chessops · Stockfish.js · Dexie**

**Why did 5.Nxf7 lose the advantage?** Follow the engine line, then retry the position with a hint. This training game was imported and reviewed with browser networking disabled after the app was cached.

[![Stockfish review marks the knight capture on f7 as a blunder](docs/assets/screenshots/overview.webp)](docs/assets/demos/walkthrough.mp4)

**[Watch the walkthrough (MP4)](docs/assets/demos/walkthrough.mp4)** · [11-second preview](docs/assets/demos/preview.gif)

<details>
<summary>Explore the workflow · desktop and mobile</summary>

**Paste a seven-move training game**

![Paste a seven-move training game](docs/assets/screenshots/import.webp)

**Stockfish searches positions in the browser**

![Stockfish searches positions in the browser](docs/assets/screenshots/search.webp)

**Compare accuracy and move classifications**

![Compare accuracy and move classifications](docs/assets/screenshots/review.webp)

**Step through the suggested continuation**

![Step through the suggested continuation](docs/assets/screenshots/critical.webp)

**Reveal the bishop move in the retry drill**

![Reveal the bishop move in the retry drill](docs/assets/screenshots/solution.webp)

<img src="docs/assets/screenshots/mobile.webp" width="300" alt="Retry drill on a phone-sized screen">

</details>

### System architecture

```mermaid
flowchart LR
  P[PGN] --> T[chessops move tree]
  T --> R[Batch review]
  R <-->|Cached evaluations| D[(Dexie / IndexedDB)]
  R <-->|UCI via controller| W[Stockfish WASM worker]
  R --> C[Move classification]
  C --> U[React review and drills]
```

## Try a three-move opening

Use Node.js 24 LTS or 26 with npm. The [lockfile](package-lock.json) pins Vite 8 and Vitest 5. Use a modern browser with Web Workers, WebAssembly and IndexedDB.

```sh
git clone https://github.com/tusharop456/chess-analyzer.git
cd chess-analyzer
npm ci
npm run dev
```

Open the local URL printed by Vite. In **Paste PGN**, replace the sample with this short opening and select **Load PGN**.

```pgn
[Event "Practice"]
[White "White"]
[Black "Black"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *
```

1. Step through the moves. Try a different continuation on the board and compare the engine lines.
2. Select **Review Game** to evaluate the main line. Inspect the graph and move explanations. A short opening may have no mistakes to drill.
3. Choose **Save** and reopen the game from **Saved Vault** on the same browser and origin. Try a longer game to practice missed moves.

## From a move to an evaluation

| Stage | What happens |
| --- | --- |
| [Game state](src/core/chess/moveTree.ts) | chessops parses moves into a variation tree. Chessground presents the board. The selected node supplies a FEN position. |
| [Interactive search](src/core/engine/engineController.ts) | The controller debounces rapid navigation, stops superseded searches and filters late UCI messages so an old score does not replace a new one. |
| [Engine worker](src/core/engine/stockfishWorker.ts) | A Web Worker exchanges UCI commands and search results with Stockfish outside the UI thread. The app requests depth 16 for interactive analysis. |
| [Full review](src/core/analysis/batchReviewer.ts) | The reviewer checks for a cached evaluation, searches missing positions under a node budget and passes the results to the [classifier](src/core/analysis/classifier.ts). |
| [Practice](src/core/analysis/drillManager.ts) | The drill session presents positions from the review and evaluates attempts, with hints and a solution option. |

The worker selects the threaded engine when the page is cross-origin isolated and the single-threaded build otherwise. It requests up to four threads in threaded mode and sets a 32 MB hash table. The review budgets are 80,000 nodes for the multithreaded desktop path and 30,000 for the single-threaded or mobile path. These are search limits. Review time varies with hardware, game length and cache hits.

The [evaluation key](src/core/engine/searchHistory.ts) includes the full FEN and the available reversible move sequence. Two positions can look identical while differing in repetition history or distance to the fifty-move threshold. The worker receives the validated move sequence when available. Older four-field evaluation entries stay on disk and are ignored. Saved games are unaffected.

A standalone FEN cannot supply earlier repetitions. The engine falls back to FEN if replay fails. Search limits can change the preferred line, and a review label cannot adjudicate a draw claim.

## Where the game goes

- **Local input.** Pasted games and engine positions are processed in the browser. [Dexie](src/core/storage/db.ts) stores saved PGNs, metadata and evaluations in IndexedDB. [Local storage](src/utils/stateStore.ts) remembers preferences and platform usernames.
- **Online import.** The [importer](src/core/chess/pgnImporter.ts) sends a username to Chess.com or Lichess to retrieve public games. Reopening a saved platform tab can fetch games automatically. Network access and platform availability matter here.
- **Shared devices.** Game headers may contain personal information. Remove identifying headers before sharing a PGN. Clearing site data can remove saved games, preferences and the offline cache. Keep original PGNs separately.

## Test the production build

```sh
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

[Vitest suites](src/core/__tests__) cover the move tree, imports, engine coordination, batch review, classification, explanations and drills. The build runs TypeScript checks and creates a Vite PWA in `dist/`.

For an offline check, visit the preview online, wait for the service worker to activate and reload once. Switch the browser network to offline, reload and repeat the pasted game review. The [Workbox configuration](vite.config.ts) precaches the app and engine assets. Fresh visits, evicted caches and platform imports still need connectivity. Use localhost or HTTPS. Opening `index.html` directly skips the server headers and worker setup.

For a separate persistence check on Windows, keep preview running and open another PowerShell terminal in the project root.

```powershell
$env:VERIFY_URL = 'http://127.0.0.1:4173/'
node scripts/verify-persistence.mjs
```

The [browser script](scripts/verify-persistence.mjs) mocks the Chess.com API and checks profile persistence, reload and mobile layout. It looks for specific Chromium, Chrome or Edge paths. The npm package `playwright-core` does not install a browser.

If threading is unavailable, check `window.crossOriginIsolated` and compare the response headers with [Vite](vite.config.ts) and [Netlify](netlify.toml). The engine files must be served from `/stockfish/`. A worker avoids running search on the UI thread, but sustained analysis still uses CPU and battery.

## License and attribution

The [package](package.json) declares GPL-3.0-or-later. See the [GNU GPL v3 text](LICENSE).

- [Stockfish.js](https://github.com/nmrugg/stockfish.js) packages the Stockfish engine under GPLv3. The [bundled Lite files](public/stockfish) correspond to npm `stockfish@19.0.1`.
- [Chessground](https://github.com/lichess-org/chessground) and [chessops](https://github.com/niklasf/chessops) are GPL-3.0-or-later. Chessground requires making the combined application source available to website users.
- Dexie uses Apache-2.0. React and React DOM use MIT. Keep applicable copyright, license and notice files with redistributed builds.

Before distributing a build, include the GPL text, make the corresponding source and build instructions available for the exact application and engine versions shipped, and retain upstream notices. The [GPL distribution terms](LICENSE) apply to compiled WebAssembly as well. The Vite build alone does not prepare a complete source and notice bundle.
