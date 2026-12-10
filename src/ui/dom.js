/* Tiny DOM helper. h('div.card.big', { text: 'Hi', select: fn }, [children]) makes an element.
 * Props: text, style (cssText), data (object -> data-*), select (Enter on a focusable),
 * focus (called when it gets focus); other props become attributes. An element with
 * select or focusable: true gets the "focusable" class, which the focus engine looks for.
 * Plain ES2017 (Chromium 76). */

export function h(tag, props, children) {
  var parts = tag.split('.');
  var el = document.createElement(parts[0] || 'div');
  if (parts.length > 1) el.className = parts.slice(1).join(' ');
  props = props || {};
  Object.keys(props).forEach(function (k) {
    var v = props[k];
    if (v === null || v === undefined || v === false) return;
    if (k === 'text') el.textContent = String(v);
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'data') Object.keys(v).forEach(function (d) { el.setAttribute('data-' + d, String(v[d])); });
    else if (k === 'select') { el.dflixSelect = v; el.classList.add('focusable'); }
    else if (k === 'focus') el.dflixFocus = v;
    else if (k === 'focusable') el.classList.add('focusable');
    else el.setAttribute(k, v === true ? '' : String(v));
  });
  append(el, children);
  return el;
}

export function append(el, children) {
  if (children === null || children === undefined || children === false) return el;
  if (!Array.isArray(children)) children = [children];
  children.forEach(function (c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  });
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/* An <img> that loads later: the URL waits in data-src until loadImages() is called on an
 * ancestor. Lets a screen load artwork only for the rows near the focus. */
export function lazyImg(cls, url, alt) {
  var img = h('img.' + cls, { alt: alt || '' });
  if (url) img.setAttribute('data-src', url);
  return img;
}

export function loadImages(container) {
  if (!container) return;
  var imgs = container.querySelectorAll('img[data-src]');
  for (var i = 0; i < imgs.length; i++) {
    imgs[i].src = imgs[i].getAttribute('data-src');
    imgs[i].removeAttribute('data-src');
  }
}
