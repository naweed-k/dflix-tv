/* dflix page parser: the only file that knows how dflix's HTML pages carry their data.
 *
 * dflix is a Next.js site. Each page embeds its data as JSON "flight" rows inside
 * self.__next_f.push([1,"..."]) script calls. This file pulls those rows out, parses
 * every row that is JSON, and then finds the data by its SHAPE (which keys an object
 * has), not by where it sits in the page layout. If dflix rearranges its layout, the
 * parser keeps working as long as the data objects keep their keys.
 *
 * Plain ES2017 (Tizen 6.0 runs Chromium 76). Works in the browser and in Node.
 */

export class DflixParseError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DflixParseError';
  }
}

// One self.__next_f.push([1,"..."]) call. The string is a JSON-escaped JS string literal.
var PUSH_RE = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\[\s\S])*")\]\)/g;

/* Returns every JSON row of the page's flight data as {id, value}. Rows that are not
 * JSON (module imports, CSS hints, text chunks) are skipped. */
export function readFlightRows(html) {
  var text = '';
  var re = new RegExp(PUSH_RE.source, 'g');
  var m;
  while ((m = re.exec(html)) !== null) {
    try {
      text += JSON.parse(m[1]);
    } catch (e) {
      // A chunk that isn't a plain JSON string: skip it.
    }
  }
  var rows = [];
  var lines = text.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var colon = line.indexOf(':');
    if (colon < 1) continue;
    var id = line.slice(0, colon);
    if (!/^[0-9a-f]+$/.test(id)) continue;
    var body = line.slice(colon + 1);
    var first = body.charAt(0);
    if (first !== '[' && first !== '{') continue;
    try {
      rows.push({ id: id, value: JSON.parse(body) });
    } catch (e) {
      // Not JSON after all: skip it.
    }
  }
  return rows;
}

/* Walks every row and returns, in page order, each object or array for which test() is true. */
function findAll(rows, test) {
  var found = [];
  function walk(node) {
    if (node === null || typeof node !== 'object') return;
    if (test(node)) found.push(node);
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) walk(node[i]);
    } else {
      for (var key in node) {
        if (Object.prototype.hasOwnProperty.call(node, key)) walk(node[key]);
      }
    }
  }
  for (var r = 0; r < rows.length; r++) walk(rows[r].value);
  return found;
}

