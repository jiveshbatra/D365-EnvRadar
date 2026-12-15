(function () {
  'use strict';
  var M = MIMO, V = MIMOVIEWS;

  document.getElementById('full').addEventListener('click', function (e) {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL('launcher.html') });
    window.close();
  });
  document.getElementById('settings').addEventListener('click', function (e) {
    e.preventDefault(); chrome.runtime.openOptionsPage(); window.close();
  });

  M.load(function (cfg) {
    V.renderPopupList(document.getElementById('list'), cfg);
    var sw = V.bindSwitcher({
      cfg: cfg, input: document.getElementById('url'), found: document.getElementById('found'),
      sameWrap: document.getElementById('sameWrap'), same: document.getElementById('same'),
      targets: document.getElementById('targets'), res: document.getElementById('res')
    });

    if (!cfg.enabled) { // master switch is off: say so, and skip page colours, tools and the add card
      document.getElementById('offbar').classList.remove('hidden');
      document.getElementById('turnOn').addEventListener('click', function () {
        cfg.enabled = true;
        M.save(cfg, function () { document.getElementById('offbar').classList.add('hidden'); window.close(); });
      });
      return;
    }

    // If the current tab is one of your environments, fill the switcher and the tools with it straight away.
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || !tab.url) return;
      var u;
      try { u = new URL(tab.url); } catch (e) { return; }
      var ctx = M.detect(cfg, u);
      if (!ctx) { offerAdd(cfg, u, tab); return; }
      showAdmin(cfg, ctx, null, tab.url);
      if (ctx.kind !== 'crm') { sw.setCurrent(tab.url, null); return; }
      var done = false;
      chrome.tabs.sendMessage(tab.id, { type: 'mimo:getPage', meta: true }, function (r) {
        if (done) return; done = true;
        void chrome.runtime.lastError;
        var page = r && r.page ? r.page : null;
        sw.setCurrent(tab.url, page);
        showAdmin(cfg, ctx, page, tab.url);
      });
      setTimeout(function () { if (!done) { done = true; sw.setCurrent(tab.url, null); } }, 1200);
    });
  });

  // ---------- Easy setup: add the environment of the current tab ----------
  function offerAdd(cfg, u, tab) {
    var cand = M.candidate(cfg, u);
    if (!cand) return;
    var env = M.guessEnv(cfg, cand), box = document.getElementById('addCur');
    box.innerHTML = '<div class="ac-t">This environment is not set up yet</div><div class="ac-h"></div>' +
      '<div class="ac-r"><input type="color"><input type="text" maxlength="40"><label><input type="checkbox"> Production</label></div>' +
      '<button class="btn primary" type="button">Add environment</button>';
    box.querySelector('.ac-h').textContent = cand.crmHost || ('Maker portal environment ' + cand.makerId.slice(0, 8) + '...');
    var col = box.querySelector('input[type=color]'), nm = box.querySelector('input[type=text]'), pr = box.querySelector('input[type=checkbox]');
    col.value = env.color; nm.value = env.name; pr.checked = env.prod;
    box.querySelector('button').addEventListener('click', function () {
      env.name = nm.value.trim() || env.name; env.label = ''; env.color = col.value.toUpperCase(); env.prod = pr.checked;
      if (cfg.envs.some(function (e) { return e.name.toLowerCase() === env.name.toLowerCase(); })) { nm.focus(); nm.style.borderColor = '#b3261e'; return; }
      var next = M.addEnv(cfg, env, null);
      M.save(next, function () {
        box.innerHTML = '<div class="ac-t"></div><div class="ac-h">Colours, tab label and Dev Tools are now on for this tab.</div>';
        box.querySelector('.ac-t').textContent = env.name + ' added';
        V.renderPopupList(document.getElementById('list'), next);
      });
    });
    box.classList.remove('hidden');
  }

  // ---------- Dev Tools for the environment of the current tab ----------
  var styled = false, api = null;
  function copy(text, what) {
    navigator.clipboard.writeText(text).then(function () { if (api) api.toast('Copied ' + what, false); }, function () { if (api) api.toast('Could not copy.', true); });
  }
  function showAdmin(cfg, ctx, page, url) {
    var f = cfg.features, box = document.getElementById('tools');
    if (!styled) { var st = document.createElement('style'); st.textContent = M.TOOLS_CSS; document.head.appendChild(st); styled = true; }
    var info = null, loading = false;
    if (f.recordTools && ctx.kind === 'crm') {
      var src = M.parseSource(cfg, url, page);
      info = src.error ? { kind: 'none', items: [] } : M.recordInfo(src, { entitySet: page && page.entitySet });
      if (info.kind === 'none' && page === null) loading = true;
    }
    var links = f.adminLinks ? M.adminLinks(cfg, ctx.env) : [];
    if (!info && !links.length) { box.classList.add('hidden'); return; }
    api = M.renderTools(box, {
      doc: document, title: 'Dev Tools - ' + ctx.env.name, color: M.toolColor(ctx),
      info: info, loading: loading, links: links,
      onCopy: copy, onOpen: function (u) { chrome.tabs.create({ url: u }); }
    });
    box.classList.remove('hidden');
  }
})();
