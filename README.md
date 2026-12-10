# DFLIX TV

A personal, remote-first TV front end for dflix.live on a Samsung Tizen TV, loaded through [TizenBrew](https://github.com/reisxd/TizenBrew) as a site-modification module.

dflix.live is only reachable from its ISP's network, so this module does nothing anywhere else.

## Status

Phase 0: a throwaway test panel (`phase0/panel.js`) that checks video formats, remote keys and phone messaging on the TV.

## Checks

- `npm run check`: every deterministic check, one PASS/FAIL line per phase. A skipped test (missing local fixture) counts as a failure; known gaps are listed as todo. Needs Node 22, no installs.
- `npm test`: the same tests, plain Node test runner output.
- `npm run live-check`: the data layer against the real dflix.live (home network only, read-only).

## Install

1. Install TizenBrew on the TV.
2. In TizenBrew, choose **Add GitHub** and enter this repository as `user/repo`.
3. Open **DFLIX TV** from TizenBrew.
