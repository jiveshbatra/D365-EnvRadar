/* Runs on Power Apps / Power Automate / Dynamics pages. Does nothing unless the page
   belongs to an environment configured in the extension settings. */
(function () {
  'use strict';
  if (window.top !== window) return;
  var M = window.MIMO;
  var cfg = null, ctx = null, styleEl = null;
  var SHORTCUT = { code: 'KeyE', ctrl: true, shift: true };

  // ---------- Ask the page (main world) which workspace tab is open ----------
  // The answer comes from the web page, so treat it as untrusted: keep only values of the expected shape.
  var GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  function safeStr(v, re, max) { v = typeof v === 'string' ? v : ''; return v.length <= max && re.test(v) ? v : null; }
  function cleanPage(v) {
    if (!v || typeof v !== 'object') return null;
    return {
      pageType: safeStr(v.pageType, /^[a-z0-9_]+$/i, 40), entityName: safeStr(v.entityName, /^[a-z0-9_]+$/i, 100),
      entityId: safeStr(v.entityId, GUID_RE, 36), dashboardId: safeStr(v.dashboardId, GUID_RE, 36),
      entitySet: safeStr(v.entitySet, /^[a-z0-9_]+$/i, 100), orgName: safeStr(v.orgName, /^[a-z0-9_ .-]+$/i, 60),
      envId: safeStr(v.envId, GUID_RE, 36), source: safeStr(v.source, /^[a-z ]+$/i, 30) || 'none'
    };
  }

  // Form fields come from the web page too, so every value is checked and capped before it is used.
  function cleanForm(f) {
    if (!f || typeof f !== 'object' || !f.found || !Array.isArray(f.fields)) return null;
    var NAME = /^[a-z0-9_.]+$/i, TYPE = /^[a-z]+$/i;
    function txt(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').slice(0, max) : ''; }
    var out = { etn: safeStr(f.etn, /^[a-z0-9_]+$/i, 100) || '', fields: [] };
    f.fields.slice(0, 1500).forEach(function (r) {
      if (!r || !safeStr(r.n, NAME, 100)) return;
      var x = { n: r.n, t: safeStr(r.t, TYPE, 40) || '', l: txt(r.l, 200), rq: safeStr(r.rq, /^[a-z]+$/, 20) || '',
        vis: typeof r.vis === 'boolean' ? r.vis : null, dis: typeof r.dis === 'boolean' ? r.dis : null, opts: null };
      if (Array.isArray(r.opts)) {
        x.opts = [];
        r.opts.slice(0, 500).forEach(function (o) {
          if (o && typeof o.v === 'number' && isFinite(o.v)) x.opts.push({ v: Math.round(o.v), t: txt(o.t, 200) });
        });
      }
      out.fields.push(x);
    });
    return out;
  }
  function cleanPower(p) {
    if (!p || typeof p !== 'object' || !p.found) return null;
    function n(v) { return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(9999, Math.round(v))) : 0; }
    return { tabs: n(p.tabs), sections: n(p.sections), shown: n(p.shown), unlocked: n(p.unlocked) };
  }

  // action: '' | 'meta' | 'form' | 'power'. cb(page, extra) where extra = { form, power } (already checked).
  function askPage(cb, meta, action) {
    var id = Math.random().toString(36).slice(2), done = false, act = action || (meta ? 'meta' : '');
    function finish(d) {
      if (done) return;
      done = true;
      window.removeEventListener('mimoenv:response', h);
      d = d || {};
      cb(cleanPage(d.page), { form: act === 'form' || act === 'names' ? cleanForm(d.form) : null, power: act === 'power' ? cleanPower(d.power) : null });
    }
    function h(ev) {
      try { var d = JSON.parse(ev.detail); if (d.id === id) finish(d); } catch (e) { /* ignore */ }
    }
    window.addEventListener('mimoenv:response', h);
    window.dispatchEvent(new CustomEvent('mimoenv:request', { detail: act ? id + '|' + act : id }));
    setTimeout(function () { finish(null); }, act === 'meta' ? 900 : act ? 1500 : 400);
  }

  // ---------- 1. Header colours and labels ----------
  function applyStyle() {
    var css = M.cssFor(cfg, ctx);
    if (!css) { if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl); return; }
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'mimo-env-style'; }
    if (styleEl.textContent !== css) styleEl.textContent = css;
    if (!styleEl.isConnected) document.documentElement.appendChild(styleEl);
  }

  // ---------- 2. Tab title tag ----------
  var appliedTag = '';
  function applyTitle() {
    var labels = cfg.envs.map(function (e) { return e.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    var clean = document.title;
    // remove the tag we added earlier (even if its label was renamed since), then any current label tag
    if (appliedTag && clean.indexOf(appliedTag) === 0) clean = clean.slice(appliedTag.length).replace(/^\s+/, '');
    if (labels.length) clean = clean.replace(new RegExp('^\\[(' + labels.join('|') + ')\\]\\s*'), '');
    if (!clean.trim()) return; // no title yet (for example a raw data page): nothing to tag
    var tag = ctx && cfg.features.tabTag ? '[' + ctx.env.label + ']' : '';
    var wanted = tag ? tag + ' ' + clean : clean;
    appliedTag = tag;
    // Chrome trims spaces when it reads the title back, so compare trimmed text or this would loop forever
    if (document.title.trim() !== wanted.trim()) document.title = wanted;
  }

  // Only normal web pages are changed. Raw JSON / XML / text pages (for example the Web API links
  // opened from Dev Tools) are left alone so they stay fast and clickable.
  function isWebPage() { return /html/i.test(document.contentType || 'text/html'); }

  // ---------- Open a link in a new tab ----------
  // The background worker normally does this. If it cannot (extension was just updated and this page is
  // old, or the worker did not answer), open the tab straight from the page. This runs inside a click, so Chrome allows it.
  function openTab(url) {
    var done = false;
    function direct(why) {
      if (done) return; done = true;
      try { console.warn('[D365 EnvRadar] opening directly:', why); } catch (e) { /* ignore */ }
      var w = window.open(url, '_blank', 'noopener');
      if (!w && panelApi) panelApi.toast('Your browser blocked the new tab. Allow pop-ups for this site.', true);
    }
    try {
      if (!chrome.runtime || !chrome.runtime.id) { direct('extension reloaded'); return; }
      var timer = setTimeout(function () { direct('no answer'); }, 1500);
      chrome.runtime.sendMessage({ type: 'open', url: url }, function (r) {
        clearTimeout(timer);
        if (chrome.runtime.lastError || !r || !r.ok) direct(chrome.runtime.lastError ? chrome.runtime.lastError.message : 'not confirmed');
        else done = true;
      });
    } catch (e) { direct(String(e)); }
  }

  // ---------- 3. Switch environment ----------
  var host = document.createElement('div');
  host.id = 'mimo-env-tools';
  var root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    '<style>:host{all:initial}' +
    '.fab{position:fixed;bottom:12px;z-index:2147483647;border:0;border-radius:4px;padding:5px 10px;font:600 12px "Segoe UI",sans-serif;background:#26323c;color:#fff;opacity:.55;cursor:pointer}' +
    '.fab:hover,.fab:focus{opacity:1}' +
    '.panel{position:fixed;bottom:48px;z-index:2147483647;width:280px;background:#fff;color:#26323c;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.25);font:14px "Segoe UI",sans-serif;padding:8px;display:none}' +
    '.panel.open{display:block}' +
    '.title{font-size:12px;color:#6b7a86;padding:2px 8px 6px}' +
    '.row{display:flex;align-items:center;gap:10px;width:100%;border:0;background:none;text-align:left;padding:8px;border-radius:6px;font:inherit;color:inherit;cursor:pointer}' +
    '.row:hover:not(:disabled),.row:focus-visible{background:#eef2f5;outline:none}' +
    '.row:disabled{opacity:.5;cursor:default}' +
    '.dot{width:12px;height:12px;border-radius:50%;flex:none}' +
    '.num{width:14px;color:#6b7a86;font-size:12px}' +
    '.cur{margin-left:auto;font-size:11px;color:#6b7a86}' +
    '.note{margin:6px 8px 2px;padding:6px 8px;background:#fff4e5;border-radius:6px;font-size:12px;color:#7a4b00}' +
    '.tools{width:392px;max-height:78vh;overflow:auto;padding:10px}' +
    '</style><style id="dt"></style><button class="fab" type="button" title="Open this page in another environment (Ctrl+Shift+E)">Switch env ⇄</button>' +
    '<div class="panel" role="dialog" aria-label="Switch environment"></div>' +
    '<button class="fab tfab" type="button" title="Dev Tools: record toolbox and admin links (Ctrl+Shift+Y)">Dev Tools ▾</button>' +
    '<div class="panel tools" role="dialog" aria-label="Dev Tools"></div>';
  root.querySelector('#dt').textContent = M.TOOLS_CSS;
  var fab = root.querySelector('.fab');
  var panel = root.querySelector('.panel');
  var choices = [];

  var tfab = root.querySelector('.tfab');
  var tpanel = root.querySelector('.tools');

  function toolsOn() { return !!ctx && (cfg.features.adminLinks || (cfg.features.recordTools && ctx.kind === 'crm')); }

  function placeUi() {
    var showSwitch = !!ctx && cfg.features.switchButton, showTools = toolsOn();
    if ((showSwitch || showTools) && !host.isConnected) document.documentElement.appendChild(host);
    if (!showSwitch) closePanel();
    if (!showTools) closeTools();
    fab.style.display = showSwitch ? '' : 'none';
    tfab.style.display = showTools ? '' : 'none';
    if (!showSwitch && !showTools && host.isConnected) { host.parentNode.removeChild(host); return; }
    var left = 12;
    fab.style.left = left + 'px';
    panel.style.left = left + 'px';
    var tl = left + (showSwitch ? 108 : 0);
    tfab.style.left = tl + 'px';
    tpanel.style.left = tl + 'px';
  }

  function closePanel() { panel.classList.remove('open'); }
  function closeTools() { tpanel.classList.remove('open'); }

  function openPanel() {
    if (!ctx) return;
    closeTools();
    askPage(function (page) {
      var src = M.parseSource(cfg, location.href, ctx.kind === 'crm' ? page : null);
      if (src.error) return;
      panel.innerHTML = '<div class="title">Open this page in a new tab on:</div>';
      choices = [];
      cfg.envs.forEach(function (env) {
        var isCurrent = env === src.env || (src.env && env.name === src.env.name);
        var url = isCurrent ? null : M.buildTarget(cfg, src, env, false);
        if (!isCurrent && !url) return; // this environment has no address for this kind of page
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'row'; b.disabled = isCurrent;
        var n = choices.length + 1;
        b.innerHTML = '<span class="num">' + n + '</span><span class="dot"></span><span></span>' + (isCurrent ? '<span class="cur">you are here</span>' : '');
        b.querySelector('.dot').style.background = env.color;
        b.children[2].textContent = env.name;
        b.addEventListener('click', function (ev) { pick(env, src, ev.shiftKey); });
        panel.appendChild(b);
        choices.push(isCurrent ? null : { env: env, src: src });
      });
      if (src.kind === 'crm') {
        var note = document.createElement('div');
        note.className = 'note';
        note.textContent = 'Found: ' + src.what + '.' + (src.page.pageType === 'entityrecord' ? ' Records have different IDs in each environment, so the list opens. Hold Shift to try the same record ID.' : '');
        panel.appendChild(note);
      }
      panel.classList.add('open');
    });
  }

  function pick(env, src, shift) {
    closePanel();
    var url = M.buildTarget(cfg, src, env, !!shift);
    if (url) openTab(url);
  }

  fab.addEventListener('click', function () { if (panel.classList.contains('open')) closePanel(); else openPanel(); });

  document.addEventListener('keydown', function (ev) {
    if (!cfg || !ctx) return;
    if (ev.code === 'KeyY' && ev.ctrlKey && ev.shiftKey && !ev.altKey && toolsOn()) { ev.preventDefault(); toggleTools(); return; }
    if (tpanel.classList.contains('open') && ev.key === 'Escape') { closeTools(); return; }
    if (!cfg.features.switchButton) return;
    if (ev.code === SHORTCUT.code && ev.ctrlKey === SHORTCUT.ctrl && ev.shiftKey === SHORTCUT.shift && !ev.altKey) {
      ev.preventDefault();
      if (panel.classList.contains('open')) closePanel(); else openPanel();
      return;
    }
    if (!panel.classList.contains('open')) return;
    if (ev.key === 'Escape') { closePanel(); return; }
    var m = /^Digit([1-9])$/.exec(ev.code || '');
    if (m && choices[+m[1] - 1]) {
      ev.preventDefault(); ev.stopPropagation();
      var c = choices[+m[1] - 1];
      pick(c.env, c.src, ev.shiftKey);
    }
  }, true);

  document.addEventListener('click', function (ev) {
    if (!panel.classList.contains('open') && !tpanel.classList.contains('open')) return;
    var path = ev.composedPath ? ev.composedPath() : [ev.target];
    if (path.indexOf(host) === -1) { closePanel(); closeTools(); }
  }, true);

  // ---------- 3b. Dev Tools: record toolbox + admin quick links ----------
  var panelApi = null;
  function copyText(text, what) {
    function done(ok) { if (panelApi) panelApi.toast(ok ? 'Copied ' + what : 'Could not copy. Your browser blocked it.', !ok); }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { legacy(); }); return; }
    } catch (e) { /* fall back */ }
    legacy();
    function legacy() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      root.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      root.removeChild(ta); done(ok);
    }
  }
  function openUrl(u) { openTab(u); closeTools(); }

  // ---- Field names shown on the form ----
  // Puts a small tag with the logical name next to each field label. Click a tag to copy that one name.
  var namesOn = false, namesList = [], namesTick = 0, namesTimer = 0;
  function findLabel(name) {
    function q(s) { try { return document.querySelector(s); } catch (e) { return null; } }
    return q('[data-id="' + name + '-field-label"]') || q('[data-id="' + name + '-FieldSectionItemContainer"] label');
  }
  function flash(b, text) {
    var old = b.getAttribute('data-mimo-fn');
    b.textContent = text;
    setTimeout(function () { b.textContent = old; }, 900);
  }
  function paintNames() {
    var placed = 0;
    namesList.forEach(function (name) {
      var label = findLabel(name);
      if (!label) return;
      placed++;
      if (label.querySelector('[data-mimo-fn]')) return;
      var b = document.createElement('span');
      b.setAttribute('data-mimo-fn', name); b.textContent = name; b.title = 'Click to copy this logical name';
      b.style.cssText = 'display:inline-block;margin-left:6px;padding:0 5px;border:1px dashed #b58900;border-radius:3px;background:#fff8d6;color:#3a3000;font:400 11px/16px Consolas,"Courier New",monospace;cursor:copy;vertical-align:baseline;user-select:none';
      function stop(ev) { ev.preventDefault(); ev.stopPropagation(); }
      b.addEventListener('mousedown', stop, true);
      b.addEventListener('click', function (ev) {
        stop(ev);
        copyText(name, name);
        flash(b, 'copied');
      }, true);
      label.appendChild(b);
    });
    return placed;
  }
  function removeNames() {
    clearInterval(namesTimer); namesTimer = 0; namesList = [];
    var all = document.querySelectorAll('[data-mimo-fn]');
    for (var i = 0; i < all.length; i++) if (all[i].parentNode) all[i].parentNode.removeChild(all[i]);
  }
  function loadNames(cb) {
    askPage(function (page, x) {
      if (x.form && x.form.fields.length) namesList = x.form.fields.map(function (r) { return r.n; });
      if (cb) cb(x.form);
    }, false, 'names');
  }
  function toggleNames() {
    if (namesOn) { namesOn = false; removeNames(); closeTools(); return; }
    namesOn = true;
    loadNames(function (f) {
      if (!f || !f.fields.length) { namesOn = false; if (panelApi) panelApi.toast('No form fields found. Open a record form first.', true); return; }
      var n = paintNames();
      if (!n) { namesOn = false; removeNames(); if (panelApi) panelApi.toast('Could not find the fields on screen.', true); return; }
      closeTools();
      namesTimer = setInterval(function () {
        namesTick++;
        if (namesTick % 3 === 0) loadNames(); // the form can change (next record, other tab)
        paintNames();
      }, 1200);
    });
  }

  // "This form" options: read the open form, then show names, open a report tab, or run Power View.
  function onForm(action) {
    function say(t, err) { if (panelApi) panelApi.toast(t, !!err); }
    if (action === 'names') { toggleNames(); return; }
    askPage(function (page, x) {
      if (action === 'power') {
        if (!x.power) { say('No form is open on this page.', true); return; }
        var p = x.power, total = p.tabs + p.sections + p.shown;
        say('Power View on: ' + total + ' hidden item' + (total === 1 ? '' : 's') + ' shown, ' + p.unlocked + ' field' + (p.unlocked === 1 ? '' : 's') + ' unlocked. Nothing is saved.');
        return;
      }
      var f = x.form;
      if (!f || !f.fields.length) { say('No form fields found. Open a record form first.', true); return; }
      var list = action === 'choices' ? f.fields.filter(function (r) { return r.opts && r.opts.length; }) : f.fields;
      if (action === 'choices' && !list.length) { say('No choice fields on this form.', true); return; }
      var data = { kind: action === 'choices' ? 'choices' : 'fields', etn: f.etn || (page && page.entityName) || '', env: ctx.env.name, color: ctx.env.color, fields: list };
      try {
        chrome.runtime.sendMessage({ type: 'report', data: data }, function (r) {
          if (chrome.runtime.lastError || !r || !r.ok) say('Could not open the list. Reload the page and try again.', true);
          else closeTools();
        });
      } catch (e) { say('Could not open the list. Reload the page and try again.', true); }
    }, false, action === 'power' ? 'power' : 'form');
  }

  function buildTools(page) {
    var src = null, info = null;
    if (ctx.kind === 'crm' && cfg.features.recordTools) {
      src = M.parseSource(cfg, location.href, page);
      info = (!src.error) ? M.recordInfo(src, { entitySet: page && page.entitySet }) : { kind: 'none', items: [] };
    }
    panelApi = M.renderTools(tpanel, {
      doc: document, title: 'Dev Tools - ' + ctx.env.name, color: M.toolColor(ctx), keys: 'Ctrl+Shift+Y',
      info: info, links: cfg.features.adminLinks ? M.adminLinks(cfg, ctx.env) : [],
      onCopy: copyText, onOpen: openUrl, onClose: closeTools, onForm: onForm, isOn: function (a) { return a === 'names' && namesOn; }
    });
  }

  function openTools() {
    if (!toolsOn()) return;
    closePanel();
    if (ctx.kind === 'crm' && cfg.features.recordTools) askPage(function (page) { buildTools(page); tpanel.classList.add('open'); }, true);
    else { buildTools(null); tpanel.classList.add('open'); }
  }
  function toggleTools() { if (tpanel.classList.contains('open')) closeTools(); else openTools(); }
  tfab.addEventListener('click', toggleTools);

  // ---------- 4. Production warning ----------
  var BUTTON_SELECTOR = 'button,[role="button"],[role="menuitem"],input[type="button"],input[type="submit"]';
  function labelOf(el) {
    var t = el.getAttribute('aria-label') || el.getAttribute('title') || el.value || el.textContent || '';
    t = String(t).replace(/\s+/g, ' ').trim();
    return t.length <= 60 ? t : '';
  }
  document.addEventListener('click', function (ev) {
    if (!cfg || !ctx || !ctx.env.prod || !cfg.features.prodWarning) return;
    if (!ev.isTrusted) return;
    var path = ev.composedPath ? ev.composedPath() : [ev.target];
    if (path.indexOf(host) > -1) return;
    var first = path[0];
    var el = first && first.closest ? first.closest(BUTTON_SELECTOR) : null;
    if (!el) return;
    var label = labelOf(el), re = M.warnRegex(cfg);
    if (!label || !re || !re.test(label)) return;
    var ok = window.confirm('⚠ YOU ARE IN ' + ctx.env.name.toUpperCase() + '\n\nYou clicked: "' + label + '"\n\nDo you really want to continue?');
    if (!ok) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);

  // ---------- 5. Easy setup: offer to add an environment that is not set up yet ----------
  var setupHost = null, setupKey = null, setupBusy = false, dismissed = {}, ignored = {};
  var SWATCH = ['#33B5A0', '#3F93E0', '#9B6FD6', '#F29A3F', '#E8625F', '#607D8B', '#7CB342', '#C2185B'];
  try { chrome.storage.local.get(M.IGNORE_KEY, function (r) { ignored = (r && r[M.IGNORE_KEY]) || {}; }); } catch (e) { /* ignore */ }

  function removeSetup() { if (setupHost && setupHost.parentNode) setupHost.parentNode.removeChild(setupHost); setupHost = null; }

  function checkSetup() {
    if (ctx || !cfg.enabled || !isWebPage() || !cfg.features.setupPrompt) { removeSetup(); setupKey = null; return; }
    var cand = M.candidate(cfg, location);
    var key = cand ? (cand.crmHost || cand.makerId) : null;
    if (!key || dismissed[key] || ignored[key]) { if (key !== setupKey) removeSetup(); setupKey = key; return; }
    if (key === setupKey && (setupHost || setupBusy)) return;
    setupKey = key; removeSetup(); setupBusy = true;
    var tries = 0;
    (function ask() { // the CRM app needs a few seconds before it can tell us its name
      askPage(function (page) {
        if (cand.kind === 'crm' && (!page || !page.orgName) && ++tries < 6) { setTimeout(ask, 1500); return; }
        setupBusy = false;
        if (setupKey === key && !M.detect(cfg, location)) showSetup(cand, page || {});
      });
    })();
  }

  function showSetup(cand, page) {
    var env = M.guessEnv(cfg, cand, { orgName: page.orgName });
    if (cand.kind === 'crm' && page.envId) env.makerId = page.envId;
    // Is this the other half of an environment already set up? (CRM app of a maker environment, by its environment ID)
    var link = null;
    if (cand.kind === 'crm' && page.envId) cfg.envs.forEach(function (e, i) { if (!e.crmHost && e.makerId === page.envId) link = { index: i, name: e.name }; });
    var joins = M.joinable(cfg, cand);

    setupHost = document.createElement('div');
    setupHost.id = 'mimo-env-setup';
    var r = setupHost.attachShadow({ mode: 'open' });
    r.innerHTML = '<style>:host{all:initial}' +
      '.c{position:fixed;right:16px;bottom:16px;z-index:2147483647;width:330px;background:#fff;color:#26323c;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.28);font:13px "Segoe UI",sans-serif;padding:14px 14px 12px;border-top:4px solid var(--c)}' +
      '.h{display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px}.h img{width:20px;height:20px;border-radius:5px}' +
      '.x{margin-left:auto;border:0;background:none;font-size:18px;color:#6b7a86;cursor:pointer;line-height:1}' +
      '.s{color:#6b7a86;font-size:12px;line-height:1.4;margin:4px 0 10px;overflow-wrap:break-word}.s b{color:#26323c}' +
      'label{display:block;font-size:11px;font-weight:600;color:#6b7a86;margin:0 0 3px}' +
      'input[type=text],select{width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid #cfd6dc;border-radius:7px;font:inherit;font-size:14px;font-weight:600;color:#26323c}' +
      '.sw{display:flex;gap:6px;margin:10px 0}.sw button{width:22px;height:22px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #cfd6dc;cursor:pointer;padding:0}' +
      '.sw button.on{box-shadow:0 0 0 2px #26323c}' +
      '.p{display:flex;align-items:center;gap:7px;font-size:12.5px;margin:2px 0 12px;cursor:pointer}' +
      '.b{display:flex;gap:8px;align-items:center}' +
      '.go{flex:1;border:0;border-radius:8px;padding:9px 12px;background:var(--c);color:var(--t);font:600 14px "Segoe UI",sans-serif;cursor:pointer}' +
      '.ln{border:0;background:none;color:#6b7a86;font:12px "Segoe UI",sans-serif;cursor:pointer;text-decoration:underline}' +
      '.j{margin:0 0 10px}.ok{font-size:13px;padding:6px 0 2px}' +
      '</style><div class="c" role="dialog" aria-label="Add environment"></div>';
    var c = r.querySelector('.c');
    function paint() { c.style.setProperty('--c', env.color); c.style.setProperty('--t', M.textOn(env.color)); }
    paint();
    var where = cand.crmHost || ('Environment ' + cand.makerId.slice(0, 8) + '...');
    c.innerHTML = '<div class="h"><img alt=""><span>New environment found</span><button class="x" title="Not now" aria-label="Close">×</button></div>' +
      '<div class="s"></div>' +
      '<div class="j"><label>Add as</label><select></select></div>' +
      '<div class="nw"><label>Name</label><input type="text" maxlength="40">' +
      '<div class="sw"></div>' +
      '<label class="p"><input type="checkbox"> This is a production (live) environment</label></div>' +
      '<div class="b"><button class="go" type="button">Add</button><button class="ln" type="button" data-a="never">Never on this site</button></div>';
    c.querySelector('img').src = chrome.runtime.getURL('icons/icon32.png');
    var sEl = c.querySelector('.s'), wb = document.createElement('b'); wb.textContent = where; sEl.appendChild(wb); sEl.appendChild(document.createTextNode(' is not set up yet. Add it to get colours, labels and Dev Tools here.'));
    var sel = c.querySelector('select'), nw = c.querySelector('.nw'), name = c.querySelector('input[type=text]'), prod = c.querySelector('.p input');
    function opt(v, t) { var o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); }
    opt('new', 'A new environment');
    if (link) opt(String(link.index), 'Part of ' + link.name + ' (same environment)');
    joins.forEach(function (j) { if (!link || j.index !== link.index) opt(String(j.index), 'Part of ' + j.name); });
    if (link) sel.value = String(link.index);
    if (sel.options.length < 2) c.querySelector('.j').style.display = 'none';
    var ownColour = env.color;
    function mode() {
      var isNew = sel.value === 'new';
      nw.style.display = isNew ? '' : 'none';
      c.querySelector('.go').textContent = isNew ? 'Add environment' : 'Add to ' + cfg.envs[+sel.value].name;
      env.color = isNew ? ownColour : cfg.envs[+sel.value].color; paint();
    }
    sel.addEventListener('change', mode); mode();
    name.value = env.name; prod.checked = env.prod;
    var sw = c.querySelector('.sw'), cols = SWATCH.indexOf(env.color) < 0 ? [env.color].concat(SWATCH.slice(0, 7)) : SWATCH;
    cols.forEach(function (col) {
      var b = document.createElement('button'); b.type = 'button'; b.style.background = col; b.title = col;
      if (col === env.color) b.className = 'on';
      b.addEventListener('click', function () { env.color = col; ownColour = col; Array.prototype.forEach.call(sw.children, function (x) { x.className = x === b ? 'on' : ''; }); paint(); });
      sw.appendChild(b);
    });
    c.querySelector('.x').addEventListener('click', function () { dismissed[setupKey] = 1; removeSetup(); });
    c.querySelector('[data-a=never]').addEventListener('click', function () {
      ignored[setupKey] = 1; var o = {}; o[M.IGNORE_KEY] = ignored; chrome.storage.local.set(o); removeSetup();
    });
    c.querySelector('.go').addEventListener('click', function () {
      var join = sel.value === 'new' ? null : +sel.value;
      if (join == null) {
        env.name = (name.value.trim() || env.name).slice(0, 40);
        env.label = ''; env.prod = prod.checked;
        cfg.envs.forEach(function (e) { if (e.name.toLowerCase() === env.name.toLowerCase()) env.name += ' 2'; });
      }
      var next = M.addEnv(cfg, env, join);
      M.save(next, function () {
        var shown = join == null ? env.name : cfg.envs[join].name;
        c.innerHTML = '<div class="h"><img alt=""><span></span></div><div class="ok">Colours, tab label and Dev Tools are now on. You can change anything later in Settings.</div>';
        c.querySelector('img').src = chrome.runtime.getURL('icons/icon32.png');
        c.querySelector('span').textContent = shown + ' added';
        setTimeout(removeSetup, 3500);
      });
    });
    document.documentElement.appendChild(setupHost);
  }

  // ---------- Wiring ----------
  function refresh() {
    if (!cfg) return;
    var on = cfg.enabled && isWebPage();
    ctx = on ? M.detect(cfg, location) : null; // turned off, or not a web page: behave as if no environment matched
    if (!on) { removeSetup(); setupKey = null; closePanel(); closeTools(); namesOn = false; removeNames(); }
    applyStyle(); applyTitle(); placeUi(); checkSetup();
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
    if (msg && msg.type === 'mimo:getPage') {
      askPage(function (page) { reply({ url: location.href, page: page }); }, !!msg.meta);
      return true;
    }
  });

  M.load(function (c) {
    cfg = c;
    refresh();
    new MutationObserver(applyTitle2).observe(document.head || document.documentElement, { childList: true, subtree: true, characterData: true });
    setInterval(refresh, 1500); // the maker portal changes address without reloading
  });
  M.onChange(function (c) { cfg = c; refresh(); });
  function applyTitle2() { if (cfg) applyTitle(); }
})();
