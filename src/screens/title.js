/* Title: backdrop, details, Play, and for shows a row of season tabs and that season's
 * episodes; then "More like this". Focusing a season tab shows its episodes (no Enter
 * needed). Play hands a file to ctx.play, which Phase 3 turns into the player. */

import { h, clear, lazyImg, loadImages } from '../ui/dom.js';
import { posterCard, cardRow, runtimeText } from '../ui/cards.js';
import { log } from '../ui/log.js';

/* dflix keeps specials as season 0. Shown last, as "Specials", so a show opens on its first
 * real season (the parser keeps dflix's numeric order). */
export function orderSeasons(seasons) {
  var real = [];
  var specials = [];
  (seasons || []).forEach(function (s) { (s.season === 0 ? specials : real).push(s); });
  return real.concat(specials);
}

export function seasonLabel(n) {
  return n === 0 ? 'Specials' : 'Season ' + n;
}

// The bits of the meta line, in order: year, rating, certification, length, genres.
export function titleMeta(t) {
  var out = [];
  if (t.year) out.push(String(t.year));
  if (typeof t.rating === 'number' && t.rating > 0) out.push('★ ' + t.rating.toFixed(1));
  if (t.certification) out.push(t.certification);
  var count = (t.seasons || []).filter(function (s) { return s.season !== 0; }).length;
  if (t.kind === 'tv' && t.seasons && t.seasons.length) {
    if (count) out.push(count + (count === 1 ? ' season' : ' seasons'));
  } else if (t.runtime) {
    out.push(runtimeText(t.runtime));
  }
  if (t.genres && t.genres.length) out.push(t.genres.join(', '));
  return out;
}

/* What Play starts: a show's first episode (of the first real season; a special only when
 * there is nothing else), or a movie's file. null when there are no files. */
export function defaultFile(t) {
  var seasons = orderSeasons(t.seasons);
  if (seasons.length && seasons[0].episodes.length) return seasons[0].episodes[0];
  return t.files && t.files.length ? t.files[0] : null;
}

// "S1 E2" for an episode file, '' for a movie's file.
export function episodeCode(f) {
  if (f.season == null) return '';
  return 'S' + f.season + (f.episode != null ? ' E' + f.episode : '');
}

export function titleScreen(ctx, summary) {
  var body = h('div.title-body');
  // Search results carry no backdrop, so it may only arrive with the full title.
  var backdrop = h('img.backdrop', { alt: '', style: 'display:none' });
  var el = h('div.screen.title', { data: { scroll: 'y' } }, [backdrop, h('div.backdrop-fade'), body]);
  function showBackdrop(path) {
    if (!path || backdrop.style.display === '') return;
    backdrop.src = ctx.client.imageUrl('backdrop', path);
    backdrop.style.display = '';
  }
  showBackdrop(summary.backdropPath);
  var screen;
  var t = null;

  function play(file) {
    ctx.play(t, file);
  }

  function header(data, loading) {
    var playBtn = null;
    var file = loading ? null : defaultFile(data);
    if (file) {
      playBtn = h('div.btn.primary', {
        text: 'Play' + (episodeCode(file) ? ' ' + episodeCode(file) : ''),
        select: function () { play(file); }
      });
    }
    return h('div.details', null, [
      h('h1', { text: data.title }),
      data.tagline ? h('div.tagline', { text: data.tagline }) : null,
      h('div.meta', null, titleMeta(data).map(function (m) { return h('span', { text: m }); })),
      data.overview ? h('div.overview', { text: data.overview }) : null,
      loading ? h('div.note', { text: 'Loading…', style: 'margin-left:0' }) : null,
      !loading && !file ? h('div.note', { text: 'No playable files.', style: 'margin-left:0' }) : null,
      playBtn ? h('div.buttons', null, playBtn) : null
    ]);
  }

  function episodeCard(f) {
    var url = ctx.client.imageUrl('still', f.stillPath);
    return h('div.card.wide.ep', { select: function () { play(f); } }, [
      h('div.art', null, [
        url ? lazyImg('still', url, '') : h('div.noart', { text: episodeCode(f) }),
        h('div.ep-num', { text: episodeCode(f) })
      ]),
      h('div.label', { text: f.episodeTitle || ('Episode ' + f.episode) })
    ]);
  }

  function seasonBlock(data) {
    var episodesRow = h('div.row-items', { data: { group: 'episodes', trap: 'x', scroll: 'x', enter: 'first' } });
    var chips = [];
    var shown = null;
    function show(season, chip) {
      if (shown === season) return;
      shown = season;
      chips.forEach(function (c) { c.classList.remove('current'); });
      chip.classList.add('current');
      clear(episodesRow);
      episodesRow.scrollLeft = 0;
      ctx.focus.forget(episodesRow);
      season.episodes.forEach(function (f) { episodesRow.appendChild(episodeCard(f)); });
      loadImages(episodesRow);
    }
    var seasons = orderSeasons(data.seasons);
    seasons.forEach(function (s) {
      var chip = h('div.chip', {
        text: seasonLabel(s.season),
        focusable: true,
        focus: function () { show(s, chip); }
      });
      chips.push(chip);
    });
    if (chips.length) show(seasons[0], chips[0]);
    return h('div.seasons', null, [
      h('div.chips', { data: { group: 'seasons', trap: 'x', scroll: 'x' } }, chips),
      h('section.row', null, episodesRow)
    ]);
  }

  function render(data, loading) {
    clear(body);
    body.appendChild(header(data, loading));
    if (loading) return;
    if (data.kind === 'tv' && data.seasons.length) body.appendChild(seasonBlock(data));
    (data.rails || []).forEach(function (r) {
      var row = cardRow(r.label, r.titles.map(function (x) { return posterCard(ctx, x); }));
      body.appendChild(row);
      // After the details and episodes have had their turn.
      setTimeout(function () { loadImages(row); }, 1500);
    });
  }

  function load() {
    return ctx.client.title(summary.id).then(function (data) {
      t = data;
      showBackdrop(data.backdropPath);
      render(data, false);
      log('title ' + data.id + ': ' + data.title + ', ' + data.files.length + ' files');
      var btn = body.querySelector('.btn.primary');
      if (ctx.router.top() === screen && btn) ctx.focus.focus(btn);
    }).catch(function (e) {
      log('title ' + summary.id + ' failed: ' + e.message);
      clear(body);
      var retry = h('div.btn', { text: 'Retry', select: function () { render(summary, true); load(); } });
      body.appendChild(h('div.details', null, [
        h('h1', { text: summary.title }),
        h('div.note.error', { text: 'Could not load this title: ' + e.message, style: 'margin-left:0' }),
        retry
      ]));
      if (ctx.router.top() === screen) ctx.focus.focus(retry);
    });
  }

  render(summary, true);
  screen = {
    name: 'title',
    el: el,
    firstFocus: function () { return body.querySelector('.focusable'); }
  };
  load();
  return screen;
}
