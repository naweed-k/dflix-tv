/* The TizenBrew helper as seen from the app (TizenBrew-specific: only src/app.js imports this).
 * service.js, TizenBrew's serviceFile, listens on the TV at 127.0.0.1:8097 and loads helper code
 * from this repo at the commit the app asks for. Plain ES2017. */

export var HELPER_BASE = 'http://127.0.0.1:8097';

/* The commit in the app's own script URL (.../dflix-tv@<40 hex>/dist/app.js), or null. */
export function commitFromScriptUrl(src) {
  var m = /\/gh\/naweed-k\/dflix-tv@([0-9a-f]{40})\//.exec(String(src || ''));
  return m ? m[1] : null;
}

/* status(), load(sha) and probe() each give a Promise of the helper's JSON, or reject with an
 * Error whose message reads well on the TV. */
export function createHelperClient(fetchFn, base) {
  base = base || HELPER_BASE;
  function call(path) {
    return fetchFn(base + path).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (text) {
          throw new Error('helper answered ' + res.status + ': ' + text.trim());
        });
      }
      return res.json();
    }, function (e) {
      throw new Error('helper not reachable (' + (e && e.message ? e.message : String(e)) + ')');
    });
  }
  return {
    status: function () { return call('/status'); },
    load: function (sha) { return call('/load?sha=' + encodeURIComponent(sha)); },
    probe: function () { return call('/probe'); }
  };
}
