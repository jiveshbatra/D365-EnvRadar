(function () {
  'use strict';
  var M = ENVRADAR, V = ENVRADARVIEWS;
  var grid = document.getElementById('grid');
  var cfg = null, sw = null;

  function ui() {
    V.renderCards(grid, cfg);
    var t = document.getElementById('q').value.trim().toLowerCase();
    Array.prototype.forEach.call(grid.querySelectorAll('.card'), function (c) { c.classList.toggle('hidden', !!t && c.dataset.search.indexOf(t) === -1); });
  }

  M.load(function (c) {
    cfg = c;
    sw = V.bindSwitcher({
      cfg: cfg, input: document.getElementById('url'), found: document.getElementById('found'),
      sameWrap: document.getElementById('sameWrap'), same: document.getElementById('same'),
      targets: document.getElementById('targets'), res: document.getElementById('res')
    });
    ui();
  });
  M.onChange(function (c) {
    cfg = c;
    // rebind with the new settings
    var box = document.getElementById('url').cloneNode(true), same = document.getElementById('same').cloneNode(true);
    document.getElementById('url').replaceWith(box); document.getElementById('same').replaceWith(same);
    sw = V.bindSwitcher({
      cfg: cfg, input: box, found: document.getElementById('found'),
      sameWrap: document.getElementById('sameWrap'), same: same,
      targets: document.getElementById('targets'), res: document.getElementById('res')
    });
    ui();
  });

  document.getElementById('q').addEventListener('input', ui);
  document.getElementById('settings').addEventListener('click', function (e) { e.preventDefault(); chrome.runtime.openOptionsPage(); });

  // Optional: ask before this tab is closed by accident (only after you click on the page once)
  // Chrome ignores (and logs a warning for) the prompt unless the page has had a click or key press.
  var touched = false;
  ['pointerdown', 'keydown'].forEach(function (t) {
    window.addEventListener(t, function () { touched = true; }, { capture: true, once: true });
  });
  window.addEventListener('beforeunload', function (ev) {
    if (touched && cfg && cfg.launcher.closeWarning) { ev.preventDefault(); ev.returnValue = ''; }
  });
})();
