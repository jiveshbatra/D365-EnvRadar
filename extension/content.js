/* Runs on Power Apps / Power Automate / Dynamics pages. Does nothing unless the page
   belongs to an environment configured in the extension settings. */
(function () {
  'use strict';
  if (window.top !== window) return;
  var M = window.ENVRADAR;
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
      envId: safeStr(v.envId, GUID_RE, 36), source: safeStr(v.source, /^[a-z ]+$/i, 30) || 'none',
      recordName: typeof v.recordName === 'string' ? v.recordName.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200) : ''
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
  function cleanCtl(c) {
    if (!c || typeof c !== 'object' || !c.found || !c.map || typeof c.map !== 'object') return null;
    var out = {}, n = 0, NAME = /^[a-z0-9_]{1,100}$/;
    Object.keys(c.map).forEach(function (k) {
      var v = c.map[k];
      if (n < 1500 && NAME.test(k) && typeof v === 'string' && NAME.test(v)) { out[k] = v; n++; }
    });
    return out;
  }
  function cleanVal(v) {
    if (!v || typeof v !== 'object' || !v.found) return null;
    return { n: safeStr(v.n, /^[a-z0-9_]+$/, 100) || '', type: safeStr(v.type, /^[a-z]+$/i, 40) || '',
      text: typeof v.text === 'string' ? v.text.replace(/[\u0000-\u001f]/g, ' ').slice(0, 200) : '', dirty: v.dirty === true, known: v.known !== false };
  }
  function cleanRec(r) {
    if (!r || typeof r !== 'object' || !r.found) return null;
    var id = safeStr(r.id, GUID_RE, 36), etn = safeStr(r.etn, /^[a-z0-9_]+$/i, 100);
    if (!id || !etn) return null;
    return { id: id, etn: etn.toLowerCase(), name: typeof r.name === 'string' ? r.name.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 80) : '' };
  }
  function cleanFid(f) {
    if (!f || typeof f !== 'object' || !f.found) return null;
    return { found: true, id: safeStr(f.id, GUID_RE, 36), name: typeof f.name === 'string' ? f.name.replace(/[\u0000-\u001f]/g, ' ').slice(0, 120) : '', etn: safeStr(f.etn, /^[a-z0-9_]+$/i, 100) || '' };
  }
  function cleanPower(p) {
    if (!p || typeof p !== 'object' || !p.found) return null;
    function n(v) { return typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(9999, Math.round(v))) : 0; }
    return { tabs: n(p.tabs), sections: n(p.sections), shown: n(p.shown), unlocked: n(p.unlocked) };
  }

  // action: '' | 'meta' | 'form' | 'power'. cb(page, extra) where extra = { form, power } (already checked).
  function askPage(cb, meta, action, arg) {
    var id = Math.random().toString(36).slice(2), done = false, act = action || (meta ? 'meta' : '');
    if (arg && !/^[a-z0-9_]+$/.test(arg)) arg = '';
    function finish(d) {
      if (done) return;
      done = true;
      window.removeEventListener('envradar:response', h);
      d = d || {};
      cb(cleanPage(d.page), { form: act === 'form' || act === 'names' ? cleanForm(d.form) : null, power: act === 'power' ? cleanPower(d.power) : null,
        fid: act === 'formid' ? cleanFid(d.fid) : null, bug: act === 'bug' ? (d.bug && typeof d.bug === 'object' ? d.bug : null) : null,
        ctl: act === 'ctlmap' ? cleanCtl(d.ctl) : null, val: act === 'value' ? cleanVal(d.val) : null, rec: act === 'recname' ? cleanRec(d.rec) : null });
    }
    function h(ev) {
      try { var d = JSON.parse(ev.detail); if (d.id === id) finish(d); } catch (e) { /* ignore */ }
    }
    window.addEventListener('envradar:response', h);
    window.dispatchEvent(new CustomEvent('envradar:request', { detail: act ? id + '|' + act + (arg ? '|' + arg : '') : id }));
    setTimeout(function () { finish(null); }, act === 'meta' ? 900 : act ? 1500 : 400);
  }

  // ---------- 1. Header colours and labels ----------
  function applyStyle() {
    var css = M.cssFor(cfg, ctx);
    if (!css) { if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl); return; }
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'envradar-style'; }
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
      // "noopener" makes window.open return null even when the tab opened, so cut the link to this page by hand instead.
      var w = null;
      try { w = window.open(url, '_blank'); } catch (e) { w = null; }
      if (w) { try { w.opener = null; } catch (e) { /* ignore */ } }
      else toast('Your browser blocked the new tab. Allow pop-ups for this site.', true);
    }
    try {
      if (!chrome.runtime || !chrome.runtime.id) { direct('extension reloaded'); return; }
      // The worker can take a moment to wake up. Once the page has opened the tab itself, a late answer is ignored.
      var timer = setTimeout(function () { direct('no answer'); }, 3000);
      chrome.runtime.sendMessage({ type: 'open', url: url }, function (r) {
        clearTimeout(timer);
        if (done) { void chrome.runtime.lastError; return; }
        if (chrome.runtime.lastError || !r || !r.ok) direct(chrome.runtime.lastError ? chrome.runtime.lastError.message : 'not confirmed');
        else done = true;
      });
    } catch (e) { direct(String(e)); }
  }

  // ---------- 3. Switch environment ----------
  var host = document.createElement('div');
  host.id = 'envradar-tools';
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
    '.htip{position:fixed;z-index:2147483647;max-width:340px;background:#26323c;color:#fff;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.35);font:12px/1.4 "Segoe UI",sans-serif;padding:8px 10px;display:none;pointer-events:none;overflow-wrap:anywhere}' +
    '.htip.open{display:block}.htip b{color:#ffd966}.htip .m{color:#b9c4cc}.htip .w{color:#ffb4a8;margin:2px 0 4px}.htip .sep{border-top:1px solid #ffffff22;margin:5px 0}' +
    '.hload{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:2147483647;display:none;align-items:center;gap:8px;background:#26323c;color:#fff;border-radius:999px;padding:8px 14px;font:12px "Segoe UI",sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)}' +
    '.pt{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;display:none;max-width:min(520px,90vw);background:#26323c;color:#fff;border-radius:10px;padding:10px 16px;font:13px/1.35 "Segoe UI",sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)}.pt.open{display:block}.pt.err{background:#8b1e1b}' +
    '.banner{position:fixed;left:0;right:0;bottom:0;height:3px;z-index:2147483645;pointer-events:none;display:none}' +
    '.banner span{position:absolute;left:50%;bottom:3px;transform:translateX(-50%);padding:1px 14px;border-radius:8px 8px 0 0;font:700 11px/15px "Segoe UI",sans-serif;letter-spacing:.6px;text-transform:uppercase;white-space:nowrap;max-width:60vw;overflow:hidden;text-overflow:ellipsis}' +
    '.hload.open{display:flex}.spin{width:14px;height:14px;border:2px solid #ffffff55;border-top-color:#ffd966;border-radius:50%;animation:envradarspin .8s linear infinite}@keyframes envradarspin{to{transform:rotate(360deg)}}' +
    '</style><style id="dt"></style><button class="fab" type="button" title="Open this page in another environment (Ctrl+Shift+E)">Switch env ⇄</button>' +
    '<div class="panel" role="dialog" aria-label="Switch environment"></div>' +
    '<button class="fab tfab" type="button" title="Dev Tools: record toolbox and admin links (Ctrl+Shift+Y)">Dev Tools ▾</button>' +
    '<div class="panel tools" role="dialog" aria-label="Dev Tools"></div><div class="htip" role="tooltip"></div>' +
    '<div class="hload" role="status"><span class="spin"></span><span>Loading field history...</span></div>' +
    '<div class="pt" role="status" aria-live="polite"></div><div class="banner" aria-hidden="true"><span></span></div>';
  root.querySelector('#dt').textContent = M.TOOLS_CSS;
  var fab = root.querySelector('.fab');
  var panel = root.querySelector('.panel');
  var choices = [];

  var tfab = root.querySelector('.tfab');
  var tpanel = root.querySelector('.tools');

  function toolsOn() { return !!ctx && (cfg.features.adminLinks || (cfg.features.recordTools && ctx.kind === 'crm')); }

  function placeUi() {
    var showSwitch = !!ctx && cfg.features.switchButton, showTools = toolsOn(), showBanner = !!ctx && !!ctx.env.banner;
    if ((showSwitch || showTools || showBanner) && !host.isConnected) document.documentElement.appendChild(host);
    if (!showSwitch) closePanel();
    if (!showTools) closeTools();
    fab.style.display = showSwitch ? '' : 'none';
    tfab.style.display = showTools ? '' : 'none';
    var bn = root.querySelector('.banner');
    bn.style.display = showBanner ? 'block' : 'none';
    if (showBanner) {
      bn.style.background = ctx.env.color;
      var bs = bn.firstChild; bs.textContent = ctx.env.name + (ctx.env.prod ? ' - live' : '');
      bs.style.background = ctx.env.color; bs.style.color = M.textOn(ctx.env.color);
    }
    if (!showSwitch && !showTools && !showBanner && host.isConnected) { host.parentNode.removeChild(host); return; }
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
      if (src.error) { toast('This page cannot be switched. Open a Dynamics or Power Apps page first.', true); return; }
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
      var first = panel.querySelector('.row:not(:disabled)'); if (first) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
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
    var tg = ev.target, typing = tg && (tg.isContentEditable || /^(input|textarea|select)$/i.test(tg.tagName || ''));
    if (typing || ev.ctrlKey || ev.altKey || ev.metaKey) return; // typing in a field: the numbers belong to the field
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
  var panelApi = null, ptTimer = 0;
  // A message that stays visible even after the Dev Tools panel has closed.
  function toast(text, isErr) {
    var el = root.querySelector('.pt');
    if (el) {
      el.textContent = text; el.className = 'pt open' + (isErr ? ' err' : '');
      clearTimeout(ptTimer); ptTimer = setTimeout(function () { el.className = 'pt'; }, isErr ? 5000 : 3000);
    }
  }
  function copyText(text, what) {
    function done(ok) { toast(ok ? 'Copied ' + what : 'Could not copy. Your browser blocked it.', !ok); }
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
  var namesOn = false, namesList = [], namesTick = 0, namesTimer = 0, namesGen = 0;
  // Finds every label that belongs to a field on the form: the field itself, its copies in the header
  // (header_x, header_process_x) and duplicate controls on other tabs (x1, x2). Returns [label, name] pairs.
  function findLabels() {
    var set = {}, out = [], seen = [];
    namesList.forEach(function (n) { set[String(n).toLowerCase()] = n; });
    function resolve(base) {
      if (set[base]) return set[base];
      var bare = base.replace(/^header_process_/, '').replace(/^header_/, '');
      if (set[bare]) return set[bare];
      var nodigit = bare.replace(/\d+$/, '');
      return nodigit !== bare && set[nodigit] ? set[nodigit] : '';
    }
    var els;
    try { els = document.querySelectorAll('[data-id$="-field-label"],[data-id$="-FieldSectionItemContainer"]'); } catch (e) { return out; }
    for (var i = 0; i < els.length; i++) {
      var el = els[i], id = el.getAttribute('data-id') || '';
      var isLabel = /-field-label$/.test(id);
      var name = resolve(id.replace(/-(field-label|FieldSectionItemContainer)$/, '').toLowerCase());
      if (!name) continue;
      var label = isLabel ? el : (el.querySelector('[data-id$="-field-label"]') ? null : el.querySelector('label'));
      if (!label || seen.indexOf(label) >= 0) continue;
      seen.push(label); out.push([label, name]);
    }
    return out;
  }
  function flash(b, text) {
    var old = b.getAttribute('data-envradar-fn');
    b.textContent = text;
    setTimeout(function () { b.textContent = old; }, 900);
  }
  function paintNames() {
    var placed = 0;
    findLabels().forEach(function (pair) {
      var label = pair[0], name = pair[1];
      placed++;
      if (label.querySelector('[data-envradar-fn]')) return;
      var b = document.createElement('span');
      b.setAttribute('data-envradar-fn', name); b.textContent = name; b.title = 'Click to copy this logical name';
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
    var all = document.querySelectorAll('[data-envradar-fn]');
    for (var i = 0; i < all.length; i++) if (all[i].parentNode) all[i].parentNode.removeChild(all[i]);
  }
  function loadNames(cb) {
    askPage(function (page, x) {
      if (x.form && x.form.fields.length) namesList = x.form.fields.map(function (r) { return r.n; });
      if (cb) cb(x.form);
    }, false, 'names');
  }
  function toggleNames() {
    if (namesOn) { namesOn = false; removeNames(); closeTools(); toast('Field names are hidden.'); return; }
    namesOn = true;
    var gen = ++namesGen;
    loadNames(function (f) {
      if (!namesOn || gen !== namesGen) return; // turned off (or on again) while the form was being read
      if (!f || !f.fields.length) { namesOn = false; toast('No form fields found. Open a record form first.', true); return; }
      var n = paintNames();
      if (!n) { namesOn = false; removeNames(); toast('Could not find the fields on screen.', true); return; }
      closeTools(); toast('Field names shown. Click a yellow tag to copy it.');
      var misses = 0;
      clearInterval(namesTimer);
      namesTimer = setInterval(function () {
        namesTick++;
        if (namesTick % 3 === 0) { // the form can change (next record, other tab): read it again
          loadNames(function (form) {
            if (!namesOn) return;
            if (form && form.fields.length) { misses = 0; return; }
            // The workspace address bar never says "record", so ask the form itself: no form twice in a row means it was closed.
            if (++misses >= 2) { namesOn = false; removeNames(); toast('Field names turned off because the form was closed.'); }
          });
        }
        paintNames(); // tags go away with the form; they come back when its fields are on screen again
      }, 1200);
    });
  }


  // ---- Field history: hover a field to see who last changed it, when, and the old value ----
  // Reads the audit history of the open record from the user's own Dynamics environment (same web address as the page).
  // Nothing is sent anywhere else and nothing is stored.
  var histOn = false, histMap = null, histHref = '', histMeta = '', histTimer = 0, histLast = null;
  var htip = root.querySelector('.htip');
  var HIST_PER_FIELD = 3, HIST_ROWS = 100;
  var histRows = 0;

  function apiGet(url, cb) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(function () { if (ctl) ctl.abort(); }, 15000);
    fetch(url, { credentials: 'same-origin', signal: ctl ? ctl.signal : undefined,
      headers: { 'Accept': 'application/json', 'OData-MaxVersion': '4.0', 'OData-Version': '4.0', 'Prefer': 'odata.include-annotations="*"' } })
      .then(function (r) {
        clearTimeout(t);
        if (!r.ok) { cb({ status: r.status }); return; }
        r.json().then(function (j) { cb(null, j); }, function () { cb({ status: -2 }); });
      }, function () { clearTimeout(t); cb({ status: 0 }); });
  }

  function setLoad(on) { var el = root.querySelector('.hload'); if (el) el.classList.toggle('open', !!on); }

  // Loads the newest HIST_ROWS audit entries for one record, then their details.
  // cb(err, map, rowCount, fieldNames). map holds the newest HIST_PER_FIELD changes per field.
  function loadHistory(recordId, cb) {
    if (!GUID_RE.test(recordId) || !/^https:$/.test(location.protocol)) { cb({ status: -1 }); return; }
    var base = location.origin + '/api/data/v9.2/';
    var list = base + 'audits?$select=auditid,createdon,operation,_userid_value&$filter=_objectid_value eq ' + recordId +
      ' and (operation eq 1 or operation eq 2)&$orderby=createdon desc&$top=' + HIST_ROWS;
    apiGet(list, function (err, j) {
      if (err) { cb(err); return; }
      var rows = (j && Array.isArray(j.value) ? j.value : []).slice(0, HIST_ROWS).filter(function (a) { return a && GUID_RE.test(String(a.auditid)); });
      if (!rows.length) { cb(null, {}, 0, []); return; }
      var out = new Array(rows.length), left = rows.length, failed = 0;
      var queue = rows.map(function (a, i) { return i; }), running = 0;
      function next() {
        while (running < 5 && queue.length) {
          (function (i) {
            running++;
            var a = rows[i];
            apiGet(base + 'audits(' + a.auditid + ')/Microsoft.Dynamics.CRM.RetrieveAuditDetails', function (e2, d) {
              running--; left--;
              if (e2) failed++;
              else {
                var det = d && d.AuditDetail;
                out[i] = { who: a['_userid_value@OData.Community.Display.V1.FormattedValue'] || '', at: a.createdon, op: a.operation,
                  oldV: det && det.OldValue, newV: det && det.NewValue };
              }
              if (left === 0) {
                var good = out.filter(function (x) { return x; });
                if (!good.length && failed) { cb({ status: 0 }); return; }
                var map = M.histBuild(good, HIST_PER_FIELD);
                cb(null, map, rows.length, Object.keys(map));
              } else next();
            });
          })(queue.shift());
        }
      }
      next();
    });
  }

  var histCtl = {}, histId = '', histAt = 0, histBusy = false;

  function histWhen(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? String(iso || '') : d.toLocaleString();
  }
  function sameText(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }

  // Works out which field an element on the form belongs to. Form fields, header fields
  // (header_x, header_process_x) and duplicate controls (x1) all map back to the field name.
  function fieldOf(el) {
    for (var i = 0; el && el !== document.body && i < 8; i++, el = el.parentElement) {
      var id = el.getAttribute && el.getAttribute('data-id');
      if (!id) continue;
      var base = String(id).split(/[-.]/)[0].toLowerCase();
      if (!/^[a-z0-9_]{1,100}$/.test(base)) continue;
      if (histCtl[base]) return histCtl[base];
      var bare = base.replace(/^header_process_/, '').replace(/^header_/, '');
      if (bare !== base && histCtl[bare]) return histCtl[bare];
      if (/-FieldSectionItemContainer$/.test(id) && bare) return bare;
    }
    return '';
  }

  function showHistTip(container, name, cur) {
    var h = histMap && histMap[name];
    htip.innerHTML = '';
    function line(cls, text, bold) {
      var d = document.createElement('div'); if (cls) d.className = cls;
      if (bold) { var b = document.createElement('b'); b.textContent = bold; d.appendChild(b); d.appendChild(document.createTextNode(text)); } else d.textContent = text;
      htip.appendChild(d);
    }
    line('m', 'Field: ' + name);
    if (cur && cur.known === false) cur = null; // the shown label could not be read, so say nothing rather than guess
    if (cur) line('', (cur.text || '(empty)') + (cur.dirty ? '  (not saved yet)' : ''), 'On the form now: ');
    if (!h) {
      line('', 'No audited change found for this field in the last ' + histRows + ' changes of this record.');
      line('m', 'If this field should have history, check that auditing is on for it in Dynamics.');
    } else {
      var top = h.list[0];
      var textType = cur && /^(optionset|boolean|multiselectoptionset|lookup|string|memo)$/.test(cur.type);
      if (top && cur && textType && !cur.dirty && !sameText(top.now, cur.text || '(empty)')) {
        line('w', histBusy ? 'Checking for newer changes...' :
          'The newest audited change does not match the form. The latest change may not be audited (for example made by a process with auditing off).');
      }
      h.list.forEach(function (e, i) {
        if (i) { var sep = document.createElement('div'); sep.className = 'sep'; htip.appendChild(sep); }
        line('', e.who || 'Unknown user', e.op === 1 ? 'Created by: ' : 'Changed by: ');
        line('m', histWhen(e.at));
        if (e.op !== 1) { line('', e.was, 'From: '); line('', e.now, 'To: '); }
        else line('', e.now, 'Value at creation: ');
      });
      if (h.n > h.list.length) line('m', 'Showing the newest ' + h.list.length + ' of ' + h.n + ' changes.');
    }
    var r = container.getBoundingClientRect(), x = Math.max(8, Math.min(r.left, window.innerWidth - 360)), y = r.bottom + 6;
    htip.style.left = x + 'px'; htip.style.top = Math.max(8, Math.min(y, window.innerHeight - htip.offsetHeight - 8 || y)) + 'px';
    htip.classList.add('open');
    var hh = htip.offsetHeight;
    if (y + hh > window.innerHeight - 8) htip.style.top = Math.max(8, r.top - hh - 6) + 'px';
    return { h: h, cur: cur };
  }
  function hideHistTip() { clearTimeout(histTimer); htip.classList.remove('open'); histLast = null; }

  // histGen changes whenever history is turned on or off, so a slow reply for an old record is ignored.
  var histGen = 0, histChecking = false;
  function stopHistory() { histGen++; histBusy = false; setLoad(false); histOn = false; histMap = null; histCtl = {}; hideHistTip(); }

  // Reload the history quietly (for example after the record was saved), at most once a minute (each reload reads up to 100 audit rows).
  function refreshHistory(after) {
    if (histBusy || !histId || Date.now() - histAt < 60000) return;
    histBusy = true;
    var gen = histGen;
    loadHistory(histId, function (err, map, count, names) {
      if (gen !== histGen) return; // history was turned off or moved to another record meanwhile
      histBusy = false; histAt = Date.now();
      if (!err && histOn) { histMap = map; histRows = count; }
      if (after) after();
    });
  }

  // The workspace can switch to another record without changing the address, so also compare the record ID.
  function recordChanged(page) {
    return !!(page && page.entityId && histId && page.entityId.toLowerCase() !== histId.toLowerCase());
  }
  function historyMoved() { stopHistory(); toast('Field history turned off because the record changed.', true); }

  function openTip(c, name) {
    askPage(function (page, x) {
      if (!histOn) return;
      if (recordChanged(page)) { historyMoved(); return; }
      if (histLast !== c) return;
      var res = showHistTip(c, name, x.val);
      var top = res.h && res.h.list[0], cur = res.cur;
      var textType = cur && cur.known !== false && /^(optionset|boolean|multiselectoptionset|lookup|string|memo)$/.test(cur.type);
      if (top && cur && textType && !cur.dirty && !sameText(top.now, cur.text || '(empty)') && Date.now() - histAt >= 60000) {
        refreshHistory(function () { if (histOn && histLast === c) showHistTip(c, name, x.val); });
        showHistTip(c, name, x.val);
      }
    }, false, 'value', name);
  }

  // The address changed: check the open record. Same record (the workspace changed the address only): keep going.
  function histAddressMoved() {
    if (histChecking) return;
    histChecking = true;
    var href = location.href;
    askPage(function (page) {
      histChecking = false;
      if (!histOn) return;
      if (page && page.entityId && histId && page.entityId.toLowerCase() === histId.toLowerCase()) { histHref = href; return; }
      historyMoved();
    });
  }
  document.addEventListener('mouseover', function (ev) {
    if (!histOn) return;
    if (location.href !== histHref) { hideHistTip(); histAddressMoved(); return; }
    var t = ev.target;
    if (t && t.closest && t.closest('#envradar-tools')) return;
    var name = fieldOf(t);
    if (!name) { hideHistTip(); return; }
    var c = t;
    for (var i = 0; c && i < 8; i++, c = c.parentElement) { var d = c.getAttribute && c.getAttribute('data-id'); if (d && fieldOf(c) === name) break; }
    c = c || t;
    if (c === histLast) return;
    clearTimeout(histTimer); histLast = c;
    histTimer = setTimeout(function () { if (histOn && histLast === c) openTip(c, name); }, 250);
  }, true);
  document.addEventListener('scroll', function () { if (histOn) hideHistTip(); }, true);

  function toggleHistory() {
    if (histOn) { stopHistory(); closeTools(); toast('Field history is off.'); return; }
    askPage(function (page) {
      var id = page && page.entityId;
      if (!page || page.pageType !== 'entityrecord' || !id) { toast('Open a saved record first.', true); return; }
      var gen = ++histGen;
      askPage(function (p2, x) {
        if (gen !== histGen) return;
        histCtl = x.ctl || {};
        setLoad(true);
        loadHistory(id, function (err, map, count, names) {
          if (gen !== histGen) return; // turned off, or started again, while loading
          setLoad(false);
          if (err) {
            var m = err.status === 401 || err.status === 403 ? 'You do not have permission to read audit history here.' :
              err.status === 404 ? 'Audit history is not available in this environment.' : err.status === -1 ? 'Open a saved record first.' : 'Could not read the history. Check your connection and try again.';
            toast(m, true); return;
          }
          // Check the open record is still the one we loaded (the workspace can switch records without changing the address).
          askPage(function (p3) {
            if (gen !== histGen) return;
            if (!p3 || !p3.entityId || p3.entityId.toLowerCase() !== id.toLowerCase()) {
              histCtl = {}; toast('The record changed while loading, so Field history was not turned on. Try again.', true); return;
            }
            histMap = map; histRows = count; histHref = location.href; histId = id; histAt = Date.now(); histOn = true;
            toast(count ? 'Field history on. Hover a field.' : 'No audit history found for this record. Auditing may be off.', !count);
            if (count) closeTools(); else histOn = false;
          });
        });
      }, false, 'ctlmap');
    }, true);
  }


  // ---- Form script map: which script files and functions this form runs ----
  function showScripts() {
    function say(t, err) { toast(t, !!err); }
    askPage(function (page, x) {
      var fid = x.fid;
      if (!fid || !fid.found) { say('No form is open on this page.', true); return; }
      if (!fid.id) { say('Could not tell which form is open. Open the form from the form list (or add formid to the address) and try again.', true); return; }
      say('Reading the form...', false);
      apiGet(location.origin + '/api/data/v9.2/systemforms(' + fid.id + ')?$select=name,formxml', function (err, j) {
        if (err || !j || typeof j.formxml !== 'string') { say(err && (err.status === 401 || err.status === 403) ? 'You do not have permission to read the form definition.' : err && err.status === 404 ? 'This form could not be found. It may be a system or quick-create form.' : 'Could not read the form definition.', true); return; }
        var parsed = null;
        try { parsed = M.parseFormXml(j.formxml, DOMParser); } catch (e) { parsed = null; }
        if (!parsed) { say('The form definition could not be read.', true); return; }
        var data = M.cleanScripts({ etn: fid.etn, formName: j.name || fid.name, env: ctx ? ctx.env.name : '', color: ctx ? ctx.env.color : '#2f6fb5', libs: parsed.libs, events: parsed.events });
        try {
          chrome.runtime.sendMessage({ type: 'report', data: data }, function (r) {
            if (chrome.runtime.lastError || !r || !r.ok) say('Could not open the list. Reload the page and try again.', true);
            else closeTools();
          });
        } catch (e) { say('Could not open the list. Reload the page and try again.', true); }
      });
    }, false, 'formid');
  }

  // ---- Bug report: collect the facts, the background worker takes the screenshot and opens the bug page ----
  function bugData(cb) {
    askPage(function (page, x) {
      var link = location.href;
      if (ctx && ctx.kind === 'crm' && cfg.features.recordTools) { // in the workspace the address bar does not show the record
        var src = M.parseSource(cfg, location.href, page), info = !src.error ? M.recordInfo(src, { entitySet: page && page.entitySet }) : null;
        if (info && (info.kind === 'record' || info.kind === 'list')) link = info.items[0].value;
      }
      var title = document.title;
      if (appliedTag && title.indexOf(appliedTag) === 0) title = title.slice(appliedTag.length).replace(/^\s+/, '');
      var base = M.bugBase(ctx, link, title);
      base.page = page || {};
      base.bug = x.bug || {};
      cb(M.cleanBug(base));
    }, false, 'bug');
  }
  function startBug() {
    function say(t, err) { toast(t, !!err); }
    closeTools();
    // Let the panel close before the screenshot is taken, so it is not in the picture.
    setTimeout(function () {
      try {
        chrome.runtime.sendMessage({ type: 'bug' }, function (r) {
          if (chrome.runtime.lastError || !r || !r.ok) say('Could not start the bug report. Reload the page and try again.', true);
        });
      } catch (e) { say('Could not start the bug report. Reload the page and try again.', true); }
    }, 250);
  }

  // "This form" options: read the open form, then show names, open a report tab, or run Power View.
  function onForm(action) {
    function say(t, err) { toast(t, !!err); }
    if (action === 'names') { toggleNames(); return; }
    if (action === 'history') { toggleHistory(); return; }
    if (action === 'scripts') { showScripts(); return; }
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

  // ---- Ticket note: environment, record name, table, ID, link and time, ready to paste into a ticket ----
  function noteText(cb) {
    var c = ctx, conf = cfg; // the page can change while we wait for it: keep what we started with
    if (!c || !conf) { cb(''); return; }
    askPage(function (page, x) {
      var r = x && x.rec, link = location.href, etn = '', id = '', info = null;
      if (c.kind === 'crm' && conf.features.recordTools) {
        var src = M.parseSource(conf, location.href, page);
        info = !src.error ? M.recordInfo(src, { entitySet: page && page.entitySet, name: page && page.recordName }) : null;
        if (info && info.kind === 'record') { etn = info.etn; id = info.id; link = info.items[0].value; }
        else if (info && info.kind === 'list') { etn = info.etn; link = info.items[0].value; }
        else if (info && info.kind === 'new') etn = info.etn;
      }
      var title = document.title;
      if (appliedTag && title.indexOf(appliedTag) === 0) title = title.slice(appliedTag.length).replace(/^\s+/, ''); // leave out the tab tag we added
      cb(M.ticketNote({ env: c.env.name, envUrl: c.kind === 'crm' ? link : (c.env.crmHost ? 'https://' + c.env.crmHost : ''), prod: !!c.env.prod, title: title, link: link, etn: etn, id: id, name: r && id && String(r.id).toLowerCase() === id.toLowerCase() && r.name ? r.name : (info && info.name) || '', at: Date.now() }));
    }, false, 'recname');
  }
  function copyNote() { noteText(function (t) { copyText(t, 'ticket note'); }); }

  function buildTools(page, recent) {
    var src = null, info = null;
    if (ctx.kind === 'crm' && cfg.features.recordTools) {
      src = M.parseSource(cfg, location.href, page);
      info = (!src.error) ? M.recordInfo(src, { entitySet: page && page.entitySet, name: page && page.recordName }) : { kind: 'none', items: [] };
    }
    panelApi = M.renderTools(tpanel, {
      doc: document, title: 'Dev Tools - ' + ctx.env.name, color: M.toolColor(ctx), keys: 'Ctrl+Shift+Y',
      info: info, links: cfg.features.adminLinks ? M.adminLinks(cfg, ctx.env) : [],
      recent: ctx.kind === 'crm' && cfg.features.recentRecords ? M.recentItems(cfg, ctx.env, recent) : [],
      onCopy: copyText, onOpen: openUrl, onClose: closeTools, onForm: onForm, onBug: startBug, onNote: copyNote, isOn: function (a) { return (a === 'names' && namesOn) || (a === 'history' && histOn); }
    });
  }

  function openTools() {
    if (!toolsOn()) return;
    closePanel();
    var crm = ctx.kind === 'crm';
    function withRecent(page) {
      if (crm && cfg.features.recentRecords) M.loadRecent(function (all) { buildTools(page, all[M.recentKey(ctx.env)] || []); tpanel.classList.add('open'); focusTools(); });
      else { buildTools(page, []); tpanel.classList.add('open'); focusTools(); }
    }
    if (crm && cfg.features.recordTools) askPage(withRecent, true);
    else withRecent(null);
  }

  // ---- Recent records: remember the last few records opened in each environment (table, ID and the record's name, kept in this browser only) ----
  var recLast = '', recPending = '', recTries = 0, recBusy = false;
  function trackRecent() {
    if (!ctx || ctx.kind !== 'crm' || !cfg.features.recentRecords) { recLast = ''; return; }
    if (recBusy) return;
    recBusy = true;
    askPage(function (page, x) {
      recBusy = false;
      var r = x && x.rec;
      if (!r || !ctx || !cfg.features.recentRecords) return;
      var key = M.recentKey(ctx.env) + '|' + r.id;
      if (key === recLast) return;
      if (key !== recPending) { recPending = key; recTries = 0; }
      if (!r.name && ++recTries < 6) return; // the form may still be loading its name: try again shortly
      recLast = key;
      M.addRecent(ctx.env, { e: r.etn, i: r.id, n: r.name });
    }, false, 'recname');
  }
  function focusTools() { var b = tpanel.querySelector('.dt-tile,.dt-rec-main,.dt-x'); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
  function toggleTools() { if (tpanel.classList.contains('open')) closeTools(); else openTools(); }
  tfab.addEventListener('click', toggleTools);

  // ---------- 4. Production warning ----------
  var BUTTON_SELECTOR = 'button,[role="button"],[role="menuitem"],input[type="button"],input[type="submit"]';
  function labelOf(el) {
    var t = el.getAttribute('aria-label') || el.getAttribute('title') || el.value || el.textContent || '';
    t = String(t).replace(/\s+/g, ' ').trim();
    return t.length <= 60 ? t : '';
  }
  // Buttons that only show the warning word as visible text cannot be matched by CSS, so mark them here.
  // The mark is only a data attribute used for the red outline; nothing on the page is changed otherwise.
  function markRisky() {
    var want = !!(cfg && ctx && ctx.env.prod && cfg.features.prodHighlight);
    var re = want ? M.warnRegex(cfg) : null;
    Array.prototype.forEach.call(document.querySelectorAll('[data-envradar-risk]'), function (el) {
      if (!re || !re.test(labelOf(el))) el.removeAttribute('data-envradar-risk');
    });
    if (!re) return;
    var list = document.querySelectorAll(BUTTON_SELECTOR);
    for (var i = 0; i < list.length && i < 3000; i++) {
      var el = list[i];
      if (!el.hasAttribute('data-envradar-risk') && re.test(labelOf(el))) el.setAttribute('data-envradar-risk', '');
    }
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
  var setupHost = null, setupKey = null, setupBusy = false, setupDone = false, dismissed = {}, ignored = {};
  var SWATCH = ['#33B5A0', '#3F93E0', '#9B6FD6', '#F29A3F', '#E8625F', '#607D8B', '#7CB342', '#C2185B'];
  try { M.loadIgnored(function (x) { ignored = x; }); } catch (e) { /* ignore */ }
  try { // "Never on this site" in another tab, or Reset in Settings
    chrome.storage.onChanged.addListener(function (ch, area) { if (area === 'local' && ch[M.IGNORE_KEY]) { var v = ch[M.IGNORE_KEY].newValue; ignored = v && typeof v === 'object' ? v : {}; } });
  } catch (e) { /* ignore */ }

  function removeSetup() { setupDone = false; if (setupHost && setupHost.parentNode) setupHost.parentNode.removeChild(setupHost); setupHost = null; }

  function checkSetup() {
    if (setupDone) return; // the "added" message is still showing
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
    setupHost.id = 'envradar-setup';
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
      '<div class="j"><label>Add as <select aria-label="Add as"></select></label></div>' +
      '<div class="nw"><label>Name</label><input type="text" maxlength="40" aria-label="Environment name">' +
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
      var tgt = isNew ? null : cfg.envs[+sel.value];
      if (!isNew && !tgt) { sel.value = 'new'; isNew = true; nw.style.display = ''; }
      c.querySelector('.go').textContent = isNew ? 'Add environment' : 'Add to ' + tgt.name;
      env.color = isNew ? ownColour : tgt.color; paint();
    }
    sel.addEventListener('change', mode); mode();
    name.value = env.name; prod.checked = env.prod;
    var sw = c.querySelector('.sw'), cols = SWATCH.indexOf(env.color) < 0 ? [env.color].concat(SWATCH.slice(0, 7)) : SWATCH;
    cols.forEach(function (col) {
      var b = document.createElement('button'); b.type = 'button'; b.style.background = col; b.title = col; b.setAttribute('aria-label', 'Colour ' + col);
      if (col === env.color) b.className = 'on';
      b.addEventListener('click', function () { env.color = col; ownColour = col; Array.prototype.forEach.call(sw.children, function (x) { x.className = x === b ? 'on' : ''; }); paint(); });
      sw.appendChild(b);
    });
    c.querySelector('.x').addEventListener('click', function () { dismissed[setupKey] = 1; removeSetup(); });
    c.querySelector('[data-a=never]').addEventListener('click', function () {
      var k = setupKey; ignored[k] = 1; removeSetup();
      try { M.addIgnored(k, function (ok, all) { if (all) ignored = all; }); } catch (e) { /* extension reloaded: hidden for this page only */ }
    });
    c.querySelector('.go').addEventListener('click', function () {
      var join = sel.value === 'new' ? null : +sel.value;
      if (join != null && !cfg.envs[join]) join = null;
      if (join == null) {
        env.name = (name.value.trim() || env.name).slice(0, 40);
        env.label = ''; env.prod = prod.checked;
        var base0 = env.name, n0 = 2;
        while (cfg.envs.some(function (e) { return e.name.toLowerCase() === env.name.toLowerCase(); })) env.name = (base0.slice(0, 36) + ' ' + (n0++));
      }
      var next = M.addEnv(cfg, env, join);
      setupDone = true;
      M.save(next, function (ok) {
        if (ok === false) { setupDone = false; c.querySelector('.go').textContent = 'Could not save. Click to try again.'; return; }
        var shown = join == null ? env.name : cfg.envs[join].name;
        c.innerHTML = '<div class="h"><img alt=""><span></span></div><div class="ok">Colours, tab label and Dev Tools are now on. You can change anything later in Settings.</div>';
        c.querySelector('img').src = chrome.runtime.getURL('icons/icon32.png');
        c.querySelector('span').textContent = shown + ' added';
        setTimeout(function () { setupDone = false; removeSetup(); }, 3500);
      });
    });
    document.documentElement.appendChild(setupHost);
  }

  // ---------- Wiring ----------
  function refresh() {
    if (!cfg) return;
    var on = cfg.enabled && isWebPage();
    ctx = on ? M.detect(cfg, location) : null; // turned off, or not a web page: behave as if no environment matched
    if (!on) { removeSetup(); setupKey = null; closePanel(); closeTools(); namesOn = false; removeNames(); stopHistory(); }
    if (on && histOn && location.href !== histHref) histAddressMoved();
    else if (on && histOn && !histChecking) {
      histChecking = true;
      askPage(function (page) { histChecking = false; if (histOn && recordChanged(page)) historyMoved(); });
    }
    applyStyle(); applyTitle(); placeUi(); checkSetup(); markRisky(); trackRecent();
  }

  chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
    if (msg && msg.type === 'envradar:getBug') {
      if (!ctx) { reply({ data: null }); return true; }
      bugData(function (d) { reply({ data: d }); });
      return true;
    }
    if (msg && msg.type === 'envradar:getNote') {
      if (!ctx) { reply({ text: '' }); return true; }
      noteText(function (t) { reply({ text: t }); });
      return true;
    }
    if (msg && msg.type === 'envradar:getPage') {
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
