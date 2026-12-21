(function () {
  'use strict';
  var M = ENVRADAR, cfg = null, items = [];
  var $ = function (id) { return document.getElementById(id); };

  function envs(n) { return n + (n === 1 ? ' environment' : ' environments'); }
  function msg(t, err) { $('msg').textContent = t; $('msg').className = 'msg' + (err ? ' err' : ''); }

  function showDone(title, envs) {
    $('done').classList.remove('hidden');
    $('doneTitle').textContent = title;
    $('doneList').innerHTML = '';
    envs.forEach(function (e) {
      var s = document.createElement('span'); s.className = 'pill';
      s.style.setProperty('--c', e.color); s.style.setProperty('--pt', M.textOn(e.color));
      s.textContent = e.name; $('doneList').appendChild(s);
    });
    $('done').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderFound() {
    var box = $('found');
    box.innerHTML = '';
    items = M.envsFromText(cfg, $('paste').value);
    var fresh = items.filter(function (i) { return i.isNew; });
    items.forEach(function (it) {
      var n = $('rowTpl').content.firstElementChild.cloneNode(true);
      var e = it.env;
      n.querySelector('.where').textContent = e.crmHost || ('Maker portal ' + e.makerId.slice(0, 8) + '...');
      n.querySelector('[data-k=color]').value = e.color;
      n.querySelector('[data-k=name]').value = e.name;
      n.querySelector('[data-k=prod]').checked = e.prod;
      if (!it.isNew) {
        n.classList.add('known');
        Array.prototype.forEach.call(n.querySelectorAll('input'), function (i) { i.disabled = true; });
        n.querySelector('.pr').textContent = 'already set up';
      } else {
        n.querySelector('[data-k=color]').addEventListener('input', function (ev) { e.color = ev.target.value.toUpperCase(); });
        n.querySelector('[data-k=name]').addEventListener('input', function (ev) { e.name = ev.target.value; e.label = ''; });
        n.querySelector('[data-k=prod]').addEventListener('change', function (ev) { e.prod = ev.target.checked; });
      }
      box.appendChild(n);
    });
    var txt = $('paste').value.trim();
    if (txt && !items.length) msg('No Dynamics 365 or maker portal links found in that text.', true);
    else msg('');
    $('addAll').classList.toggle('hidden', !fresh.length);
    $('addAll').textContent = fresh.length === 1 ? 'Add this environment' : 'Add these ' + fresh.length + ' environments';
  }

  $('paste').addEventListener('input', renderFound);

  $('addAll').addEventListener('click', function () {
    var fresh = items.filter(function (i) { return i.isNew; }), next = cfg;
    if (cfg.envs.length + fresh.length > M.MAX_ENVS) { msg('You can have up to ' + M.MAX_ENVS + ' environments. You have ' + cfg.envs.length + ', so you can add ' + Math.max(0, M.MAX_ENVS - cfg.envs.length) + ' more.', true); return; }
    var names = {};
    cfg.envs.forEach(function (e) { names[e.name.toLowerCase()] = 1; });
    for (var i = 0; i < fresh.length; i++) {
      var e = fresh[i].env;
      e.name = String(e.name || '').trim();
      if (!e.name) { msg('Give every environment a name.', true); return; }
      if (names[e.name.toLowerCase()]) { msg('Two environments are called "' + e.name + '". Rename one.', true); return; }
      names[e.name.toLowerCase()] = 1;
      next = M.addEnv(next, e, null);
    }
    M.save(next, function (ok) {
      if (ok === false) { msg('Could not save. Try again.', true); return; }
      cfg = next;
      $('paste').value = ''; renderFound();
      showDone(envs(fresh.length) + ' added', cfg.envs);
    });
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
      try { data = JSON.parse(r.result); } catch (e) { msg('That file is not a D365 EnvRadar settings file.', true); return; }
      if (!data || !Array.isArray(data.envs) || !data.envs.length) { msg('That file has no environments in it.', true); return; }
      if (cfg.envs.length && !confirm('This replaces the ' + envs(cfg.envs.length) + ' you already have. Continue?')) return;
      var clean = M.uniqueNames(M.normalize(data)), cut = data.envs.length - clean.envs.length;
      clean.enabled = cfg.enabled; // the on/off switch is yours, not the file's
      M.save(clean, function (ok) {
        if (ok === false) { msg('Could not save. Try again.', true); return; }
        cfg = clean; renderFound(); showDone('Imported ' + envs(clean.envs.length), clean.envs);
        if (cut > 0) msg(cut + ' more were left out because the limit is ' + M.MAX_ENVS + ' environments.', true);
      });
    };
    r.onerror = function () { msg('Could not read that file.', true); };
    r.readAsText(f);
  });

  $('openSettings').addEventListener('click', function (e) { e.preventDefault(); chrome.runtime.openOptionsPage(); });

  M.load(function (c) {
    cfg = c;
    if (cfg.envs.length) showDone('You already have ' + envs(cfg.envs.length), cfg.envs);
  });
  M.onChange(function (c) { cfg = c; });
})();
