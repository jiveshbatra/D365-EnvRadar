(function () {
  'use strict';
  var M = ENVRADAR;
  var cfg = null;
  var $ = function (id) { return document.getElementById(id); };

  var FEATURES = [
    ['headerTint', 'Colour the top bar', 'Tints the maker portal and CRM header in the environment colour.'],
    ['headerPill', 'Name in the top bar', 'A small label with the environment name.'],
    ['tabTag', 'Name in the tab title', 'Shows [SIT] in front of the tab title.'],
    ['switchButton', 'Switch env button', 'Button on pages and Ctrl+Shift+E to open the same page in another environment.'],
    ['prodWarning', 'Ask before risky clicks in Production', 'A confirm box for the warning words below.'],
    ['prodHighlight', 'Outline risky buttons in Production', 'Red outline on buttons with the warning words.'],
    ['adminLinks', 'Admin quick links (Dev Tools)', 'Dev Tools button and toolbar popup tiles: plug-in trace logs, system jobs, audit, solutions, security roles and more for the current environment.'],
    ['recordTools', 'Record toolbox', 'Copy the record link, ID, table name or Web API address of the open record, or open its data as JSON. Works in the Dynamics app.'],
    ['setupPrompt', 'Offer to add new environments', 'When you open a Dynamics 365 or maker portal page that is not set up yet, a card offers to add it in one click.'],
    ['recentRecords', 'Remember recent records', 'Keeps the last 5 records you opened in each environment (table, ID and name) so you can open them again. Stored only in this browser. Use Clear below to delete the list.'],
    ['iconOpensPanel', 'Toolbar icon opens the side panel', 'Clicking the toolbar icon opens the side panel instead of the small popup. Turn off to get the popup back. Needs Chrome 116 or newer.']
  ];
  var LFEATURES = [
    ['openOnStartup', 'Open the launcher when Chrome starts', ''],
    ['pinOnStartup', 'Pin it as a tab', 'Pinned tabs are hard to close by accident.'],
    ['closeWarning', 'Ask before closing the launcher tab', '']
  ];

  function msg(t, err) { $('msg').textContent = t; $('msg').className = 'msg' + (err ? ' err' : ''); if (!err) setTimeout(function () { if ($('msg').textContent === t) $('msg').textContent = ''; }, 3000); }

  function toggles(box, list, obj) {
    box.innerHTML = '';
    list.forEach(function (f) {
      var l = document.createElement('label'); l.className = 'tg';
      l.innerHTML = '<input type="checkbox"><span><b></b><small></small></span>';
      l.querySelector('input').checked = !!obj[f[0]];
      l.querySelector('input').dataset.k = f[0];
      l.querySelector('b').textContent = f[1];
      l.querySelector('small').textContent = f[2];
      box.appendChild(l);
    });
  }
  function readToggles(box, obj) {
    Array.prototype.forEach.call(box.querySelectorAll('input'), function (i) { obj[i.dataset.k] = i.checked; });
  }

  function envCard(e) {
    var n = $('envTpl').content.firstElementChild.cloneNode(true);
    n.style.setProperty('--c', e.color);
    Array.prototype.forEach.call(n.querySelectorAll('[data-k]'), function (i) {
      if (i.type === 'checkbox') i.checked = !!e[i.dataset.k]; else i.value = e[i.dataset.k] || '';
    });
    n.querySelector('[data-k=color]').addEventListener('input', function (ev) { n.style.setProperty('--c', ev.target.value); });
    n.querySelector('[data-a=paste]').addEventListener('input', function (ev) {
      var r = M.fromLink(ev.target.value);
      if (!r) { if (/^https?:\/\/\S{8,}/.test(ev.target.value.trim())) msg('That link was not recognised. Use a maker portal or Dynamics link.', true); return; }
      Object.keys(r).forEach(function (k) { var i = n.querySelector('[data-k=' + k + ']'); if (i) i.value = r[k]; });
      ev.target.value = '';
      msg('Filled in from the link. Remember to save.');
    });
    n.querySelector('[data-a=del]').addEventListener('click', function () { n.remove(); });
    n.querySelector('[data-a=up]').addEventListener('click', function () { if (n.previousElementSibling) n.parentNode.insertBefore(n, n.previousElementSibling); });
    n.querySelector('[data-a=down]').addEventListener('click', function () { if (n.nextElementSibling) n.parentNode.insertBefore(n.nextElementSibling, n); });
    return n;
  }

  // Master switch: saved straight away, the rest of the form is left as it is.
  function showMaster() {
    $('master').checked = cfg.enabled;
    $('masterState').textContent = cfg.enabled ? 'On' : 'Off';
    document.body.classList.toggle('all-off', !cfg.enabled);
  }
  $('master').addEventListener('change', function () {
    var on = $('master').checked;
    M.load(function (stored) {
      stored.enabled = on; cfg.enabled = on;
      M.save(stored, function (ok) { if (ok === false) { $('master').checked = !on; cfg.enabled = !on; msg('Could not save. Try again.', true); return; } showMaster(); msg(on ? 'D365 EnvRadar is on again.' : 'D365 EnvRadar is turned off. Pages will look normal after a moment.'); });
    });
  });
  var dirty = false;
  document.addEventListener('input', function (ev) { if (ev.target && ev.target.id !== 'importFile') dirty = true; });
  document.addEventListener('click', function (ev) { if (ev.target && ev.target.closest && ev.target.closest('[data-a=del],[data-a=up],[data-a=down],#add')) dirty = true; });
  // What this page last showed or saved. Used to tell its own saves apart from changes made elsewhere.
  var baseEnvs = '', ownSave = '';
  M.onChange(function (c) {
    if (!cfg) return;
    if (c.enabled !== cfg.enabled) { cfg.enabled = c.enabled; showMaster(); }
    var now = JSON.stringify(c.envs);
    if (now === ownSave || now === baseEnvs) return; // our own save, or nothing changed
    // An environment was added or removed somewhere else (setup card, welcome page, another Settings tab).
    if (!dirty) { show(c); msg('Settings were updated from another tab.'); }
    else msg('Settings changed in another tab. When you save, you will be asked before they are replaced.', true);
  });

  function show(c) {
    cfg = c; baseEnvs = JSON.stringify(c.envs);
    showMaster();
    $('envs').innerHTML = '';
    cfg.envs.forEach(function (e) { $('envs').appendChild(envCard(e)); });
    toggles($('toggles'), FEATURES, cfg.features);
    toggles($('ltoggles'), LFEATURES, cfg.launcher);
    $('words').value = cfg.warnWords.join(', ');
    ['makerPillLeft', 'makerBarHeight', 'crmPillLeft', 'crmBarHeight'].forEach(function (k) { $(k).value = cfg.layout[k]; });
    $('makerHost').value = cfg.launcher.makerHost;
    $('flowHost').value = cfg.launcher.flowHost;
  }

  function collect() {
    var out = JSON.parse(JSON.stringify(cfg));
    out.envs = Array.prototype.map.call($('envs').children, function (n) {
      var e = {};
      Array.prototype.forEach.call(n.querySelectorAll('[data-k]'), function (i) { e[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value; });
      return e;
    });
    readToggles($('toggles'), out.features);
    readToggles($('ltoggles'), out.launcher);
    out.warnWords = $('words').value.split(',');
    ['makerPillLeft', 'makerBarHeight', 'crmPillLeft', 'crmBarHeight'].forEach(function (k) { out.layout[k] = $(k).value; });
    out.launcher.makerHost = $('makerHost').value;
    out.launcher.flowHost = $('flowHost').value;
    return out;
  }

  function problems(raw, clean) {
    var p = [], names = {}, hosts = {}, ids = {};
    raw.envs.forEach(function (e, i) {
      var c = clean.envs[i];
      if (!c) return;
      var n = c.name;
      if (names[n.toLowerCase()]) p.push('Two environments are called "' + n + '".');
      names[n.toLowerCase()] = 1;
      if (c.crmHost && hosts[c.crmHost]) p.push(n + ' and ' + hosts[c.crmHost] + ' have the same CRM address.');
      if (c.crmHost) hosts[c.crmHost] = n;
      if (c.makerId && ids[c.makerId]) p.push(n + ' and ' + ids[c.makerId] + ' have the same environment ID.');
      if (c.makerId) ids[c.makerId] = n;
      if (String(e.makerId).trim() && !c.makerId) p.push(n + ': the environment ID is not a valid ID.');
      if (String(e.crmApp).trim() && !c.crmApp) p.push(n + ': the app ID is not a valid ID.');
      if (String(e.crmHost).trim() && !c.crmHost) p.push(n + ': the CRM address is not valid.');
      if (!c.makerId && !c.crmHost) p.push(n + ': add an environment ID or a CRM address, or it will never match a page.');
    });
    return p;
  }

  $('add').addEventListener('click', function () {
    if ($('envs').children.length >= M.MAX_ENVS) { msg('You can have up to ' + M.MAX_ENVS + ' environments. Remove one first.', true); return; }
    var e = M.normalizeEnv({ name: 'New environment' });
    e.label = ''; // filled from the name when you save, unless you type one
    var n = envCard(e);
    n.querySelector('[data-k=label]').placeholder = 'same as name';
    $('envs').appendChild(n);
    n.querySelector('[data-k=name]').select();
  });

  $('save').addEventListener('click', function () {
    var raw = collect();
    if (raw.envs.length > M.MAX_ENVS) { msg('You can have up to ' + M.MAX_ENVS + ' environments. Remove ' + (raw.envs.length - M.MAX_ENVS) + ' before saving.', true); return; }
    var clean = M.normalize(raw), p = problems(raw, clean);
    if (p.length) { msg(p.join(' '), true); return; }
    // If another tab changed the environment list since this page loaded, ask before replacing it.
    M.load(function (stored) {
      if (JSON.stringify(stored.envs) !== baseEnvs &&
        !confirm('The environment list was changed in another tab since you opened this page. Save anyway and replace it with what is on this page?')) return;
      ownSave = JSON.stringify(clean.envs);
      M.save(clean, function (ok) {
        if (ok === false) { ownSave = ''; msg('Could not save. Try again.', true); return; }
        dirty = false; show(clean); msg('Saved.');
      });
    });
  });

  $('export').addEventListener('click', function () {
    var data = JSON.stringify(M.normalize(collect()), null, 2);
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'envradar-settings.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });
  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function (ev) {
    var f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    if (f.size > 1000000) { msg('That file is too big to be a settings file.', true); return; }
    var r = new FileReader();
    r.onload = function () {
      var data;
      try { data = JSON.parse(r.result); } catch (e) { msg('That file is not a settings file.', true); return; }
      if (!data || !Array.isArray(data.envs) || !data.envs.length) { msg('That file has no environments in it.', true); return; }
      var clean = M.uniqueNames(M.normalize(data));
      clean.enabled = cfg.enabled; // the on/off switch is yours, not the file's
      var bad = problems({ envs: clean.envs }, clean).filter(function (t) { return !/will never match/.test(t); });
      if (bad.length) { msg('That file has problems: ' + bad.join(' '), true); return; }
      if (!confirm('Replace your current settings with the ' + clean.envs.length + ' environment' + (clean.envs.length === 1 ? '' : 's') + ' in this file?')) return;
      ownSave = JSON.stringify(clean.envs);
      M.save(clean, function (ok) { if (ok === false) { ownSave = ''; msg('Could not save. Try again.', true); return; } dirty = false; show(clean); var cut = data.envs.length - clean.envs.length; msg('Imported ' + clean.envs.length + ' environment' + (clean.envs.length === 1 ? '' : 's') + '.' + (cut > 0 ? ' ' + cut + ' more were left out because the limit is 24 environments.' : ''), cut > 0); });
    };
    r.onerror = function () { msg('Could not read that file.', true); };
    r.readAsText(f);
  });
  $('clearRecent').addEventListener('click', function () { M.clearRecent(function () { msg('Recent records cleared.'); }); });
  $('reset').addEventListener('click', function () {
    if (!confirm('Remove all environments and settings?')) return;
    var clean = M.normalize(null);
    var o = {}; o[M.IGNORE_KEY] = {};
    try { chrome.storage.local.set(o); M.clearRecent(); } catch (e) { /* ignore */ }
    ownSave = JSON.stringify(clean.envs);
    M.save(clean, function (ok) { if (ok === false) { ownSave = ''; msg('Could not reset. Try again.', true); return; } dirty = false; show(clean); msg('Everything was reset.'); });
  });

  M.load(show);
})();
