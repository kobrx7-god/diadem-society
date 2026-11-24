/* Plays the cursor pack's two animated cursors (Busy.ani -> cursor:wait, Working.ani -> cursor:progress).
   Browsers can't play .ani files, so while one of those cursors is under the pointer this steps through
   its 16 frames by rewriting --cur-wait / --cur-progress on <html>. The frames come from one sprite sheet
   (/assets/cursor-anim.png, fetched the first time a busy cursor is needed) that is sliced with <canvas>.
   Without JS, or with prefers-reduced-motion, the static first frame from cursors.css stays.
   Every other cursor is pure CSS. */
(function () {
  'use strict';
  if (window.__odCursors || !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  window.__odCursors = true;

  var root = document.documentElement;
  var SHEET = '/assets/cursor-anim.png';   // 16 frames per row, 64px cells: row 0 = Busy, row 1 = Working
  var KINDS = { wait: { v: '--cur-wait', row: 0 }, progress: { v: '--cur-progress', row: 1 } };
  var FRAMES = 16, CELL = 64, STEP_MS = 60;
  var x = -1, y = -1, kind = '', frame = 0, timer = 0, lastMove = 0;
  var sheet = null, loading = false, failed = false, cache = {};

  // The pack's cursors keep their keyword as the fallback ("url(...) 16 16, wait"), which identifies them.
  function kindAt(px, py) {
    var el = px >= 0 ? document.elementFromPoint(px, py) : null;   // works for disabled controls too
    var m = el && /,\s*(wait|progress)\s*$/.exec(getComputedStyle(el).cursor || '');
    return m ? m[1] : '';
  }

  function loadSheet() {
    if (loading || failed) return;
    loading = true;
    var img = new Image();
    img.onload = function () { sheet = img; loading = false; check(); };
    img.onerror = function () { failed = true; loading = false; };   // stay on the static frame
    img.src = SHEET;
  }

  function slice(row, i, size) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(sheet, i * CELL, row * CELL, CELL, CELL, 0, 0, size, size);
    return c.toDataURL('image/png');
  }

  function framesFor(k) {   // [[1x, 2x], ...]
    if (!cache[k]) {
      cache[k] = [];
      for (var i = 0; i < FRAMES; i++) cache[k].push([slice(KINDS[k].row, i, CELL / 2), slice(KINDS[k].row, i, CELL)]);
    }
    return cache[k];
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = 0;
    if (kind) root.style.removeProperty(KINDS[kind].v);   // back to the static frame from cursors.css
    kind = '';
  }

  function start(k) {
    stop();
    if (!sheet) return loadSheet();
    // the stylesheet value tells us this browser's syntax (url / image-set / -webkit-image-set) and the hotspot
    var tpl = getComputedStyle(root).getPropertyValue(KINDS[k].v).trim();
    var hot = /\)\s*(\d+\s+\d+)\s*,\s*[a-z-]+\s*$/.exec(tpl);
    var fn = /^url\(/.test(tpl) ? '' : /^-webkit-image-set\(/.test(tpl) ? '-webkit-image-set' : /^image-set\(/.test(tpl) ? 'image-set' : null;
    if (!hot || fn === null) return;
    var frames = framesFor(k);
    kind = k; frame = 0;
    timer = setInterval(function () {
      if (kindAt(x, y) !== k) return stop();   // button re-enabled, pointer moved away, etc.
      frame = (frame + 1) % FRAMES;
      var f = frames[frame];
      root.style.setProperty(KINDS[k].v, (fn ? fn + '(url(' + f[0] + ') 1x, url(' + f[1] + ') 2x)' : 'url(' + f[0] + ')') + ' ' + hot[1] + ', ' + k);
    }, STEP_MS);
  }

  function check() {
    var k = kindAt(x, y);
    if (k !== kind) k ? start(k) : stop();
  }

  document.addEventListener('mousemove', function (e) {
    x = e.clientX; y = e.clientY;
    var now = Date.now();
    if (now - lastMove > 100) { lastMove = now; check(); }
  }, { passive: true, capture: true });

  // a click often flips a button to disabled+busy while the pointer stays put
  document.addEventListener('click', function (e) {
    x = e.clientX; y = e.clientY;
    setTimeout(check, 30);
  }, true);

  root.addEventListener('mouseleave', function () { x = y = -1; stop(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
})();
