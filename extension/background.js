importScripts('lib.js');

var LAUNCHER = chrome.runtime.getURL('launcher.html');

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  // Only open Microsoft addresses this extension works with, and only when asked by our own pages.
  var okUrl = false;
  try {
    var h = new URL(msg && msg.url).hostname;
    okUrl = new URL(msg.url).protocol === 'https:' && (/(^|\.)dynamics\.com$/.test(h) || ENVRADAR.isMakerHost(h) || h === 'admin.powerplatform.microsoft.com');
  } catch (e) { okUrl = false; }
  if (sender && sender.id !== chrome.runtime.id) return;
  if (msg && msg.type === 'report') {
    // Field list / choice values: keep the (already checked) data for this browser session and open the report page.
    var d = msg.data, isScripts = d && d.kind === 'scripts', ok = d && (d.kind === 'fields' || d.kind === 'choices' || isScripts) && (isScripts || (Array.isArray(d.fields) && d.fields.length <= 1500)) && sender && sender.tab;
    if (!ok) { reply({ ok: false }); return; }
    var clean = isScripts ? ENVRADAR.cleanScripts(d) : { kind: d.kind, etn: String(d.etn || '').slice(0, 100), env: String(d.env || '').slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#2f6fb5', fields: d.fields, at: Date.now() };
    if (!clean) { reply({ ok: false }); return; }
    var key = 'envradarReport' + Math.random().toString(36).slice(2);
    var o = {}; o[key] = clean;
    trimReports(function () { chrome.storage.session.set(o, function () {
      if (chrome.runtime.lastError) { reply({ ok: false }); return; }
      chrome.tabs.create({ url: chrome.runtime.getURL('report.html') + '?k=' + key, active: true, index: sender.tab.index + 1, openerTabId: sender.tab.id }, function () {
        reply({ ok: !chrome.runtime.lastError });
      });
    }); });
    return true;
  }
  if (msg && msg.type === 'bug' && sender && sender.tab) { // from the Dev Tools panel on the page
    startBug(sender.tab, function (ok) { reply({ ok: ok }); });
    return true;
  }
  if (msg && msg.type === 'bugStart' && sender && (sender.url === chrome.runtime.getURL('popup.html') || sender.url === chrome.runtime.getURL('sidepanel.html')) && typeof msg.tabId === 'number') { // from the toolbar popup
    chrome.tabs.get(msg.tabId, function (tab) {
      if (chrome.runtime.lastError || !tab) { reply({ ok: false }); return; }
      startBug(tab, function (ok) { reply({ ok: ok }); });
    });
    return true;
  }
  if (msg && msg.type === 'open' && !okUrl) { reply({ ok: false }); return; }
  if (msg && msg.type === 'open' && okUrl) {
    var opts = { url: msg.url, active: true };
    if (sender && sender.tab) { opts.index = sender.tab.index + 1; opts.openerTabId = sender.tab.id; }
    chrome.tabs.create(opts, function () {
      if (chrome.runtime.lastError) { // try again without the position hints
        chrome.tabs.create({ url: msg.url, active: true }, function () { reply({ ok: !chrome.runtime.lastError }); });
      } else reply({ ok: true });
    });
    return true; // answer asynchronously
  }
});

// Setting "toolbar icon opens the side panel": clicking the icon then opens the panel instead of the popup.
function syncPanelBehavior() {
  try {
    if (!chrome.sidePanel || !chrome.sidePanel.setPanelBehavior) return;
    ENVRADAR.load(function (cfg) {
      chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !!(cfg.enabled && cfg.features.iconOpensPanel) }, function () { void chrome.runtime.lastError; });
    });
  } catch (e) { /* older browser: no side panel */ }
}
syncPanelBehavior();
ENVRADAR.onChange(syncPanelBehavior);

chrome.runtime.onInstalled.addListener(function (d) {
  syncPanelBehavior();
  if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
});