function isObject(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

/* --- Shapes --------------------------------------------------------------------- */

// The props dflix passes to its video player on /watch pages.
function isPlayerProps(x) {
  return isObject(x) && typeof x.fileId === 'number' && typeof x.titleId === 'number' &&
    'transcodeMode' in x;
}

// A file row (one episode, or a movie's file): it has season and episode keys.
function isFile(x) {
  return isObject(x) && typeof x.id === 'number' && 'season' in x && 'episode' in x;
}

// A non-empty list of file rows, all from one title.
function isFileList(x, titleId) {
  if (!Array.isArray(x) || x.length === 0) return false;
  for (var i = 0; i < x.length; i++) {
    if (!isFile(x[i])) return false;
    if (titleId != null && x[i].titleId !== titleId) return false;
  }
  return true;
}

// The full title record on /title pages. Rails on the same page hold title summaries
// too, but only the page's own title carries a "files" key.
function isTitleRecord(x) {
  return isObject(x) && typeof x.id === 'number' && typeof x.title === 'string' &&
    typeof x.kind === 'string' && 'overview' in x && 'files' in x;
}

// A row of titles ("Trending Now", "Recently Added", "More like this"...).
function isRail(x) {
  return isObject(x) && typeof x.label === 'string' && Array.isArray(x.titles);
}

/* --- Normalising ------------------------------------------------------------------ */

// dflix stores genres as a JSON string such as "[\"Drama\",\"Crime\"]".
function parseGenres(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || value === '') return [];
  try {
    var list = JSON.parse(value);
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function orNull(value) {
  return value === undefined ? null : value;
}

// The fileId in a link such as "/watch/14349?e=134872".
export function fileIdFromHref(href) {
  var m = /[?&]e=(\d+)/.exec(href || '');
  return m ? Number(m[1]) : null;
}

function titleIdFromHref(href) {
  var m = /\/watch\/(\d+)/.exec(href || '');
  return m ? Number(m[1]) : null;
}

function normalizeFile(f) {
  return {
    id: f.id,
    titleId: orNull(f.titleId),
    season: orNull(f.season),
    episode: orNull(f.episode),
    episodeTitle: orNull(f.episodeTitle),
    episodeOverview: orNull(f.episodeOverview),
    stillPath: orNull(f.stillPath),
    airDate: orNull(f.airDate),
    container: orNull(f.container),
    quality: orNull(f.quality),
    codec: orNull(f.codec),
    size: orNull(f.size),
    durationSec: orNull(f.durationSec),
    addedAt: orNull(f.addedAt)
  };
}

function normalizeSummary(t) {
  return {
    id: t.id,
    kind: orNull(t.kind),
    title: t.title,
    year: orNull(t.year),
    posterPath: orNull(t.posterPath),
    backdropPath: orNull(t.backdropPath),
    rating: orNull(t.rating),
    genres: parseGenres(t.genres),
    runtime: orNull(t.runtime),
    overview: orNull(t.overview),
    quality: orNull(t.quality),
    addedAt: orNull(t.addedAt)
  };
}

/* Groups episode files into seasons: [{season, episodes}], both sorted by number.
 * Files without a season (a movie's file) are left out, so a movie gives []. */
export function groupBySeason(files) {
  var bySeason = {};
  var numbers = [];
  for (var i = 0; i < files.length; i++) {
    var f = files[i];
    if (f.season == null) continue;
    if (!bySeason[f.season]) {
      bySeason[f.season] = [];
      numbers.push(f.season);
    }
    bySeason[f.season].push(f);
  }
  numbers.sort(function (a, b) { return a - b; });
  return numbers.map(function (n) {
    var episodes = bySeason[n].slice().sort(function (a, b) {
      return (a.episode || 0) - (b.episode || 0);
    });
    return { season: n, episodes: episodes };
  });
}

/* --- Pages -------------------------------------------------------------------------- */

/* /watch/{titleId}[?e={fileId}]: what the player needs.
 * Returns {titleId, titleName, fileId, fileExt, poster, transcodeMode, resumeAt,
 *          subtitles:[{id, src, lang, label}], nextEpisode|null, episodes:[file]}.
 * nextEpisode is {titleId, fileId, href, heading, subheading, thumb}. episodes is [] for a movie. */
export function parseWatchPage(html) {
  var rows = readFlightRows(html);
  var players = findAll(rows, isPlayerProps);
  if (players.length === 0) {
    throw new DflixParseError('watch page: player data not found (' + rows.length + ' rows read)');
  }
  var p = players[0];
  var lists = findAll(rows, function (x) { return isFileList(x, p.titleId); });

  var next = null;
  if (isObject(p.nextEpisode) && p.nextEpisode.href) {
    next = {
      titleId: titleIdFromHref(p.nextEpisode.href),
      fileId: fileIdFromHref(p.nextEpisode.href),
      href: p.nextEpisode.href,
      heading: orNull(p.nextEpisode.heading),
      subheading: orNull(p.nextEpisode.subheading),
      thumb: orNull(p.nextEpisode.thumb)
    };
  }

  var subtitles = Array.isArray(p.subtitles) ? p.subtitles.map(function (s) {
    return { id: s.id, src: s.src, lang: orNull(s.lang), label: orNull(s.label) };
  }) : [];

  return {
    titleId: p.titleId,
    titleName: orNull(p.titleName),
    fileId: p.fileId,
    fileExt: orNull(p.fileExt),
    poster: orNull(p.poster),
    transcodeMode: orNull(p.transcodeMode),
    resumeAt: typeof p.resumeAt === 'number' ? p.resumeAt : null,
    subtitles: subtitles,
    nextEpisode: next,
    episodes: lists.length ? lists[0].map(normalizeFile) : []
  };
}

/* /title/{titleId}: the title's details and all its files.
 * Returns {id, kind, title, year, overview, tagline, posterPath, backdropPath, rating,
 *          genres:[], runtime, certification, originalLanguage, trailerKey,
 *          files:[file], seasons:[{season, episodes}]}. */
export function parseTitlePage(html) {
  var rows = readFlightRows(html);
  var records = findAll(rows, isTitleRecord);
  if (records.length === 0) {
    throw new DflixParseError('title page: title record not found (' + rows.length + ' rows read)');
  }
  var t = records[0];
  var files = t.files;
  if (!isFileList(files, t.id)) {
    // Files may be moved out of the record into a separate reference: look for them by shape.
    var lists = findAll(rows, function (x) { return isFileList(x, t.id); });
    files = lists.length ? lists[0] : [];
  }
  files = files.map(normalizeFile);

  return {
    id: t.id,
    kind: t.kind,
    title: t.title,
    year: orNull(t.year),
    overview: orNull(t.overview),
    tagline: orNull(t.tagline),
    posterPath: orNull(t.posterPath),
    backdropPath: orNull(t.backdropPath),
    rating: orNull(t.rating),
    genres: parseGenres(t.genres),
    runtime: orNull(t.runtime),
    certification: orNull(t.certification),
    originalLanguage: orNull(t.originalLanguage),
    trailerKey: orNull(t.trailerKey),
    files: files,
    seasons: groupBySeason(files)
  };
}

/* Any page's rows of titles, in page order: [{label, moreHref, titles:[summary]}].
 * The home page has "Recently Added", "Trending Now", "Movies", "Shows in Hindi"...;
 * title and watch pages have "Recommended" and "More like this". */
export function parseRails(html) {
  var rows = readFlightRows(html);
  var rails = findAll(rows, isRail);
  var seen = {};
  var out = [];
  for (var i = 0; i < rails.length; i++) {
    var r = rails[i];
    if (seen[r.label]) continue;
    var titles = r.titles.filter(function (t) {
      return isObject(t) && typeof t.id === 'number' && typeof t.title === 'string';
    });
    if (titles.length === 0) continue;
    seen[r.label] = true;
    var more = typeof r.moreHref === 'string' && r.moreHref.charAt(0) === '/' ? r.moreHref : null;
    out.push({ label: r.label, moreHref: more, titles: titles.map(normalizeSummary) });
  }
  return out;
}
