importScripts('lib.js');

var LAUNCHER = chrome.runtime.getURL('launcher.html');

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  // Only open Microsoft addresses this extension works with, and only when asked by our own pages.
  var okUrl = false;
  try {
    var h = new URL(msg && msg.url).hostname;
    okUrl = new URL(msg.url).protocol === 'https:' && (/(^|\.)dynamics\.com$/.test(h) || /^make(\.preview)?\.(powerapps|powerautomate)\.com$/.test(h) || h === 'admin.powerplatform.microsoft.com');
  } catch (e) { okUrl = false; }
  if (sender && sender.id !== chrome.runtime.id) return;
  if (msg && msg.type === 'report') {
    // Field list / choice values: keep the (already checked) data for this browser session and open the report page.
    var d = msg.data, ok = d && (d.kind === 'fields' || d.kind === 'choices') && Array.isArray(d.fields) && d.fields.length <= 1500 && sender && sender.tab;
    if (!ok) { reply({ ok: false }); return; }
    var clean = { kind: d.kind, etn: String(d.etn || '').slice(0, 100), env: String(d.env || '').slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#2f6fb5', fields: d.fields, at: Date.now() };
    var key = 'mimoReport' + Math.random().toString(36).slice(2);
    var o = {}; o[key] = clean;
    chrome.storage.session.set(o, function () {
      if (chrome.runtime.lastError) { reply({ ok: false }); return; }
      chrome.tabs.create({ url: chrome.runtime.getURL('report.html') + '?k=' + key, active: true, index: sender.tab.index + 1, openerTabId: sender.tab.id }, function () {
        reply({ ok: !chrome.runtime.lastError });
      });
    });
    return true;
  }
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

chrome.runtime.onInstalled.addListener(function (d) {
  if (d.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
});

chrome.runtime.onStartup.addListener(function () {
  MIMO.load(function (cfg) {
    if (!cfg.enabled || !cfg.launcher.openOnStartup) return;
    chrome.tabs.query({ url: LAUNCHER }, function (tabs) {
      if (tabs && tabs.length) return;
      chrome.tabs.create({ url: LAUNCHER, pinned: !!cfg.launcher.pinOnStartup, active: false });
    });
  });
});
