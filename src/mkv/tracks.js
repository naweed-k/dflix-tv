/* Reads the audio tracks from the start of an MKV (Matroska) file, and edits that header without
 * changing its size, so byte ranges and seeking through the rest of the file stay valid.
 *
 * An MKV is a tree of EBML elements: an id, a size, then the content. The header we need is
 * EBML header, then Segment, whose children include Tracks (one TrackEntry per track).
 * Offsets returned here are absolute positions in the bytes given.
 *
 * Edits (patchAudio):
 *  - 'first':   reorder the audio TrackEntry blocks so the chosen one takes the first audio slot.
 *  - 'default': set FlagDefault to 1 on the chosen track and 0 on the other audio tracks. A track
 *               with no FlagDefault counts as default, so a 3-byte FlagDefault is added to it;
 *               those bytes come out of the Void (padding) right after Tracks.
 *  - 'both':    'first', then 'default'. */

var ID_EBML = 0x1a45dfa3;
var ID_SEGMENT = 0x18538067;
var ID_TRACKS = 0x1654ae6b;
var ID_TRACK_ENTRY = 0xae;
var ID_TRACK_NUMBER = 0xd7;
var ID_TRACK_TYPE = 0x83;
var ID_CODEC = 0x86;
var ID_LANGUAGE = 0x22b59c;
var ID_LANGUAGE_BCP47 = 0x22b59d;
var ID_FLAG_DEFAULT = 0x88;
var ID_VOID = 0xec;

var AUDIO = 2;

/* Width of a vint from its first byte (1 to 8), or 0 when the byte is invalid. */
function vintWidth(first) {
  for (var w = 1; w <= 8; w++) {
    if (first & (0x100 >> w)) return w;
  }
  return 0;
}

/* An element header at pos: {id, idLen, size (null = unknown), sizeLen, dataStart, end}, or null
 * when the header isn't complete inside bytes or isn't valid EBML. */
function readHeader(bytes, pos) {
  if (pos >= bytes.length) return null;
  var idLen = vintWidth(bytes[pos]);
  if (!idLen || idLen > 4 || pos + idLen >= bytes.length) return null;
  var id = 0;
  for (var i = 0; i < idLen; i++) id = id * 256 + bytes[pos + i];
  var sp = pos + idLen;
  var sizeLen = vintWidth(bytes[sp]);
  if (!sizeLen || sp + sizeLen > bytes.length) return null;
  var value = bytes[sp] & (0xff >> sizeLen);
  var allOnes = value === (0xff >> sizeLen);
  for (var j = 1; j < sizeLen; j++) {
    value = value * 256 + bytes[sp + j];
    if (bytes[sp + j] !== 0xff) allOnes = false;
  }
  var dataStart = sp + sizeLen;
  var size = allOnes ? null : value;
  return {
    id: id, idLen: idLen, size: size, sizeLen: sizeLen, start: pos, dataStart: dataStart,
    end: size === null ? null : dataStart + size
  };
}

/* The size as a vint of exactly `width` bytes; throws when it doesn't fit. */
function writeSize(value, width, what) {
  var max = Math.pow(2, 7 * width) - 2; // all ones means "unknown size"
  if (value < 0 || value > max) {
    throw new Error('the new size of ' + what + ' (' + value + ') does not fit in ' + width + ' byte(s)');
  }
  var out = new Array(width);
  for (var i = width - 1; i >= 0; i--) {
    out[i] = value % 256;
    value = Math.floor(value / 256);
  }
  out[0] |= 0x100 >> width;
  return out;
}

function readUint(bytes, from, to) {
  var v = 0;
  for (var i = from; i < to; i++) v = v * 256 + bytes[i];
  return v;
}

