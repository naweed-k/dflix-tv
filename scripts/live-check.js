/* Live check: runs the data layer against the real dflix.live (home network only) and prints
 * what it got. Read-only: it never saves progress or sends heartbeats.
 * Run it when something looks broken, to see whether dflix changed its pages or API:
 *   npm run live-check
 * To refresh the test fixtures after a dflix change, save new pages into fixtures/ and
 * update the expected values in test/pageParser.test.js. */
import { createDflixClient } from '../src/dflix/client.js';

var c = createDflixClient({ baseUrl: 'https://dflix.live' });
var failures = 0;

async function check(name, fn) {
  try {
    console.log('ok    ' + name + ': ' + await fn());
  } catch (e) {
    failures++;
    console.log('FAIL  ' + name + ': ' + (e && e.message));
  }
}

await check('browse tv', async function () {
  var r = await c.browse({ kind: 'tv', sort: 'added:desc' });
  return r.items.length + ' items, hasMore ' + r.hasMore + ', newest "' + r.items[0].title + '"';
});
await check('browse anime', async function () {
  var r = await c.browse({ anime: true });
  return r.items.length + ' items, first "' + r.items[0].title + '"';
});
await check('search "breaking"', async function () {
  var r = await c.search('breaking', 8);
  return r.length + ' results: ' + r.map(function (x) { return x.title; }).join(', ');
});
await check('title-info Breaking Bad', async function () {
  return JSON.stringify(await c.titleInfo(14349));
});
await check('continue watching', async function () {
  return (await c.continueWatching()).length + ' entries';
});
await check('home rows', async function () {
  var rails = await c.homeRails();
  return rails.length + ' rows: ' + rails.slice(0, 4).map(function (r) {
    return r.label + ' (' + r.titles.length + ')';
  }).join(', ') + '...';
});
await check('title page Breaking Bad', async function () {
  var t = await c.title(14349);
  return t.files.length + ' files, seasons ' + t.seasons.map(function (s) {
    return s.season + ':' + s.episodes.length;
  }).join(' ');
});
await check('title page Interstellar', async function () {
  var t = await c.title(2198);
  return t.kind + ', ' + t.runtime + ' min, genres ' + t.genres.join('/');
});
await check('watch page Breaking Bad S01E07', async function () {
  var w = await c.watch(14349, 134877);
  return 'file ' + w.fileId + '.' + w.fileExt + ', ' + w.subtitles.length + ' subtitle(s), resumeAt ' +
    w.resumeAt + ', next ' + (w.nextEpisode && w.nextEpisode.heading);
});
await check('watch page Interstellar', async function () {
  var w = await c.watch(2198);
  return 'file ' + w.fileId + '.' + w.fileExt + ', next ' + w.nextEpisode + ', episodes ' + w.episodes.length;
});

console.log(failures ? '\n' + failures + ' check(s) failed.' : '\nAll checks passed.');
process.exitCode = failures ? 1 : 0;
