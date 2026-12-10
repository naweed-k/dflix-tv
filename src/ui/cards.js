/* Cards and rows shared by the screens. ctx is the app context (see src/app.js). */

import { h, lazyImg } from './dom.js';

/* A poster card for a title summary {id, title, year, posterPath}. options:
 * progress (0..100, draws a bar), focus (callback), select (default: open the title). */
export function posterCard(ctx, t, options) {
  options = options || {};
  var url = ctx.client.imageUrl('poster', t.posterPath);
  var art = h('div.art', null, [
    url ? lazyImg('poster', url, '') : h('div.noart', { text: t.title }),
    typeof options.progress === 'number'
      ? h('div.progress', null, h('div', { style: 'width:' + Math.max(0, Math.min(100, options.progress)) + '%' }))
      : null
  ]);
  return h('div.card', {
    select: options.select || function () { ctx.openTitle(t); },
    focus: options.focus,
    data: { id: t.id }
  }, [art, h('div.label', { text: t.title + (t.year ? ' (' + t.year + ')' : '') })]);
}

/* A labelled row of cards that scrolls sideways and remembers its place. */
export function cardRow(label, cards) {
  return h('section.row', null, [
    label ? h('h2', { text: label }) : null,
    h('div.row-items', { data: { group: 'row', trap: 'x', scroll: 'x' } }, cards)
  ]);
}

// "2h 49m" from minutes.
export function runtimeText(minutes) {
  if (!(minutes > 0)) return '';
  var hrs = Math.floor(minutes / 60);
  var mins = minutes % 60;
  return ((hrs ? hrs + 'h ' : '') + (mins ? mins + 'm' : '')).trim();
}
