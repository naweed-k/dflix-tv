# DFLIX TV

A personal, remote-first TV front end for dflix.live on a Samsung Tizen TV, loaded through [TizenBrew](https://github.com/reisxd/TizenBrew) as a site-modification module.

dflix.live is only reachable from its ISP's network, so this module does nothing anywhere else.

## Status

Phase 2: Home rows, Title (seasons and episodes) and Search screens, driven by the remote's arrow keys. The player comes in Phase 3.

The source is in `src/`; `npm run build` bundles it into `dist/app.js`, the one script the TV loads (commit both). `phase0/` is the earlier platform test panel.

## Try it in desktop Chrome

`npm run serve`, then open http://localhost:8765/dev.html (home network only). The page runs the app from `src/`, rebuilt on every reload, and passes dflix's pages and API through from dflix.live. Arrow keys, Enter, and Escape for Back.

## Checks

- `npm run check`: every deterministic check, one PASS/FAIL line per phase. A skipped test (missing local fixture) counts as a failure; known gaps are listed as todo. Needs Node 22, no installs.
- `npm test`: the same tests, plain Node test runner output.
- `npm run live-check`: the data layer against the real dflix.live (home network only, read-only).

## Install

1. Install TizenBrew on the TV.
2. In TizenBrew, choose **Add GitHub** and enter this repository as `user/repo`.
3. Open **DFLIX TV** from TizenBrew.
