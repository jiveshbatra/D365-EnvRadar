(function () {
  'use strict';
  var M = ENVRADAR, V = ENVRADARVIEWS;
  // The same page is used for the toolbar popup and for the side panel (body class "panel").
  var PANEL = document.body.classList.contains('panel');
  function closeMe() { if (!PANEL) window.close(); }

  document.getElementById('full').addEventListener('click', function (e) {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL('launcher.html') });
    closeMe();
  });
  document.getElementById('settings').addEventListener('click', function (e) {
    e.preventDefault(); chrome.runtime.openOptionsPage(); closeMe();
  });

  // Popup only: a link that opens the side panel for this window (needs a click, so it cannot open by itself).
  var pl = document.getElementById('panelLink');
  if (pl) {
    try {
      if (chrome.sidePanel && chrome.sidePanel.open) {
        document.getElementById('panelBar').classList.remove('hidden');
        pl.addEventListener('click', function (e) {
          e.preventDefault();
          chrome.windows.getCurrent(function (w) {
            if (chrome.runtime.lastError || !w) return;
            chrome.sidePanel.open({ windowId: w.id }, function () { if (!chrome.runtime.lastError) window.close(); });
          });
        });
      }
    } catch (e) { /* older browser: no side panel */ }
  }

  var sw = null, shownKey = '';
  M.load(function (cfg) {
    V.renderPopupList(document.getElementById('list'), cfg);
    sw = V.bindSwitcher({
      cfg: cfg, input: document.getElementById('url'), found: document.getElementById('found'),
      sameWrap: document.getElementById('sameWrap'), same: document.getElementById('same'),
      targets: document.getElementById('targets'), res: document.getElementById('res')
    });

    if (!cfg.enabled) { // master switch is off: say so, and skip page colours, tools and the add card
      document.getElementById('offbar').classList.remove('hidden');
      document.getElementById('turnOn').addEventListener('click', function () {
        cfg.enabled = true;
        M.save(cfg, function (ok) { if (ok === false) return; document.getElementById('offbar').classList.add('hidden'); if (PANEL) location.reload(); else window.close(); });
      });
      return;
    }

    if (!PANEL) { readTab(cfg, false); return; }

    // Side panel: stays open, so follow the tab you are looking at and any settings change.
    readTab(cfg, true);
    setInterval(function () { readTab(cfg, true); }, 1500);
    if (chrome.tabs.onActivated) chrome.tabs.onActivated.addListener(function () { readTab(cfg, true); });
    if (M.onChange) M.onChange(function () { location.reload(); });
  });

  // ---------- Find the current tab and show what fits it ----------
  function readTab(cfg, follow) {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      var tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') { if (follow) noPage('none'); return; }
      if (tab.url && !follow) { apply(cfg, tab, tab.url, undefined, true); return; }
      // The side panel does not get the tab address from Chrome (only the toolbar click does),
      // so ask the page itself. Pages we do not run on simply do not answer.
      var done = false;
      chrome.tabs.sendMessage(tab.id, { type: 'envradar:getPage', meta: true }, function (r) {
        if (done) return; done = true;
        var miss = !!chrome.runtime.lastError || !r;
        var url = tab.url || (r && typeof r.url === 'string' ? r.url : '');
        if (!url) { if (follow) noPage('t' + tab.id, miss); return; }
        apply(cfg, tab, url, miss ? null : (r.page || null), false, miss);
      });
      setTimeout(function () { if (done) return; done = true; if (follow) noPage('t' + tab.id, true); else if (tab.url) apply(cfg, tab, tab.url, undefined, true); }, 1500);
    });
  }

  // noAnswer: a normal tab that did not answer. It may be a Dynamics page that was open before the extension was installed or updated.
  function noPage(key, noAnswer) {
    if (!PANEL) return;
    if (shownKey === 'np' + key) return;
    shownKey = 'np' + key;
    resetUI();
    var np = document.getElementById('nopage');
    if (!np.getAttribute('data-text')) np.setAttribute('data-text', np.textContent);
    np.textContent = np.getAttribute('data-text') + (noAnswer && key !== 'none' ? ' If this tab is a Dynamics 365 or Power Apps page, reload it once.' : '');
    np.classList.remove('hidden');
  }

  function resetUI() {
    document.getElementById('nopage').classList.add('hidden');
    var ac = document.getElementById('addCur'); ac.classList.add('hidden'); ac.innerHTML = '';
    var t = document.getElementById('tools'); t.classList.add('hidden'); t.innerHTML = '';
    if (sw) { document.getElementById('url').value = ''; sw.render(); }
    api = null; recentFor = '';
  }

  // pre: the page facts if already known (undefined = ask for them here). Used by both the popup and the side panel.
  function apply(cfg, tab, url, pre, askHere, noAnswerIn) {
    var key = tab.id + '|' + url + '|' + (pre && pre.entityId || '') + '|' + (pre && pre.pageType || '');
    if (PANEL) { if (shownKey === key) return; shownKey = key; resetUI(); }
    curTab = tab;
    var u;
    try { u = new URL(url); } catch (e) { if (PANEL) noPage('bad'); return; }
    var ctx = M.detect(cfg, u);
    if (!ctx) { offerAdd(cfg, u, tab); return; }
    showAdmin(cfg, ctx, pre === undefined ? null : pre, url, !!noAnswerIn);
    if (ctx.kind !== 'crm') { sw.setCurrent(url, null); return; }
    if (!askHere) { sw.setCurrent(url, pre || null); return; }
    var done = false;
    chrome.tabs.sendMessage(tab.id, { type: 'envradar:getPage', meta: true }, function (r) {
      if (done) return; done = true;
      var missing = !!chrome.runtime.lastError || !r;
      var page = r && r.page ? r.page : null;
      sw.setCurrent(url, page);
      showAdmin(cfg, ctx, page, url, missing);
    });
    setTimeout(function () { if (!done) { done = true; sw.setCurrent(url, null); showAdmin(cfg, ctx, null, url, true); } }, 1500);
  }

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
      if (cfg.envs.some(function (e) { return e.name.toLowerCase() === env.name.toLowerCase(); })) {
        nm.focus(); nm.style.borderColor = '#b3261e';
        var er = box.querySelector('.ac-e') || document.createElement('div'); er.className = 'ac-e'; er.style.cssText = 'color:#b3261e;font-size:12px;margin:4px 0';
        er.textContent = 'You already have an environment with this name. Pick another name.'; box.insertBefore(er, box.querySelector('button')); return;
      }
      var next = M.addEnv(cfg, env, null);
      M.save(next, function (ok) {
        if (ok === false) {
          var fe = box.querySelector('.ac-e') || document.createElement('div'); fe.className = 'ac-e'; fe.style.cssText = 'color:#b3261e;font-size:12px;margin:4px 0';
          fe.textContent = 'Could not save. Try again.'; box.insertBefore(fe, box.querySelector('button')); return;
        }
        box.innerHTML = '<div class="ac-t"></div><div class="ac-h">Colours, tab label and Dev Tools are now on for this tab.</div>';
        box.querySelector('.ac-t').textContent = env.name + ' added';
        V.renderPopupList(document.getElementById('list'), next);
      });
    });
    box.classList.remove('hidden');
  }

  // ---------- Dev Tools for the environment of the current tab ----------
  var styled = false, api = null, curTab = null, recentFor = '', recentList = [], latestShow = null;
  // The side panel stays open: when the list of recent records changes, draw it again.
  if (PANEL && M.onRecentChange) M.onRecentChange(function () { recentFor = ''; shownKey = ''; });
  function copy(text, what) {
    navigator.clipboard.writeText(text).then(function () { if (api) api.toast('Copied ' + what, false); }, function () { if (api) api.toast('Could not copy.', true); });
  }
  function showAdmin(cfg, ctx, page, url, noAnswer) {
    var f = cfg.features, box = document.getElementById('tools');
    if (!styled) { var st = document.createElement('style'); st.textContent = M.TOOLS_CSS; document.head.appendChild(st); styled = true; }
    var info = null, loading = false;
    if (f.recordTools && ctx.kind === 'crm') {
      var src = M.parseSource(cfg, url, page);
      info = src.error ? { kind: 'none', items: [] } : M.recordInfo(src, { entitySet: page && page.entitySet, name: page && page.recordName });
      if (info.kind === 'none' && page === null && !noAnswer) loading = true;
    }
    var links = f.adminLinks ? M.adminLinks(cfg, ctx.env) : [];
    if (!info && !links.length) { box.classList.add('hidden'); return; }
    var wantRecent = f.recentRecords && ctx.kind === 'crm';
    latestShow = [cfg, ctx, page, url, noAnswer];
    if (wantRecent && recentFor !== M.recentKey(ctx.env)) { // read the list once, then draw again with the newest page facts
      recentFor = M.recentKey(ctx.env);
      M.loadRecent(function (all) { recentList = all[M.recentKey(ctx.env)] || []; showAdmin.apply(null, latestShow); });
      return;
    }
    api = M.renderTools(box, {
      doc: document, title: 'Dev Tools - ' + ctx.env.name, color: M.toolColor(ctx),
      info: info, loading: loading, links: links,
      recent: wantRecent ? M.recentItems(cfg, ctx.env, recentList) : [],
      onCopy: copy, onOpen: function (u) { chrome.tabs.create({ url: u }); },
      onNote: curTab ? function () {
        chrome.tabs.sendMessage(curTab.id, { type: 'envradar:getNote' }, function (r) {
          void chrome.runtime.lastError;
          if (r && typeof r.text === 'string' && r.text) copy(r.text, 'ticket note');
          else if (api) api.toast(r ? 'Nothing to copy on this page.' : 'Reload this tab once, then try again.', true);
        });
      } : null,
      onBug: curTab ? function () {
        // Opening the popup lets Chrome take a screenshot of this tab automatically (not in the side panel).
        chrome.runtime.sendMessage({ type: 'bugStart', tabId: curTab.id }, function (r) {
          void chrome.runtime.lastError;
          if (r && r.ok) closeMe(); else if (api) api.toast('Could not start the bug report. Reload the page and try again.', true);
        });
      } : null
    });
    box.classList.remove('hidden');
    if (noAnswer && api && f.recordTools && ctx.kind === 'crm') api.toast('Reload this tab once so D365 EnvRadar can read the page.', true);
  }
})();
