/* Shared logic: settings, environment detection, link building, header CSS.
   Loaded by the content script, popup, launcher and options page. */
(function (g) {
  'use strict';

  var DEFAULTS = {
    version: 1,
    enabled: true,           // master switch: false turns the extension off on every page
    features: {
      headerTint: true,      // coloured band over the top bar
      headerPill: true,      // environment name pill in the top bar
      tabTag: true,          // [SIT] in front of the browser tab title
      switchButton: true,    // "Switch env" button + Ctrl+Shift+E on pages
      prodWarning: true,     // ask before risky buttons in environments marked "production"
      prodHighlight: true,   // red outline on those risky buttons
      adminLinks: true,      // "Tools" button / popup section with admin shortcuts for this environment
      recordTools: true,     // copy record link / ID / Web API address for the open record
      setupPrompt: true,     // offer to add a Dynamics / maker environment that is not set up yet
      recentRecords: true,   // remember the last 5 records opened per environment (name + ID, kept in this browser only)
      iconOpensPanel: false  // clicking the toolbar icon opens the side panel instead of the popup
    },
    layout: { makerPillLeft: 290, crmPillLeft: 375, makerBarHeight: 48, crmBarHeight: 50 },
    warnWords: ['delete', 'publish', 'import', 'deploy'],
    launcher: {
      closeWarning: true,    // ask before the launcher tab is closed
      openOnStartup: true,   // open the launcher when Chrome starts
      pinOnStartup: true,    // ...as a pinned tab
      makerHost: 'make.powerapps.com',
      flowHost: 'make.powerautomate.com'
    },
    envs: []
  };

  var ENV_DEFAULT = { name: '', label: '', color: '#3F93E0', makerId: '', crmHost: '', crmApp: '', crmExtra: '', prod: false, banner: false };
  var MAKER_HOST = /^make\.([a-z]+\.)?(powerapps|powerautomate)\.(com|us)$/;
  var GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var KEY = 'envradarConfig', KEYIGN = 'envradarIgnore';

  function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
  function hex(v, fb) { v = str(v, 9); return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : fb; }
  function bool(v, fb) { return typeof v === 'boolean' ? v : fb; }
  function num(v, fb, lo, hi) { if (v === '' || v == null) return fb; v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fb; }

  function cleanHost(v) {
    v = str(v, 200).toLowerCase().replace(/^https?:\/\//, '');
    return v.split('/')[0].split('?')[0];
  }

  function normalizeEnv(e) {
    e = e || {};
    var name = str(e.name, 40) || 'Environment';
    var color = hex(e.color, ENV_DEFAULT.color);
    var id = str(e.makerId, 60).toLowerCase();
    var app = str(e.crmApp, 60).toLowerCase().replace(/[{}]/g, '');
    return {
      name: name,
      label: str(e.label, 14) || name.toUpperCase().slice(0, 14),
      color: color,
      makerId: GUID.test(id) ? id : '',
      crmHost: /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.dynamics\.com$/.test(cleanHost(e.crmHost)) ? cleanHost(e.crmHost) : '', // Dynamics addresses only
      crmApp: GUID.test(app) ? app : '',
      crmExtra: str(e.crmExtra, 100).replace(/^[?&]+|[&]+$/g, ''),
      prod: bool(e.prod, false),
      banner: bool(e.banner, false)
    };
  }

  function normalize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var d = DEFAULTS, f = raw.features || {}, l = raw.layout || {}, k = raw.launcher || {};
    var words = Array.isArray(raw.warnWords) ? raw.warnWords : d.warnWords;
    words = words.map(function (w) { return str(w, 30).toLowerCase().replace(/[^a-z0-9 \-]/g, ''); }).filter(Boolean).slice(0, 30);
    var out = {
      version: 1,
      enabled: bool(raw.enabled, true),
      features: {}, layout: {}, launcher: {},
      warnWords: words,
      envs: (Array.isArray(raw.envs) ? raw.envs : []).slice(0, 24).map(normalizeEnv)
    };
    Object.keys(d.features).forEach(function (n) { out.features[n] = bool(f[n], d.features[n]); });
    out.layout.makerPillLeft = num(l.makerPillLeft, d.layout.makerPillLeft, 0, 1200);
    out.layout.crmPillLeft = num(l.crmPillLeft, d.layout.crmPillLeft, 0, 1200);
    out.layout.makerBarHeight = num(l.makerBarHeight, d.layout.makerBarHeight, 20, 100);
    out.layout.crmBarHeight = num(l.crmBarHeight, d.layout.crmBarHeight, 20, 100);
    out.launcher.closeWarning = bool(k.closeWarning, d.launcher.closeWarning);
    out.launcher.openOnStartup = bool(k.openOnStartup, d.launcher.openOnStartup);
    out.launcher.pinOnStartup = bool(k.pinOnStartup, d.launcher.pinOnStartup);
    out.launcher.makerHost = MAKER_HOST.test(cleanHost(k.makerHost)) ? cleanHost(k.makerHost) : d.launcher.makerHost;
    out.launcher.flowHost = MAKER_HOST.test(cleanHost(k.flowHost)) ? cleanHost(k.flowHost) : d.launcher.flowHost;
    return out;
  }

  function load(cb) {
    var called = false;
    function once(v) { if (called) return; called = true; cb(normalize(v)); }
    try {
      chrome.storage.local.get(KEY, function (r) { void chrome.runtime.lastError; once(r && r[KEY]); });
    } catch (e) { once(null); }
  }
  function save(cfg, cb) {
    var o = {}; o[KEY] = normalize(cfg);
    try { chrome.storage.local.set(o, function () { var bad = !!chrome.runtime.lastError; if (cb) cb(!bad); }); }
    catch (e) { if (cb) cb(false); } // the extension was reloaded and this page is old
  }
  // Setup card: which environment setups the user has dismissed.
  function loadIgnored(cb) {
    try { chrome.storage.local.get(KEYIGN, function (r) { void chrome.runtime.lastError; cb((r && r[KEYIGN]) || {}); }); } catch (e) { cb({}); }
  }
  function addIgnored(key, cb) {
    loadIgnored(function (all) {
      var o = {}; all = all && typeof all === 'object' ? all : {}; all[String(key).slice(0, 200)] = 1; o[KEYIGN] = all;
      try { chrome.storage.local.set(o, function () { var ok = !chrome.runtime.lastError; if (cb) cb(ok, all); }); } catch (e) { if (cb) cb(false, all); }
    });
  }
  // Gives every environment its own name: a second "DEV" becomes "DEV 2". Used when settings are imported.
  function uniqueNames(cfg) {
    var used = {};
    cfg.envs.forEach(function (e) {
      var base = e.name, n = base, i = 2;
      while (used[n.toLowerCase()]) n = base.slice(0, 36) + ' ' + (i++);
      if (n !== e.name) { e.name = n; }
      used[n.toLowerCase()] = 1;
    });
    return cfg;
  }
  function onChange(fn) {
    chrome.storage.onChanged.addListener(function (ch, area) { if (area === 'local' && ch[KEY]) fn(normalize(ch[KEY].newValue)); });
  }

  // ---------- Recent records (kept in this browser only: table, ID and the record's name) ----------
  var RKEY = 'envradarRecent', RMAX = 5;
  function cleanRecent(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).slice(0, 24).forEach(function (k) {
      var list = Array.isArray(raw[k]) ? raw[k] : [], seen = {}, clean = [];
      list.forEach(function (r) {
        if (!r || typeof r !== 'object' || clean.length >= RMAX) return;
        var e = String(r.e || '').toLowerCase(), i = String(r.i || '').toLowerCase();
        if (!/^[a-z0-9_]{1,100}$/.test(e) || !GUID.test(i) || seen[i]) return;
        seen[i] = 1;
        clean.push({ e: e, i: i, n: str(String(r.n || '').replace(/[\u0000-\u001f]/g, ' '), 80), t: num(r.t, 0, 0, 9007199254740991) });
      });
      if (clean.length) out[str(k, 200)] = clean;
    });
    return out;
  }
  function loadRecent(cb) {
    var called = false;
    function once(v) { if (called) return; called = true; cb(cleanRecent(v)); }
    try { chrome.storage.local.get(RKEY, function (r) { void chrome.runtime.lastError; once(r && r[RKEY]); }); } catch (e) { once(null); }
  }
  // Puts a record at the top of an environment's list (same record moves up; a newer name replaces an older one).
  function recentKey(env) { return env && env.crmHost ? env.crmHost : ''; }
  function addRecent(env, item, cb) {
    loadRecent(function (all) {
      var key = recentKey(env);
      if (!key) { if (cb) cb(false); return; }
      key = str(key, 200); var list = all[key] || [], i = String(item.i || '').toLowerCase();
      var rest = list.filter(function (r) { return r.i !== i; });
      var prev = list.filter(function (r) { return r.i === i; })[0];
      var next = { e: String(item.e || '').toLowerCase(), i: i, n: str(String(item.n || '').replace(/[\u0000-\u001f]/g, ' '), 80) || (prev ? prev.n : ''), t: Date.now() };
      var changed = !list.length || list[0].i !== i || list[0].n !== next.n;
      if (!changed) { if (cb) cb(false); return; }
      all[key] = [next].concat(rest).slice(0, RMAX);
      var o = {}; o[RKEY] = cleanRecent(all);
      try { chrome.storage.local.set(o, function () { void chrome.runtime.lastError; if (cb) cb(true); }); } catch (e) { if (cb) cb(false); }
    });
  }
  function clearRecent(cb) { try { chrome.storage.local.remove(RKEY, function () { void chrome.runtime.lastError; if (cb) cb(); }); } catch (e) { if (cb) cb(); } }
  function onRecentChange(fn) { chrome.storage.onChanged.addListener(function (ch, area) { if (area === 'local' && ch[RKEY]) fn(); }); }
  // Link that opens one record in an environment.
  function recordLink(env, etn, id) {
    if (!env || !env.crmHost || !/^[a-z0-9_]+$/.test(etn) || !GUID.test(id)) return null;
    var q = [];
    if (env.crmExtra) q.push(env.crmExtra);
    if (env.crmApp) q.push('appid=' + env.crmApp);
    q.push('pagetype=entityrecord', 'etn=' + etn, 'id=' + id);
    return 'https://' + env.crmHost + '/main.aspx?' + q.join('&');
  }

  // ---------- Colours ----------
  function lum(color) {
    var n = parseInt(String(color).slice(1), 16);
    if (!isFinite(n)) n = 0;
    function ch(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255);
  }
  // Dark or white text, whichever is easier to read on this colour (WCAG contrast).
  function textOn(color) {
    var L = lum(color), dark = lum('#26323c');
    return (L + 0.05) / (dark + 0.05) >= 1.05 / (L + 0.05) ? '#26323c' : '#ffffff';
  }

  // ---------- Which environment is this page? ----------
  function detect(cfg, loc) {
    var host = String(loc.hostname || '').toLowerCase(), i;
    for (i = 0; i < cfg.envs.length; i++) if (cfg.envs[i].crmHost && cfg.envs[i].crmHost === host) return { kind: 'crm', env: cfg.envs[i] };
    if (MAKER_HOST.test(host)) {
      var m = String(loc.pathname || '').match(/\/(?:e|environments)\/([0-9a-f-]{36})/i);
      if (m) for (i = 0; i < cfg.envs.length; i++) if (cfg.envs[i].makerId && cfg.envs[i].makerId === m[1].toLowerCase()) return { kind: 'maker', env: cfg.envs[i] };
    }
    return null;
  }

  // ---------- URLs ----------
  function crmParams(env) {
    var p = [];
    if (env.crmExtra) p.push(env.crmExtra);
    if (env.crmApp) p.push('appid=' + env.crmApp);
    return p.join('&');
  }
  function crmHome(env) { return env.crmHost ? 'https://' + env.crmHost + '/main.aspx' + (crmParams(env) ? '?' + crmParams(env) : '') : null; }
  function crmSettings(env) { return env.crmHost ? 'https://' + env.crmHost + '/main.aspx?settingsonly=true' : null; }
  function maker(cfg, env, page) { return env.makerId ? 'https://' + cfg.launcher.makerHost + '/environments/' + env.makerId + '/' + page : null; }
  function flows(cfg, env) { return env.makerId ? 'https://' + cfg.launcher.flowHost + '/environments/' + env.makerId + '/flows' : null; }

  function pageText(p) {
    if (p.pageType === 'entityrecord' && p.etn) return (/^[aeiou]/i.test(p.etn) ? 'an ' : 'a ') + p.etn + ' record';
    if (p.pageType === 'entitylist' && p.etn) return 'the ' + p.etn + ' list';
    if (p.pageType === 'dashboard') return 'a dashboard';
    return 'the app home page (no page details found)';
  }

  function cleanId(v) { return v ? String(v).replace(/[{}]/g, '').toLowerCase() : null; }

  // Reads a pasted/current link. pageInfo (optional) comes from the Dynamics workspace, which hides its page in the address bar.
  function parseSource(cfg, raw, pageInfo) {
    var u;
    try { u = new URL(String(raw).trim()); } catch (e) { return { error: 'This does not look like a link.' }; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { error: 'This does not look like a web link.' };
    var host = u.hostname.toLowerCase(), i;
    if (MAKER_HOST.test(host)) {
      var m = u.pathname.match(/\/(?:e|environments)\/([0-9a-f-]{36})/i);
      if (!m) return { error: 'This maker link has no environment ID in it.' };
      var env = null;
      for (i = 0; i < cfg.envs.length; i++) if (cfg.envs[i].makerId === m[1].toLowerCase()) env = cfg.envs[i];
      return { kind: 'maker', u: u, env: env, what: /powerautomate/.test(host) ? 'a Power Automate page' : 'a Power Apps page' };
    }
    for (i = 0; i < cfg.envs.length; i++) {
      if (cfg.envs[i].crmHost === host) {
        var q = u.searchParams, page;
        if (pageInfo && pageInfo.pageType) {
          page = { pageType: String(pageInfo.pageType).toLowerCase(), etn: pageInfo.entityName || null, id: cleanId(pageInfo.entityId || pageInfo.dashboardId), fromApp: true };
        } else {
          page = { pageType: (q.get('pagetype') || '').toLowerCase(), etn: q.get('etn'), id: cleanId(q.get('id')), fromApp: false };
        }
        return { kind: 'crm', u: u, env: cfg.envs[i], page: page, what: pageText(page) };
      }
    }
    return { error: 'This link is not from one of your environments.' };
  }

  // Link to the same page in another environment. Returns null when the target has no address for that kind of page.
  function buildTarget(cfg, src, t, same) {
    var knownApps = {};
    cfg.envs.forEach(function (e) { if (e.crmApp) knownApps[e.crmApp] = 1; });
    if (src.kind === 'maker') {
      if (!t.makerId) return null;
      return 'https://' + src.u.host + src.u.pathname.replace(/(\/(?:e|environments)\/)[0-9a-f-]{36}/i, '$1' + t.makerId) + src.u.search + src.u.hash;
    }
    if (!t.crmHost) return null;
    var q = new URLSearchParams(src.u.search), p = src.page || {};
    var cur = (q.get('appid') || '').toLowerCase();
    if (!cur || knownApps[cur]) { if (t.crmApp) q.set('appid', t.crmApp); else q.delete('appid'); }
    if (src.env && src.env.crmExtra) src.env.crmExtra.split('&').forEach(function (kv) { q.delete(kv.split('=')[0]); });
    if (t.crmExtra) t.crmExtra.split('&').forEach(function (kv) { var a = kv.split('='); if (a[0] && !q.has(a[0])) q.set(a[0], a[1] || ''); });
    if (p.fromApp) {
      ['pagetype', 'etn', 'id', 'extraqs', 'formid', 'viewid', 'viewtype'].forEach(function (k) { q.delete(k); });
      if (p.pageType) q.set('pagetype', p.pageType);
      if (p.etn) q.set('etn', p.etn);
      if (p.pageType === 'dashboard' && p.id) q.set('id', p.id);
      if (p.pageType === 'entityrecord' && same && p.id) q.set('id', p.id);
    }
    if (p.pageType === 'entityrecord' && !same) {
      q.set('pagetype', 'entitylist');
      q.delete('id'); q.delete('extraqs'); q.delete('formid');
    }
    return 'https://' + t.crmHost + '/main.aspx?' + q.toString();
  }

  // Read a link pasted into the settings page to fill in an environment.
  function fromLink(raw) {
    var u;
    try { u = new URL(String(raw).trim()); } catch (e) { return null; }
    var host = u.hostname.toLowerCase(), out = {};
    var m = u.pathname.match(/\/(?:e|environments)\/([0-9a-f-]{36})/i);
    if (MAKER_HOST.test(host)) return m ? { makerId: m[1].toLowerCase() } : null;
    if (/\.dynamics\.com$/.test(host)) {
      out.crmHost = host;
      var app = u.searchParams.get('appid');
      if (app) out.crmApp = app.toLowerCase();
      if (u.searchParams.get('forceUCI')) out.crmExtra = 'forceUCI=' + u.searchParams.get('forceUCI');
      return out;
    }
    return null;
  }

  // ---------- Admin quick links for one environment ----------
  // Returns [{ group, label, url }]. Dataverse list pages are opened by table name, so a very
  // restricted app may still hide one of them; the maker and Web API links always work.
  var API = '/api/data/v9.2/';
  function adminLinks(cfg, env) {
    var out = [], h = env.crmHost;
    function add(g, label, icon, url, tip) { if (url) out.push({ group: g, label: label, icon: icon, url: url, tip: tip || label }); }
    if (h) {
      var list = function (etn) { return 'https://' + h + '/main.aspx?pagetype=entitylist&etn=' + etn; };
      add('Troubleshooting', 'Plug-in traces', 'bug', list('plugintracelog'), 'Plug-in trace logs');
      add('Troubleshooting', 'System jobs', 'clock', list('asyncoperation'));
      add('Troubleshooting', 'Audit logs', 'eye', list('audit'));
      add('Troubleshooting', 'Who am I', 'user', 'https://' + h + API + 'WhoAmI', 'Who am I (Web API)');
      add('Dataverse setup', 'Advanced settings', 'sliders', 'https://' + h + '/main.aspx?settingsonly=true');
      add('Dataverse setup', 'Solutions', 'box', 'https://' + h + '/tools/solution/home_solution.aspx?etc=7100&sitemappath=Settings%7CCustomization%7Cnav_solution', 'Solutions (classic)');
      add('Dataverse setup', 'Processes', 'flowchart', list('workflow'), 'Processes (classic workflows)');
      add('Dataverse setup', 'Security roles', 'shield', list('role'));
      add('Dataverse setup', 'Users', 'users', list('systemuser'));
    }
    if (env.makerId) {
      add('Maker and admin', 'Solutions', 'box', maker(cfg, env, 'solutions'), 'Solutions (maker portal)');
      add('Maker and admin', 'Connections', 'plug', maker(cfg, env, 'connections'));
      add('Maker and admin', 'Cloud flows', 'bolt', flows(cfg, env));
      add('Maker and admin', 'Admin centre', 'globe', 'https://admin.powerplatform.microsoft.com/environments/environment/' + env.makerId + '/hub', 'Power Platform admin centre page');
    }
    return out;
  }

  // ---------- Record toolbox ----------
  function guessSet(etn) {
    if (/[^aeiou]y$/.test(etn)) return etn.slice(0, -1) + 'ies';
    if (/(s|x|ch|sh)$/.test(etn)) return etn + 'es';
    return etn + 's';
  }
  // src: result of parseSource for a CRM page. extra (optional): { entitySet, clientUrl } from the page.
  // Returns { kind: 'record'|'new'|'list'|'none', etn, id, items: [{ type: 'copy'|'open', label, value, what }], guessed }.
  function recordInfo(src, extra) {
    extra = extra || {};
    var p = src && src.page, res = { kind: 'none', etn: '', id: '', items: [], guessed: false };
    if (!p || !p.etn || (p.pageType !== 'entityrecord' && p.pageType !== 'entitylist')) return res;
    var base = 'https://' + src.u.hostname, env = src.env || {};
    var appid = (src.u.searchParams.get('appid') || env.crmApp || '').toLowerCase();
    if (!GUID.test(appid)) appid = ''; // only a real app ID goes into a link
    var etn = String(p.etn).toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!etn) return res;
    var set = extra.entitySet && /^[a-z0-9_]+$/i.test(extra.entitySet) ? extra.entitySet : '';
    if (!set) { set = guessSet(etn); res.guessed = true; }
    var api = base + API + set;
    function pageLink(type, id) {
      var q = [];
      if (appid) q.push('appid=' + appid);
      q.push('pagetype=' + type, 'etn=' + etn);
      if (id) q.push('id=' + id);
      return base + '/main.aspx?' + q.join('&');
    }
    res.etn = etn;
    if (p.pageType === 'entityrecord' && p.id && GUID.test(p.id)) {
      res.kind = 'record'; res.id = p.id;
      res.items.push({ type: 'copy', label: 'Copy link', icon: 'link', tip: 'Copy record link', value: pageLink('entityrecord', p.id), what: 'record link' });
      res.items.push({ type: 'copy', label: 'Copy ID', icon: 'hash', tip: 'Copy record ID', value: p.id, what: 'record ID' });
      res.items.push({ type: 'copy', label: 'Copy table', icon: 'table', tip: 'Copy table name (' + etn + ')', value: etn, what: 'table name' });
      var nm = typeof extra.name === 'string' ? extra.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200) : '';
      if (nm) { res.name = nm; res.items.push({ type: 'copy', label: 'Copy name', icon: 'text', tip: 'Copy the record name (' + nm.slice(0, 60) + ')', value: nm, what: 'record name' }); }
      res.items.push({ type: 'copy', label: 'Copy API URL', icon: 'code', tip: 'Copy Web API address', value: api + '(' + p.id + ')', what: 'Web API address' });
      res.items.push({ type: 'open', label: 'View JSON', icon: 'json', tip: 'Open record data (Web API, JSON)', value: api + '(' + p.id + ')' });
      res.items.push({ type: 'open', label: 'Open in new tab', icon: 'external', tip: 'Open this record on its own in a new tab (outside the workspace)', value: pageLink('entityrecord', p.id) });
    } else if (p.pageType === 'entityrecord' && !p.id) { // a new record that is not saved yet has no ID
      res.kind = 'new';
      res.items.push({ type: 'copy', label: 'Copy table', icon: 'table', tip: 'Copy table name (' + etn + ')', value: etn, what: 'table name' });
    } else if (p.pageType === 'entitylist') {
      res.kind = 'list';
      res.items.push({ type: 'copy', label: 'Copy link', icon: 'link', tip: 'Copy list link', value: pageLink('entitylist'), what: 'list link' });
      res.items.push({ type: 'copy', label: 'Copy table', icon: 'table', tip: 'Copy table name (' + etn + ')', value: etn, what: 'table name' });
      res.items.push({ type: 'open', label: 'First 5 rows', icon: 'json', tip: 'Open first 5 rows (Web API, JSON)', value: api + '?$top=5' });
    }
    return res;
  }

  // A short note to paste into a ticket or a case: where the tester was and which record.
  // o = { env, envUrl, prod, title, link, etn, id, name, at (ms) }. Every value is cleaned and capped.
  function ticketNote(o) {
    o = o || {};
    function s(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''; }
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    var L = [], link = '', d = new Date(typeof o.at === 'number' && isFinite(o.at) ? o.at : Date.now());
    try { var u = new URL(o.link); if (u.protocol === 'https:') link = u.href.slice(0, 1500); } catch (e) { /* no link */ }
    var etn = typeof o.etn === 'string' && /^[a-z0-9_]+$/i.test(o.etn) ? o.etn.slice(0, 100) : '';
    var id = typeof o.id === 'string' && GUID.test(o.id) ? o.id : '';
    function add(k, v) { if (v) L.push(k + ': ' + v); }
    // The environment is shown as its web address (the address of the Dynamics org). Pages with no environment address (maker portal) show the environment name.
    var envUrl = '';
    try { var eu = new URL(o.envUrl); if (eu.protocol === 'https:') envUrl = eu.origin.slice(0, 200); } catch (e) { /* use the name */ }
    add('Environment', (envUrl || s(o.env, 60)) + (o.prod ? ' (PRODUCTION)' : ''));
    if (etn || id) {
      add('Record', s(o.name, 80));
      add('Table', etn);
      add('Record ID', id);
    } else add('Page', s(o.title, 120));
    add('Link', link);
    add('Time', d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()));
    return L.join('\n');
  }
  // Recent records of one environment, ready to show: [{ label, sub, url, others: [{ name, color, url }] }]
  function recentItems(cfg, env, list) {
    var out = [];
    (list || []).forEach(function (r) {
      var url = recordLink(env, r.e, r.i);
      if (!url) return;
      var others = [];
      cfg.envs.forEach(function (x) {
        if (x.name === env.name || (x.crmHost && x.crmHost === env.crmHost)) return;
        var l = recordLink(x, r.e, r.i);
        if (l) others.push({ name: x.name, color: x.color, url: l });
      });
      out.push({ label: r.n || (r.e + ' ' + r.i.slice(0, 8)), sub: r.e, url: url, others: others });
    });
    return out;
  }

  // ---------- Dev Tools panel (shared by the on-page panel and the toolbar popup) ----------
  var ICONS = {
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16',
    note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
    text: 'M5 6V4h14v2M12 4v16M9 20h6',
    external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
    code: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12',
    json: 'M9 4C7 4 7 6 7 8s0 3-2 4c2 1 2 2 2 4s0 4 2 4M15 4c2 0 2 2 2 4s0 3 2 4c-2 1-2 2-2 4s0 4-2 4',
    bug: 'M9 9h6v7a3 3 0 0 1-6 0zM10 6a2 2 0 0 1 4 0v3M9 12H5M15 12h4M9 16l-3 2M15 16l3 2',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c0-4 4-6 8-6s8 2 8 6',
    users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.8c2.2.6 3.5 2.3 3.5 5.2',
    sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4',
    box: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
    flowchart: 'M5 5h5v5H5zM14 14h5v5h-5zM10 7.5h4a2 2 0 0 1 2 2V14',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
    plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
    bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    copy: 'M9 9h11v11H9zM5 15V4h10',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    choices: 'M4 5h4v4H4zM4 15h4v4H4zM11 7h9M11 17h9',
    unlock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 7.5-2M12 15v2'
  };


  // ---------- Field history (reads audit rows, builds "who changed what last") ----------
  // Audit details name a column either as "name" or as "_name_value" (lookups). Annotation keys contain "@".
  function histKey(k) {
    if (typeof k !== 'string' || k.indexOf('@') !== -1 || k.length > 120) return null;
    var m = /^_([a-z0-9_]+)_value$/i.exec(k);
    var n = m ? m[1] : k;
    return /^[a-z0-9_]+$/i.test(n) ? n.toLowerCase() : null;
  }
  // Shows one stored value as plain text: the formatted text when Dynamics gave one, else the raw value.
  function histVal(obj, key) {
    if (!obj || typeof obj !== 'object') return '(empty)';
    var f = obj[key + '@OData.Community.Display.V1.FormattedValue'], v = typeof f === 'string' && f ? f : obj[key];
    if (v === null || v === undefined || v === '') return '(empty)';
    if (typeof v === 'object') return '(empty)';
    return String(v).replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);
  }
  // rows = newest first: [{ who, at, op (1 create, 2 update), oldV, newV }]
  // Returns { fieldName: { who, at, op, was, now, n, list } } for every field that changed in these rows.
  // who/at/was/now describe the NEWEST change; n is how many rows touched the field; list holds the
  // newest `perField` changes (newest first) as { who, at, op, was, now }.
  function histBuild(rows, perField) {
    var map = {}, cap = Math.max(0, Math.min(10, parseInt(perField, 10) || 0));
    (Array.isArray(rows) ? rows : []).forEach(function (r) {
      if (!r || typeof r !== 'object') return;
      var keys = {};
      [r.oldV, r.newV].forEach(function (o) {
        if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { var n = histKey(k); if (n && !keys[n]) keys[n] = k; });
      });
      Object.keys(keys).forEach(function (n) {
        var k = keys[n], hit = map[n];
        var entry = { who: String(r.who || '').slice(0, 120), at: String(r.at || '').slice(0, 40), op: r.op === 1 ? 1 : 2,
          was: r.op === 1 ? '' : histVal(r.oldV, k), now: histVal(r.newV, k) };
        if (hit) { hit.n++; if (hit.list.length < cap) hit.list.push(entry); return; }
        map[n] = { who: entry.who, at: entry.at, op: entry.op, was: entry.was, now: entry.now, n: 1, list: cap ? [entry] : [] };
      });
    });
    return map;
  }


  // ---------- Form script map (reads the form definition, lists libraries and event handlers) ----------
  // Turns the form's definition (XML text) into a plain list. Everything is trimmed and capped; nothing is run.
  function cleanScripts(d) {
    if (!d || typeof d !== 'object') return null;
    function s(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max) : ''; }
    var out = { kind: 'scripts', etn: /^[a-z0-9_]+$/i.test(d.etn || '') ? d.etn.slice(0, 100) : '', formName: s(d.formName, 120), env: s(d.env, 60),
      color: /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : '#2f6fb5', libs: [], events: [], at: Date.now() };
    var budget = 3000;
    (Array.isArray(d.libs) ? d.libs : []).slice(0, 300).forEach(function (l) { var n = s(l && l.name, 200); if (n) out.libs.push({ name: n }); });
    (Array.isArray(d.events) ? d.events : []).slice(0, 1000).forEach(function (e) {
      if (!e || typeof e !== 'object' || budget <= 0) return;
      var ev = { ev: s(e.ev, 40).toLowerCase(), target: s(e.target, 100), handlers: [] };
      (Array.isArray(e.handlers) ? e.handlers : []).slice(0, 100).forEach(function (h) {
        if (!h || typeof h !== 'object' || budget <= 0) return;
        budget--;
        ev.handlers.push({ fn: s(h.fn, 200), lib: s(h.lib, 200), on: h.on !== false, pass: h.pass === true, params: s(h.params, 200) });
      });
      if (ev.ev && ev.handlers.length) out.events.push(ev);
    });
    return out;
  }
  // xml = the form's definition text; DP = a DOMParser class (the page's, or a test one).
  function parseFormXml(xml, DP) {
    var doc = new DP().parseFromString(String(xml || ''), 'text/xml');
    if (!doc || !doc.documentElement || doc.getElementsByTagName('parsererror').length) return null;
    var out = { libs: [], events: [] };
    var libs = doc.getElementsByTagName('Library');
    for (var i = 0; i < libs.length && i < 300; i++) out.libs.push({ name: libs[i].getAttribute('name') || '' });
    var evs = doc.getElementsByTagName('event');
    for (var j = 0; j < evs.length && j < 1000; j++) {
      var e = evs[j], target = e.getAttribute('attribute') || '', p = e.parentNode;
      if (!target) { // events written inside a control belong to that control
        var up = e.parentNode;
        while (up && up.nodeType === 1 && up.nodeName !== 'control' && up.nodeName !== 'tab' && up.nodeName !== 'section') up = up.parentNode;
        if (up && up.nodeType === 1 && up.getAttribute) target = up.getAttribute('id') || up.getAttribute('name') || '';
      }
      var item = { ev: e.getAttribute('name') || '', target: target, handlers: [] };
      var hs = e.getElementsByTagName('Handler');
      for (var k = 0; k < hs.length && k < 100; k++) {
        var h = hs[k];
        item.handlers.push({ fn: h.getAttribute('functionName') || '', lib: h.getAttribute('libraryName') || '', on: h.getAttribute('enabled') !== 'false',
          pass: h.getAttribute('passExecutionContext') === 'true', params: h.getAttribute('parameters') || '' });
      }
      out.events.push(item);
    }
    return out;
  }

  // Options for the open form (record pages only). Each one is handled by content.js.
  var FORM_ITEMS = [
    { action: 'names', label: 'Field names', icon: 'copy', tip: 'Show the logical name next to every field on the form. Click a name to copy it. Click this again to hide them' },
    { action: 'fieldList', label: 'Field list', icon: 'list', tip: 'Open all fields on this form (label, logical name, type) in a new tab' },
    { action: 'choices', label: 'Choice values', icon: 'choices', tip: 'Open the choice (option set) values of the fields on this form in a new tab' },
    { action: 'power', label: 'Power View', icon: 'unlock', tip: 'Show every hidden tab, section and field, and unlock read-only fields (screen only, nothing is saved)' },
    { action: 'history', label: 'Field history', icon: 'clock', tip: 'Hover a field to see who last changed it, when, and the old value. Reads the audit history of this record from your own Dynamics environment. Click this again to turn it off' },
    { action: 'scripts', label: 'Script map', icon: 'flowchart', tip: 'Open a list of every script file and function this form runs, grouped by event (on load, on change, on save). Read only' }
  ];
  var NOTE_ITEM = { action: 'note', label: 'Ticket note', icon: 'note', tip: 'Copy a short note for a ticket or test result: environment, record name, table, record ID, link and time' };
  var BUG_ITEM = { action: 'bug', label: 'Bug report', icon: 'bug', tip: 'Start a bug report with a screenshot and the details testers usually add (environment, record, form, version, roles). Nothing is sent anywhere' };

  // The facts for a bug report come from the page, so every value is checked and capped here.
  // Used by the page script (content.js), the toolbar popup and the background worker.
  function cleanBug(d) {
    if (!d || typeof d !== 'object') return null;
    function s(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max) : ''; }
    function guid(v) { return typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : null; }
    function word(v, max) { return typeof v === 'string' && v.length <= max && /^[a-z0-9_]+$/i.test(v) ? v : ''; }
    var e = d.env && typeof d.env === 'object' ? d.env : {}, p = d.page && typeof d.page === 'object' ? d.page : {}, b = d.bug && typeof d.bug === 'object' ? d.bug : {};
    var url = '';
    try { var u = new URL(d.url); if (u.protocol === 'https:') url = u.href.slice(0, 1500); } catch (x) { /* no link */ }
    var out = {
      url: url, title: s(d.title, 300),
      env: { name: s(e.name, 60), color: /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#2f6fb5', prod: e.prod === true },
      page: { pageType: word(p.pageType, 40), entityName: word(p.entityName, 100), entityId: guid(p.entityId) },
      bug: { roles: [], version: s(b.version, 40), client: s(b.client, 30), clientState: s(b.clientState, 30), formFactor: s(b.formFactor, 10),
        form: null, dirty: typeof b.dirty === 'boolean' ? b.dirty : null, screen: s(b.screen, 60), lang: s(b.lang, 20), tz: s(b.tz, 60) }
    };
    if (Array.isArray(b.roles)) b.roles.slice(0, 30).forEach(function (r) { var t = s(r, 80); if (t) out.bug.roles.push(t); });
    if (b.form && typeof b.form === 'object') out.bug.form = { id: guid(b.form.id), name: s(b.form.name, 100), etn: word(b.form.etn, 100) };
    return out;
  }
  // Minimum bug-report data when the page cannot be asked (for example it was open before the extension updated).
  function bugBase(ctx, url, title) {
    return { url: url, title: title || '', env: { name: ctx.env.name, color: ctx.env.color, prod: !!ctx.env.prod }, page: {}, bug: {} };
  }
  function iconSvg(doc, key) {
    var ns = 'http://www.w3.org/2000/svg', s = doc.createElementNS(ns, 'svg'), p = doc.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '18'); s.setAttribute('height', '18');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.7');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('d', ICONS[key] || ICONS.link); s.appendChild(p);
    return s;
  }
  // Styles for the tiles. The same text is used inside the page's shadow DOM and in the popup.
  var TOOLS_CSS =
    '.dt{--c:#2f6fb5;color:#26323c;font:13px "Segoe UI",system-ui,sans-serif}' +
    '.dt *{box-sizing:border-box}' +
    '.dt-head{display:flex;align-items:center;gap:8px;padding:2px 2px 4px}' +
    '.dt-dot{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none}' +
    '.dt-title{font-weight:700;font-size:14px}' +
    '.dt-keys{margin-left:auto;font-size:11px;color:#5d6b76}' +
    '.dt-x{border:0;background:none;font-size:18px;line-height:1;color:#6b7a86;cursor:pointer;padding:0 4px;border-radius:4px}' +
    '.dt-x:hover{background:#eef2f5}' +
    '.dt-sec{font-size:10.5px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#5d6b76;margin:8px 2px 4px}' +
    '.dt-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}' +
    '.dt-tile{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:3px;min-height:54px;padding:6px 1px 4px;border:1px solid #e3e8ec;border-radius:8px;background:#f6f8f9;color:#26323c;font:inherit;font-size:10px;line-height:1.15;text-align:center;cursor:pointer}' +
    '.dt-tile svg{color:var(--c);flex:none}' +
    '.dt-tile span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:100%}' +
    '.dt-tile:hover,.dt-tile:focus-visible{background:color-mix(in srgb,var(--c) 14%,white);border-color:color-mix(in srgb,var(--c) 55%,white);outline:none}' +
    '.dt-tile.on{background:color-mix(in srgb,var(--c) 18%,white);border-color:var(--c)}' +
    '.dt-hint{margin:2px 2px 0;padding:5px 8px;border-radius:6px;background:#f1f4f6;color:#5d6b76;font-size:11.5px;line-height:1.35}' +
    '.dt-hint.warn{background:#fff4e5;color:#7a4b00}' +
    '.dt-rec{display:flex;align-items:center;gap:4px;margin:0 0 3px}' +
    '.dt-rec-main{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;border:1px solid #e3e8ec;border-radius:8px;background:#f6f8f9;padding:4px 8px;font:inherit;color:#26323c;cursor:pointer;text-align:left}' +
    '.dt-rec-main:hover,.dt-rec-main:focus-visible{background:color-mix(in srgb,var(--c) 14%,white);border-color:color-mix(in srgb,var(--c) 55%,white);outline:none}' +
    '.dt-rec-main b{font-weight:600;font-size:12px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.dt-rec-main i{font-style:normal;font-size:10.5px;color:#5d6b76}' +
    '.dt-rec-o{width:16px;height:16px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #c8d1d8;cursor:pointer;padding:0;flex:none}' +
    '.dt-toast{display:none;margin-top:8px;padding:5px 9px;border-radius:6px;background:#e6f4ea;color:#1e5e2f;font-size:12px}' +
    '.dt-toast.on{display:block}.dt-toast.err{background:#fdecec;color:#8b1e1b}';

  // Fills `box` with the Dev Tools panel. o = { doc, env, color, title, keys, info, loading, links, onCopy(value, what), onOpen(url), onClose }
  // Returns { toast(text, isError) }.
  function renderTools(box, o) {
    var doc = o.doc || document;
    function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    box.innerHTML = '';
    var root = el('div', 'dt'); root.style.setProperty('--c', o.color || '#2f6fb5');
    var head = el('div', 'dt-head');
    head.appendChild(el('span', 'dt-dot'));
    head.appendChild(el('span', 'dt-title', o.title));
    if (o.keys) head.appendChild(el('span', 'dt-keys', o.keys));
    if (o.onClose) {
      var x = el('button', 'dt-x', '×'); x.type = 'button'; x.title = 'Close'; x.setAttribute('aria-label', 'Close');
      x.addEventListener('click', o.onClose); head.appendChild(x);
      if (!o.keys) x.style.marginLeft = 'auto';
    }
    root.appendChild(head);
    function tile(grid, it, copy) {
      var b = el('button', 'dt-tile' + (copy ? ' copy' : '')); b.type = 'button'; b.title = it.tip || it.label;
      b.appendChild(iconSvg(doc, it.icon)); b.appendChild(el('span', '', it.label));
      b.addEventListener('click', function () { if (copy) o.onCopy(it.value, it.what); else o.onOpen(it.value || it.url); });
      grid.appendChild(b);
    }
    function section(t, items, copyMode) {
      root.appendChild(el('div', 'dt-sec', t));
      var g = el('div', 'dt-grid');
      items.forEach(function (it) { tile(g, it, copyMode(it)); });
      root.appendChild(g);
    }
    var info = o.info;
    if (o.loading) {
      root.appendChild(el('div', 'dt-sec', 'This page'));
      root.appendChild(el('div', 'dt-hint', 'Reading the open page...'));
    } else if (info && info.kind !== 'none') {
      section((info.kind === 'record' ? 'This record - ' : info.kind === 'new' ? 'New record - ' : 'This list - ') + info.etn, info.items, function (it) { return it.type === 'copy'; });
      if (info.kind === 'new') root.appendChild(el('div', 'dt-hint', 'Save the record to get its link, ID and Web API address.'));
      else if (info.guessed) root.appendChild(el('div', 'dt-hint warn', 'The Web API address uses a guessed table plural. If it shows an error, the table has an unusual plural.'));
      if ((info.kind === 'record' || info.kind === 'new') && o.onForm) {
        root.appendChild(el('div', 'dt-sec', 'This form'));
        var fg = el('div', 'dt-grid');
        FORM_ITEMS.forEach(function (it) {
          var on = !!(o.isOn && o.isOn(it.action));
          var b = el('button', 'dt-tile' + (on ? ' on' : '')); b.type = 'button'; b.title = it.tip;
          if (it.action === 'names' || it.action === 'history') b.setAttribute('aria-pressed', on ? 'true' : 'false');
          b.appendChild(iconSvg(doc, it.icon)); b.appendChild(el('span', '', it.label));
          b.addEventListener('click', function () { o.onForm(it.action); });
          fg.appendChild(b);
        });
        root.appendChild(fg);
      }
    } else if (info) {
      root.appendChild(el('div', 'dt-sec', 'This page'));
      root.appendChild(el('div', 'dt-hint', 'No record found on this tab. Open a record or a table list, then open Dev Tools again.'));
    }
    if (o.recent && o.recent.length && o.onOpen) {
      root.appendChild(el('div', 'dt-sec', 'Recent records'));
      o.recent.forEach(function (r) {
        var row = el('div', 'dt-rec'), mb = el('button', 'dt-rec-main'); mb.type = 'button'; mb.title = 'Open this record again';
        mb.appendChild(el('b', '', r.label)); mb.appendChild(el('i', '', r.sub));
        mb.addEventListener('click', function () { o.onOpen(r.url); });
        row.appendChild(mb);
        (r.others || []).forEach(function (x) {
          var d = el('button', 'dt-rec-o'); d.type = 'button'; d.style.background = x.color;
          d.title = 'Try the same record ID in ' + x.name; d.setAttribute('aria-label', 'Try the same record ID in ' + x.name);
          d.addEventListener('click', function () { o.onOpen(x.url); });
          row.appendChild(d);
        });
        root.appendChild(row);
      });
    }
    if (o.onBug || o.onNote) {
      root.appendChild(el('div', 'dt-sec', 'Testing'));
      var bg = el('div', 'dt-grid');
      if (o.onNote) {
        var nb = el('button', 'dt-tile'); nb.type = 'button'; nb.title = NOTE_ITEM.tip;
        nb.appendChild(iconSvg(doc, NOTE_ITEM.icon)); nb.appendChild(el('span', '', NOTE_ITEM.label));
        nb.addEventListener('click', function () { o.onNote(); });
        bg.appendChild(nb);
      }
      if (o.onBug) {
        var bb = el('button', 'dt-tile'); bb.type = 'button'; bb.title = BUG_ITEM.tip;
        bb.appendChild(iconSvg(doc, BUG_ITEM.icon)); bb.appendChild(el('span', '', BUG_ITEM.label));
        bb.addEventListener('click', function () { o.onBug(); });
        bg.appendChild(bb);
      }
      root.appendChild(bg);
    }
    var groups = [], map = {};
    (o.links || []).forEach(function (l) { if (!map[l.group]) { map[l.group] = []; groups.push(l.group); } map[l.group].push(l); });
    groups.forEach(function (g) { section(g, map[g], function () { return false; }); });
    var toastEl = el('div', 'dt-toast'); toastEl.setAttribute('role', 'status'); root.appendChild(toastEl);
    box.appendChild(root);
    var timer = 0;
    return { toast: function (t, err) {
      toastEl.textContent = t; toastEl.className = 'dt-toast on' + (err ? ' err' : '');
      clearTimeout(timer); timer = setTimeout(function () { toastEl.className = 'dt-toast'; }, 2200);
    } };
  }

  // ---------- Easy setup: spot environments that are not set up yet ----------
  var CRM_HOST = /^[a-z0-9][a-z0-9-]*\.crm\d*\.dynamics\.com$/;
  var TAGS = [ // first match wins; [regex on host/name words, name, colour, production?]
    [/^(pre-?prod|preprd|pprd|pprod|stg|stage|staging)$/, 'Pre-Prod', '#E8625F', false],
    [/^(prod|prd|live|production)$/, 'PROD', '#607D8B', true],
    [/^(uat|acc|acceptance)$/, 'UAT', '#9B6FD6', false],
    [/^(sit|int|integration)$/, 'SIT', '#3F93E0', false],
    [/^(test|tst|qa)$/, 'Test', '#F29A3F', false],
    [/^(train|training|trn)$/, 'Training', '#7CB342', false],
    [/^(hotfix|hf|support)$/, 'Hotfix', '#D4A017', false],
    [/^(dev|develop|development|sandbox|sbx)$/, 'DEV', '#33B5A0', false]
  ];
  var SPARE = ['#3F93E0', '#33B5A0', '#9B6FD6', '#F29A3F', '#E8625F', '#7CB342', '#D4A017', '#00838F', '#C2185B', '#5C6BC0'];

  function isCrmHost(h) { return CRM_HOST.test(String(h || '').toLowerCase()); }

  // A page that looks like a Dynamics / maker environment but is not in the settings yet.
  function candidate(cfg, loc) {
    if (detect(cfg, loc)) return null;
    var host = String(loc.hostname || '').toLowerCase();
    if (isCrmHost(host)) {
      var app = '';
      try { app = (new URLSearchParams(loc.search || '').get('appid') || '').toLowerCase(); } catch (e) { /* ignore */ }
      return { kind: 'crm', crmHost: host, crmApp: GUID.test(app) ? app : '' };
    }
    if (MAKER_HOST.test(host)) {
      var m = String(loc.pathname || '').match(/\/(?:e|environments)\/([0-9a-f-]{36})/i);
      if (m && GUID.test(m[1].toLowerCase())) return { kind: 'maker', makerId: m[1].toLowerCase() };
    }
    return null;
  }

  function guessTag(words) {
    for (var i = 0; i < words.length; i++) for (var t = 0; t < TAGS.length; t++) if (TAGS[t][0].test(words[i])) return TAGS[t];
    return null;
  }
  function uniqueName(cfg, name) {
    var used = {}, n = name, i = 2;
    cfg.envs.forEach(function (e) { used[e.name.toLowerCase()] = 1; });
    while (used[n.toLowerCase()]) n = name + ' ' + (i++);
    return n;
  }
  function freeColour(cfg, want) {
    var used = {};
    cfg.envs.forEach(function (e) { used[e.color] = 1; });
    if (want && !used[want]) return want;
    for (var i = 0; i < SPARE.length; i++) if (!used[SPARE[i]]) return SPARE[i];
    return want || SPARE[cfg.envs.length % SPARE.length];
  }

  // Best guess at name, colour and production flag. extra = { orgName, makerName } when the page told us.
  function guessEnv(cfg, cand, extra) {
    extra = extra || {};
    var words = [], label = '';
    if (cand.crmHost) { label = cand.crmHost.split('.')[0]; words = label.split(/[-_]+/); }
    var hint = String(extra.orgName || extra.makerName || '');
    if (hint) words = words.concat(hint.toLowerCase().split(/[^a-z0-9]+/));
    var tag = guessTag(words.filter(Boolean)), name, color, prod;
    if (tag) {
      name = tag[1]; color = tag[2]; prod = tag[3];
      var taken = cfg.envs.some(function (e) { return e.name.toLowerCase() === name.toLowerCase(); });
      if (taken && label && label.toLowerCase() !== name.toLowerCase()) { name = label.toUpperCase().slice(0, 14); color = ''; }
    }
    else if (label) { name = label.toUpperCase().slice(0, 14); color = ''; prod = true; } // no dev/test word in the address: often the live one
    else { name = hint ? hint.slice(0, 24) : 'Maker env'; color = ''; prod = false; }
    name = uniqueName(cfg, name);
    color = freeColour(cfg, color);
    return normalizeEnv({ name: name, color: color, prod: prod, crmHost: cand.crmHost || '', crmApp: cand.crmApp || '', makerId: cand.makerId || extra.makerId || '' });
  }

  // Environments that are missing the other half (CRM or maker), so a new page can be joined to them.
  function joinable(cfg, cand) {
    var out = [];
    cfg.envs.forEach(function (e, i) { if (cand.kind === 'crm' ? !e.crmHost : !e.makerId) out.push({ index: i, name: e.name }); });
    return out;
  }

  // Adds env (or joins it into cfg.envs[joinIndex]). Returns a new settings object.
  function addEnv(cfg, env, joinIndex) {
    var out = normalize(JSON.parse(JSON.stringify(cfg)));
    if (joinIndex != null && out.envs[joinIndex]) {
      var t = out.envs[joinIndex];
      ['crmHost', 'crmApp', 'makerId', 'crmExtra'].forEach(function (k) { if (!t[k] && env[k]) t[k] = env[k]; });
      // a maker-only environment had no real name yet; the CRM address usually gives a better one
      if (/^Maker env( \d+)?$/.test(t.name) && env.name && !/^Maker env/.test(env.name) &&
          !out.envs.some(function (e) { return e !== t && e.name.toLowerCase() === env.name.toLowerCase(); })) { t.name = env.name; t.label = ''; }
    } else {
      out.envs.push(normalizeEnv(env));
    }
    return normalize(out);
  }

  // Reads any text (an email, a list of bookmarks...) and returns the environments found in it.
  // Returns [{ env, isNew, existing }] - existing is the name of a matching configured environment.
  function envsFromText(cfg, text) {
    var urls = String(text || '').match(/https?:\/\/[^\s"'<>()]+/gi) || [];
    var byKey = {}, list = [], work = normalize(JSON.parse(JSON.stringify(cfg)));
    urls.forEach(function (raw) {
      if (list.length >= 50) return; // a paste never needs more than this; keeps huge pastes fast
      var u;
      try { u = new URL(raw.replace(/[.,;]+$/, '')); } catch (e) { return; }
      var known = detect(cfg, u);
      var c = known ? null : candidate(cfg, u);
      var key = known ? 'known:' + known.env.name : c ? (c.crmHost || c.makerId) : null;
      if (!key || byKey[key]) {
        if (key && c && c.crmApp && byKey[key].env && !byKey[key].env.crmApp) byKey[key].env.crmApp = c.crmApp;
        return;
      }
      var item = known ? { env: known.env, isNew: false, existing: known.env.name } : { env: guessEnv(work, c), isNew: true, kind: c.kind };
      if (item.isNew) work.envs.push(item.env); // so the next guess gets a different name and colour
      byKey[key] = item; list.push(item);
    });
    return list;
  }

  // ---------- Header CSS ----------
  function q(s) { return String(s).replace(/[^A-Za-z0-9 \-]/g, ''); }

  function cssFor(cfg, ctx) {
    if (!ctx) return '';
    var f = cfg.features, L = cfg.layout, e = ctx.env, label = q(e.label), css = '';
    var Z = 'pointer-events:none;z-index:2147483647';
    if (ctx.kind === 'maker') {
      var c = e.color;
      if (f.headerTint) css += 'html::after{content:"";position:fixed;left:0;right:0;top:0;height:' + L.makerBarHeight + 'px;background:' + c + ';mix-blend-mode:color;pointer-events:none;z-index:2147483646}';
      if (f.headerPill) css += 'html::before{content:"' + label + '";position:fixed;left:' + L.makerPillLeft + 'px;top:10px;height:28px;padding:0 12px;background:' + c + ';color:' + textOn(c) + ';box-shadow:0 0 0 2px #fff;font:700 12px/28px "Segoe UI",sans-serif;letter-spacing:.5px;border-radius:14px;' + Z + '}';
    } else {
      var d = e.color, t = textOn(d);
      if (f.headerTint) css += 'html::after{content:"";position:fixed;left:0;right:0;top:0;height:' + L.crmBarHeight + 'px;background:' + d + ';mix-blend-mode:color;pointer-events:none;z-index:2147483646}';
      if (f.headerPill) css += 'html::before{content:"' + label + '";position:fixed;left:' + L.crmPillLeft + 'px;top:12px;height:26px;padding:0 9px;background:' + d + ';color:' + t + ';font:700 11px/26px "Segoe UI",sans-serif;letter-spacing:.5px;border-radius:13px;' + Z + '}';
    }
    if (e.prod && f.prodHighlight && cfg.warnWords.length) {
      // The content script marks the buttons whose label has a warning word as a whole word, the same rule the confirm box uses.
      css += ':is(button,[role="button"],[role="menuitem"],input[type="button"],input[type="submit"])[data-envradar-risk]{outline:2px solid #D9534F !important;background-color:#FDECEC !important;color:#8B1E1B !important}';
    }
    return css;
  }

  function warnRegex(cfg) {
    if (!cfg.warnWords.length) return null;
    return new RegExp('\\b(' + cfg.warnWords.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')\\b', 'i');
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  g.ENVRADAR = {
    DEFAULTS: DEFAULTS, ENV_DEFAULT: ENV_DEFAULT, normalize: normalize, normalizeEnv: normalizeEnv,
    load: load, save: save, onChange: onChange, textOn: textOn, detect: detect,
    crmHome: crmHome, crmSettings: crmSettings, maker: maker, flows: flows,
    parseSource: parseSource, buildTarget: buildTarget, fromLink: fromLink,
    adminLinks: adminLinks, recordInfo: recordInfo, guessSet: guessSet,
    isCrmHost: isCrmHost, isMakerHost: function (h) { return MAKER_HOST.test(String(h || '').toLowerCase()); }, candidate: candidate, guessEnv: guessEnv, joinable: joinable, addEnv: addEnv, envsFromText: envsFromText,
    IGNORE_KEY: 'envradarIgnore', loadIgnored: loadIgnored, addIgnored: addIgnored, uniqueNames: uniqueNames, recentKey: recentKey, MAX_ENVS: 24,
    ticketNote: ticketNote,recentItems: recentItems, cleanRecent: cleanRecent, loadRecent: loadRecent, addRecent: addRecent, clearRecent: clearRecent, onRecentChange: onRecentChange, recordLink: recordLink,
    cleanBug: cleanBug, bugBase: bugBase, cleanScripts: cleanScripts, parseFormXml: parseFormXml, histKey: histKey, histVal: histVal, histBuild: histBuild,
    renderTools: renderTools, TOOLS_CSS: TOOLS_CSS, toolColor: function (ctx) { return ctx.env.color; },
    cssFor: cssFor, warnRegex: warnRegex, esc: esc, pageText: pageText
  };
})(typeof self !== 'undefined' ? self : this);
