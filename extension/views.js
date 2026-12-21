/* Rendering shared by the popup and the full launcher page. */
(function (g) {
  'use strict';
  var M = g.ENVRADAR;

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function link(href, text, cls) {
    var a = el('a', cls); a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; return a;
  }
  function envLinks(cfg, e) {
    var out = [];
    if (M.crmHome(e)) { out.push([M.crmHome(e), 'Open CRM app', 'crm']); out.push([M.crmSettings(e), 'Settings']); }
    if (e.makerId) {
      out.push([M.maker(cfg, e, 'home'), 'Maker home']);
      out.push([M.maker(cfg, e, 'solutions'), 'Solutions']);
      out.push([M.maker(cfg, e, 'apps'), 'Apps']);
      out.push([M.maker(cfg, e, 'entities'), 'Tables']);
      out.push([M.flows(cfg, e), 'Flows']);
    }
    return out;
  }
  function style(node, e) {
    node.style.setProperty('--c', e.color);
    node.style.setProperty('--pt', M.textOn(e.color));
  }

  function emptyState(box, cfg) {
    box.innerHTML = '';
    var d = el('div', 'empty', '<h2>No environments yet</h2><p>Open any Dynamics 365 or maker portal page and click <b>Add environment</b> on the card that appears. Or paste your links on the set-up page.</p>');
    var b = el('button', 'btn primary', 'Set up in 1 minute');
    b.addEventListener('click', function () { chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') }); });
    d.appendChild(b);
    box.appendChild(d);
  }

  function renderCards(box, cfg) {
    box.innerHTML = '';
    box.className = 'grid n' + Math.min(cfg.envs.length, 6);
    if (!cfg.envs.length) { box.className = 'grid'; emptyState(box, cfg); return; }
    cfg.envs.slice(0, 6).forEach(function (e) { box.appendChild(card(cfg, e)); });
    if (cfg.envs.length > 6) box.className = 'grid';
    cfg.envs.slice(6).forEach(function (e) { box.appendChild(card(cfg, e)); });
  }
  function card(cfg, e) {
    var c = el('div', 'card'); style(c, e);
    c.dataset.search = (e.name + ' ' + e.label + ' ' + e.crmHost).toLowerCase();
    c.appendChild(el('h2', null, ''));
    var h = c.firstChild;
    h.appendChild(document.createTextNode(e.name + ' '));
    var p = el('span', 'pill'); p.textContent = e.label; h.appendChild(p);
    if (e.prod) { var f = el('span', 'prodflag'); f.textContent = 'PRODUCTION'; h.appendChild(f); }
    var s = el('div', 'sub'); s.textContent = e.crmHost || 'no CRM address'; c.appendChild(s);
    var l = el('div', 'links');
    envLinks(cfg, e).forEach(function (x) { l.appendChild(link(x[0], x[1], x[2])); });
    c.appendChild(l);
    return c;
  }

  function renderPopupList(box, cfg) {
    box.innerHTML = '';
    if (!cfg.envs.length) { emptyState(box, cfg); return; }
    cfg.envs.forEach(function (e) {
      var d = el('div', 'env'); style(d, e);
      var n = el('div', 'nm');
      var dot = el('span', 'dot'); n.appendChild(dot);
      n.appendChild(document.createTextNode(e.name));
      if (e.prod) { var f = el('span', 'prodflag'); f.textContent = 'PRODUCTION'; n.appendChild(f); }
      d.appendChild(n);
      var chips = el('div', 'chips');
      envLinks(cfg, e).forEach(function (x) { chips.appendChild(link(x[0], x[1] === 'Open CRM app' ? 'CRM' : x[1], x[2])); });
      d.appendChild(chips);
      box.appendChild(d);
    });
  }

  // Switcher: paste a link (or use the current tab) and get one button per environment.
  function bindSwitcher(o) {
    // o: { cfg, input, found, sameWrap, same, targets, res, getPage }
    var cfg = o.cfg;
    var pageInfo = null;
    function render() {
      o.targets.innerHTML = ''; o.found.className = 'found'; o.sameWrap.classList.add('hidden');
      var raw = o.input.value.trim();
      if (!raw) { o.res.classList.add('hidden'); return; }
      o.res.classList.remove('hidden');
      var src = M.parseSource(cfg, raw, pageInfo && pageInfo.url === raw ? pageInfo.page : null);
      if (src.error) { o.found.className = 'found err'; o.found.textContent = src.error; return; }
      o.found.innerHTML = 'Found <b>' + M.esc(src.what) + '</b> in <b>' + (src.env ? M.esc(src.env.name) : 'an unknown environment') + '</b>. Open it in:';
      if (src.kind === 'crm' && src.page.pageType === 'entityrecord') o.sameWrap.classList.remove('hidden');
      cfg.envs.forEach(function (t) {
        var here = src.env && src.env.name === t.name;
        var url = here ? null : M.buildTarget(cfg, src, t, o.same.checked);
        var node;
        if (here || !url) {
          node = el('span', null, '<span class="dot"></span>' + M.esc(t.label) + (here ? ' (here)' : ' (no address)'));
        } else {
          node = el('a', null, '<span class="dot"></span>' + M.esc(t.label));
          node.href = url; node.target = '_blank'; node.rel = 'noopener';
        }
        node.style.setProperty('--c', t.color);
        o.targets.appendChild(node);
      });
    }
    o.input.addEventListener('input', function () { pageInfo = null; render(); });
    o.same.addEventListener('change', render);
    o.res.classList.add('hidden');
    return { render: render, setCurrent: function (url, page) { pageInfo = { url: url, page: page }; o.input.value = url; render(); } };
  }

  g.ENVRADARVIEWS = { el: el, renderCards: renderCards, renderPopupList: renderPopupList, bindSwitcher: bindSwitcher };
})(self);