chrome.runtime.onStartup.addListener(function () {
  ENVRADAR.load(function (cfg) {
    if (!cfg.enabled || !cfg.launcher.openOnStartup) return;
    chrome.tabs.query({ url: LAUNCHER }, function (tabs) {
      if (tabs && tabs.length) return;
      chrome.tabs.create({ url: LAUNCHER, pinned: !!cfg.launcher.pinOnStartup, active: false });
    });
  });
});


// ---------- Bug report ----------
// Asks the page for the facts, takes a screenshot of the visible tab when Chrome allows it, keeps both for this
// browser session only, and opens the bug report page. Nothing is sent anywhere.
// Old reports (screenshots can be large) are removed so the session storage never fills up.
function trimReports(then) {
  try {
    chrome.storage.session.get(null, function (all) {
      var keys = Object.keys(all || {}).filter(function (k) { return /^envradarReport/.test(k); });
      keys.sort(function (a, b) { return ((all[a] && all[a].at) || 0) - ((all[b] && all[b].at) || 0); });
      // Keep the 2 newest here (the one about to be saved makes 3), and only the newest bug report (screenshots are large).
      var keep = [], bugs = 0;
      for (var i = keys.length - 1; i >= 0 && keep.length < 2; i--) {
        var isBug = all[keys[i]] && all[keys[i]].kind === 'bug';
        if (isBug && bugs >= 1) continue;
        if (isBug) bugs++;
        keep.push(keys[i]);
      }
      var drop = keys.filter(function (k) { return keep.indexOf(k) < 0; });
      if (drop.length) chrome.storage.session.remove(drop, function () { void chrome.runtime.lastError; then(); }); else then();
    });
  } catch (e) { then(); }
}

function startBug(tab, done) {
  chrome.tabs.sendMessage(tab.id, { type: 'envradar:getBug' }, function (r) {
    void chrome.runtime.lastError;
    var data = r && r.data ? ENVRADAR.cleanBug(r.data) : null;
    if (!data) { done(false); return; }
    function store(shot) {
      var clean = { kind: 'bug', data: data, shot: shot || '', at: Date.now() };
      var key = 'envradarReport' + Math.random().toString(36).slice(2), o = {}; o[key] = clean;
      trimReports(function () { chrome.storage.session.set(o, function () {
        if (chrome.runtime.lastError) { done(false); return; }
        chrome.tabs.create({ url: chrome.runtime.getURL('bug.html') + '?k=' + key, active: true, index: tab.index + 1, openerTabId: tab.id }, function () { done(!chrome.runtime.lastError); });
      }); });
    }
    // Chrome only allows the screenshot after the extension was used on this tab (toolbar icon or keyboard shortcut).
    // If it is not allowed, the report still opens and lets you paste or capture a screenshot there.
    try {
      chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }, function (png) {
        if (chrome.runtime.lastError || typeof png !== 'string' || png.indexOf('data:image/png;base64,') !== 0) { store(''); return; }
        if (png.length > 4000000) { // keep it small enough to store
          chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 80 }, function (jpg) {
            store(!chrome.runtime.lastError && typeof jpg === 'string' && jpg.indexOf('data:image/jpeg;base64,') === 0 && jpg.length < 4000000 ? jpg : '');
          });
        } else store(png);
      });
    } catch (e) { store(''); }
  });
}

chrome.commands.onCommand.addListener(function (cmd, tab) {
  if (cmd !== 'bug-report' || !tab || typeof tab.id !== 'number') return;
  ENVRADAR.load(function (cfg) {
    if (!cfg.enabled) return;
    startBug(tab, function (ok) {
      if (ok) return;
      // Not a set-up environment page (or the page needs a reload): show a short "!" on the toolbar icon.
      try {
        chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#D9534F' });
        chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
        chrome.action.setTitle({ tabId: tab.id, title: 'D365 EnvRadar: bug report only works on a set-up environment page. Reload the tab if it is one.' });
        setTimeout(function () {
          try { chrome.action.setBadgeText({ tabId: tab.id, text: '' }); chrome.action.setTitle({ tabId: tab.id, title: 'D365 EnvRadar' }); } catch (e) { /* tab gone */ }
        }, 4000);
      } catch (e) { /* ignore */ }
    });
  });
});
