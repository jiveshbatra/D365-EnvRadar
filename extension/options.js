(function () {
  'use strict';
  var M = MIMO;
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
    ['recordTools', 'Record toolbox', 'Copy the record link, ID, table name or Web API address of the open ticket, or open its data as JSON. Works in the Dynamics app.'],
    ['setupPrompt', 'Offer to add new environments', 'When you open a Dynamics 365 or maker portal page that is not set up yet, a card offers to add it in one click.']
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
      if (!r) { if (ev.target.value.trim()) msg('That link was not recognised. Use a maker portal or Dynamics link.', true); return; }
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
      M.save(stored, function () { showMaster(); msg(on ? 'D365 EnvRadar is on again.' : 'D365 EnvRadar is turned off. Pages will look normal after a moment.'); });
    });
  });
  M.onChange(function (c) { if (cfg && c.enabled !== cfg.enabled) { cfg.enabled = c.enabled; showMaster(); } });

  function show(c) {
    cfg = c;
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
    var p = [], names = {};
    raw.envs.forEach(function (e, i) {
      var c = clean.envs[i], n = c.name;
      if (names[n.toLowerCase()]) p.push('Two environments are called "' + n + '".');
      names[n.toLowerCase()] = 1;
      if (String(e.makerId).trim() && !c.makerId) p.push(n + ': the environment ID is not a valid ID.');
      if (String(e.crmApp).trim() && !c.crmApp) p.push(n + ': the app ID is not a valid ID.');
      if (String(e.crmHost).trim() && !c.crmHost) p.push(n + ': the CRM address is not valid.');
      if (!c.makerId && !c.crmHost) p.push(n + ': add an environment ID or a CRM address, or it will never match a page.');
    });
    return p;
  }

  $('add').addEventListener('click', function () {
    var e = M.normalizeEnv({ name: 'New environment' });
    e.label = ''; // filled from the name when you save, unless you type one
    var n = envCard(e);
    n.querySelector('[data-k=label]').placeholder = 'same as name';
    $('envs').appendChild(n);
    n.querySelector('[data-k=name]').select();
  });

  $('save').addEventListener('click', function () {
    var raw = collect(), clean = M.normalize(raw), p = problems(raw, clean);
    if (p.length) { msg(p.join(' '), true); return; }
    M.save(clean, function () { show(clean); msg('Saved.'); });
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
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var data;
      try { data = JSON.parse(r.result); } catch (e) { msg('That file is not a settings file.', true); return; }
      if (!data || !Array.isArray(data.envs)) { msg('That file has no environments in it.', true); return; }
      var clean = M.normalize(data);
      M.save(clean, function () { show(clean); msg('Imported ' + clean.envs.length + ' environments.'); });
    };
    r.readAsText(f);
    ev.target.value = '';
  });
  $('reset').addEventListener('click', function () {
    if (!confirm('Remove all environments and settings?')) return;
    var clean = M.normalize(null);
    M.save(clean, function () { show(clean); msg('Everything was reset.'); });
  });

  M.load(show);
})();