function readString(bytes, from, to) {
  var s = '';
  for (var i = from; i < to && bytes[i] !== 0; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

function readEntry(bytes, h) {
  var e = {
    start: h.start, end: h.end, dataStart: h.dataStart, sizeLen: h.sizeLen,
    number: null, type: null, codec: '', language: null, flagDefault: null,
    flagDefaultAt: null, flagDefaultSize: 0
  };
  var lang = null;
  var bcp47 = null;
  var pos = h.dataStart;
  while (pos < h.end) {
    var c = readHeader(bytes, pos);
    if (!c || c.end === null || c.end > h.end) return null;
    if (c.id === ID_TRACK_NUMBER) e.number = readUint(bytes, c.dataStart, c.end);
    else if (c.id === ID_TRACK_TYPE) e.type = readUint(bytes, c.dataStart, c.end);
    else if (c.id === ID_CODEC) e.codec = readString(bytes, c.dataStart, c.end);
    else if (c.id === ID_LANGUAGE) lang = readString(bytes, c.dataStart, c.end);
    else if (c.id === ID_LANGUAGE_BCP47) bcp47 = readString(bytes, c.dataStart, c.end);
    else if (c.id === ID_FLAG_DEFAULT) {
      // An empty FlagDefault takes the element's default value, 1.
      e.flagDefault = c.size === 0 ? 1 : (readUint(bytes, c.dataStart, c.end) ? 1 : 0);
      e.flagDefaultAt = c.size === 0 ? null : c.dataStart;
      e.flagDefaultSize = c.size;
    }
    pos = c.end;
  }
  // Matroska's default Language is "eng" when neither language element is present.
  e.language = bcp47 || lang || 'eng';
  return e;
}

/* The Tracks element and its entries, or null when it isn't complete inside bytes. */
export function readTracks(bytes) {
  var top = readHeader(bytes, 0);
  if (!top || top.id !== ID_EBML || top.end === null) return null;
  var seg = readHeader(bytes, top.end);
  if (!seg || seg.id !== ID_SEGMENT) return null;
  var segEnd = seg.end === null ? Infinity : seg.end;
  var pos = seg.dataStart;
  while (pos < segEnd) {
    var h = readHeader(bytes, pos);
    if (!h || h.end === null) return null; // cut off, or an unknown-size child (a Cluster) first
    if (h.id === ID_TRACKS) {
      if (h.end > bytes.length) return null;
      var entries = [];
      var p = h.dataStart;
      while (p < h.end) {
        var c = readHeader(bytes, p);
        if (!c || c.end === null || c.end > h.end) return null;
        if (c.id === ID_TRACK_ENTRY) {
          var e = readEntry(bytes, c);
          if (!e) return null;
          entries.push(e);
        }
        p = c.end;
      }
      var voidAfter = null;
      var v = readHeader(bytes, h.end);
      if (v && v.id === ID_VOID && v.end !== null && v.end <= bytes.length) {
        voidAfter = { start: v.start, end: v.end, sizeLen: v.sizeLen, idLen: v.idLen };
      }
      return {
        start: h.start, end: h.end, dataStart: h.dataStart, sizeLen: h.sizeLen,
        entries: entries, voidAfter: voidAfter
      };
    }
    pos = h.end;
  }
  return null;
}

/* The audio tracks in file order. A missing FlagDefault counts as default (1). */
export function audioTracks(info) {
  return info.entries
    .filter(function (e) { return e.type === AUDIO; })
    .map(function (e) {
      return { number: e.number, codec: e.codec, language: e.language, isDefault: e.flagDefault !== 0 };
    });
}

function mustRead(bytes) {
  var info = readTracks(bytes);
  if (!info) throw new Error('no complete Tracks element in the first ' + bytes.length + ' bytes');
  return info;
}

function moveFirst(bytes, chosen) {
  var info = mustRead(bytes);
  var audio = info.entries.filter(function (e) { return e.type === AUDIO; });
  var pick = audio.filter(function (e) { return e.number === chosen; })[0];
  var order = [pick].concat(audio.filter(function (e) { return e !== pick; }));
  var out = new Uint8Array(bytes);
  var read = info.dataStart; // where the next gap starts in bytes
  var write = info.dataStart; // where the next piece goes in out
  var k = 0;
  // Entries keep their slots; only the audio blocks swap places among the audio slots.
  // Anything between entries (a CRC or Void inside Tracks) is copied in its turn.
  info.entries.forEach(function (e) {
    var src = e.type === AUDIO ? order[k++] : e;
    out.set(bytes.subarray(read, e.start), write);
    write += e.start - read;
    out.set(bytes.subarray(src.start, src.end), write);
    write += src.end - src.start;
    read = e.end;
  });
  out.set(bytes.subarray(read, info.end), write);
  return out;
}

function setDefault(bytes, chosen) {
  var info = mustRead(bytes);
  var out = new Uint8Array(bytes);
  var grow = []; // audio entries that need a FlagDefault 0 added
  info.entries.forEach(function (e) {
    if (e.type !== AUDIO) return;
    var want = e.number === chosen ? 1 : 0;
    if (e.flagDefaultAt !== null) {
      for (var i = 0; i < e.flagDefaultSize; i++) out[e.flagDefaultAt + i] = 0;
      out[e.flagDefaultAt + e.flagDefaultSize - 1] = want;
    } else if (want === 0) {
      grow.push(e);
    } // a missing flag already means 1: nothing to add for the chosen track
  });
  if (!grow.length) return out;

  var added = grow.length * 3;
  var vd = info.voidAfter;
  if (!vd) throw new Error('no room: no Void follows Tracks to give the ' + added + ' bytes needed');
  var voidSize = vd.end - vd.start - vd.idLen - vd.sizeLen;
  if (voidSize < added) {
    throw new Error('no room: the Void after Tracks has ' + voidSize + ' bytes, ' + added + ' needed');
  }

  var src = new Uint8Array(out); // with the flags already flipped
  // Rebuild Tracks: the same children, with FlagDefault 0 appended to each entry in `grow`.
  var parts = [];
  var at = info.dataStart;
  info.entries.forEach(function (e) {
    parts.push(Array.from(src.subarray(at, e.start)));
    if (grow.indexOf(e) < 0) {
      parts.push(Array.from(src.subarray(e.start, e.end)));
    } else {
      var idLen = e.dataStart - e.sizeLen - e.start;
      parts.push(Array.from(src.subarray(e.start, e.start + idLen)));
      parts.push(writeSize(e.end - e.dataStart + 3, e.sizeLen, 'track ' + e.number));
      parts.push(Array.from(src.subarray(e.dataStart, e.end)));
      parts.push([ID_FLAG_DEFAULT, 0x81, 0]);
    }
    at = e.end;
  });
  parts.push(Array.from(src.subarray(at, info.end)));
  var content = [].concat.apply([], parts);

  var tracksIdLen = info.dataStart - info.sizeLen - info.start;
  var head = Array.from(src.subarray(info.start, info.start + tracksIdLen))
    .concat(writeSize(content.length, info.sizeLen, 'Tracks'));
  var voidHead = [ID_VOID].concat(writeSize(voidSize - added, vd.sizeLen, 'the Void'));
  var block = head.concat(content, voidHead);
  out.set(block, info.start);
  out.fill(0, info.start + block.length, vd.end); // the shorter Void's content
  return out;
}

/* A copy of bytes with the header edited so `chosenNumber` is the first and/or default audio
 * track. Same length as bytes. Throws an Error with a readable message when it can't. */
export function patchAudio(bytes, chosenNumber, mode) {
  if (mode !== 'first' && mode !== 'default' && mode !== 'both') {
    throw new Error('unknown mode ' + mode + ' (first, default or both)');
  }
  var info = mustRead(bytes);
  var found = info.entries.some(function (e) { return e.type === AUDIO && e.number === chosenNumber; });
  if (!found) throw new Error('no audio track ' + chosenNumber + ' in this file');
  var out = mode === 'default' ? bytes : moveFirst(bytes, chosenNumber);
  if (mode !== 'first') out = setDefault(out, chosenNumber);
  return out === bytes ? new Uint8Array(bytes) : out;
}
