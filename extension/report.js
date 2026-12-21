/* Shows the "Field list" and "Choice values" pages. The data was read from the form you had open and
   kept for this browser session only. Everything is shown as plain text. */
(function () {
  'use strict';
  var key = new URLSearchParams(location.search).get('k') || '';
  var out = document.getElementById('out'), q = document.getElementById('q'), toastEl = document.getElementById('toast');
  var data = null, timer = 0;

  function toast(t) { toastEl.textContent = t; toastEl.className = 'toast on'; clearTimeout(timer); timer = setTimeout(function () { toastEl.className = 'toast'; }, 1800); }
  function copy(text, what) {
    function ok() { toast('Copied ' + what); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { toast('Could not copy'); });
    else toast('Could not copy');
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function empty(msg) { out.innerHTML = ''; out.appendChild(el('div', 'empty', msg)); document.getElementById('count').textContent = ''; }

  function nameCell(n) {
    var td = el('td', 'n'), b = el('button', '', n); b.type = 'button'; b.title = 'Click to copy';
    b.addEventListener('click', function () { copy(n, n); });
    td.appendChild(b); return td;
  }

  var EVNAME = { onload: 'On load', onsave: 'On save', onchange: 'On change', onreadystatecomplete: 'On ready', tabstatechange: 'Tab state change', onpostsave: 'After save',
    onclick: 'On click', onkeypress: 'On key press', prefiltering: 'Pre-search (lookup filter)' };
  function renderScripts() {
    var term = q.value.trim().toLowerCase();
    var groups = {}, order = [], total = 0;
    data.events.forEach(function (e) {
      var hs = e.handlers.filter(function (h) { return !term || (h.fn + ' ' + h.lib + ' ' + e.target + ' ' + e.ev).toLowerCase().indexOf(term) !== -1; });
      if (!hs.length) return;
      var k = e.ev || 'other';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      hs.forEach(function (h) { groups[k].push({ target: e.target, h: h }); total++; });
    });
    var rank = { onload: 0, onchange: 1, onsave: 2, onpostsave: 3 };
    order.sort(function (a, b) { return (rank[a] == null ? 9 : rank[a]) - (rank[b] == null ? 9 : rank[b]) || a.localeCompare(b); });
    var allFns = 0; data.events.forEach(function (e) { allFns += e.handlers.length; });
    document.getElementById('count').textContent = term ? total + ' of ' + allFns + ' function' + (allFns === 1 ? '' : 's') :
      total + ' function' + (total === 1 ? '' : 's') + ' in ' + data.libs.length + ' script file' + (data.libs.length === 1 ? '' : 's');
    out.innerHTML = '';
    if (!total && !data.libs.length) { out.appendChild(el('div', 'empty', 'This form does not run any scripts.')); return; }
    if (!total && term) { out.appendChild(el('div', 'empty', 'Nothing matches your search.')); return; }
    if (data.libs.length && !term) {
      var lb = el('div', 'grp'); lb.appendChild(el('h3', '', 'Script files on this form (' + data.libs.length + ')'));
      var ul = el('ul', 'opts');
      data.libs.forEach(function (l) { var li = el('li'); var b = el('button', 'lnk', l.name); b.type = 'button'; b.title = 'Click to copy'; b.addEventListener('click', function () { copy(l.name, l.name); }); li.appendChild(b); ul.appendChild(li); });
      lb.appendChild(ul); out.appendChild(lb);
    }
    order.forEach(function (k) {
      var g = el('div', 'grp'); g.appendChild(el('h3', '', (EVNAME[k] || k) + ' (' + groups[k].length + ')'));
      var t = el('table'), th = el('tr');
      ['Runs when', 'Function', 'Script file', 'Status'].forEach(function (x) { th.appendChild(el('th', '', x)); });
      var thead = el('thead'); thead.appendChild(th); t.appendChild(thead);
      var tb = el('tbody');
      groups[k].forEach(function (it) {
        var tr = el('tr');
        tr.appendChild(el('td', k === 'onchange' ? 'n' : '', k === 'onchange' ? it.target : (it.target || 'The form')));
        tr.appendChild(nameCell(it.h.fn));
        tr.appendChild(el('td', '', it.h.lib));
        var st = el('td');
        if (!it.h.on) st.appendChild(el('span', 'tag warn', 'turned off'));
        if (it.h.pass) st.appendChild(el('span', 'tag', 'gets context'));
        if (it.h.params) st.appendChild(el('span', 'tag', 'parameters: ' + it.h.params));
        tr.appendChild(st); tb.appendChild(tr);
      });
      t.appendChild(tb); g.appendChild(t); out.appendChild(g);
    });
  }

  function render() {
    if (!data) return;
    if (data.kind === 'scripts') { renderScripts(); return; }
    var term = q.value.trim().toLowerCase();
    var rows = data.fields.filter(function (f) {
      if (!term) return true;
      var hay = (f.l + ' ' + f.n + ' ' + f.t + ' ' + (f.opts || []).map(function (o) { return o.t + ' ' + o.v; }).join(' ')).toLowerCase();
      return hay.indexOf(term) !== -1;
    });
    document.getElementById('count').textContent = rows.length + ' of ' + data.fields.length + (data.kind === 'choices' ? ' choice fields' : ' fields');
    if (!rows.length) { empty('Nothing matches your search.'); return; }
    var t = el('table'), th = el('tr');
    var heads = data.kind === 'choices' ? ['Label', 'Logical name', 'Values (number = text)'] : ['Label', 'Logical name', 'Type', 'Status'];
    heads.forEach(function (h) { th.appendChild(el('th', '', h)); });
    var thead = el('thead'); thead.appendChild(th); t.appendChild(thead);
    var tb = el('tbody');
    rows.forEach(function (f) {
      var tr = el('tr');
      tr.appendChild(el('td', '', f.l || '(no label)'));
      tr.appendChild(nameCell(f.n));
      if (data.kind === 'choices') {
        var td = el('td'), ul = el('ul', 'opts');
        f.opts.forEach(function (o) {
          var li = el('li'); li.appendChild(el('span', 'v', String(o.v))); li.appendChild(document.createTextNode(o.t));
          li.title = 'Click to copy the number'; li.style.cursor = 'pointer';
          li.addEventListener('click', function () { copy(String(o.v), 'value ' + o.v); });
          ul.appendChild(li);
        });
        td.appendChild(ul); tr.appendChild(td);
      } else {
        tr.appendChild(el('td', '', f.t));
        var st = el('td');
        if (f.rq === 'required' || f.rq === 'systemrequired') st.appendChild(el('span', 'tag warn', 'required'));
        if (f.vis === false) st.appendChild(el('span', 'tag', 'hidden'));
        if (f.dis === true) st.appendChild(el('span', 'tag', 'read-only'));
        tr.appendChild(st);
      }
      tb.appendChild(tr);
    });
    t.appendChild(tb); out.innerHTML = ''; out.appendChild(t);
  }

  function load(d) {
    data = d;
    document.documentElement.style.setProperty('--c', d.color);
    var what = d.kind === 'choices' ? 'Choice values' : d.kind === 'scripts' ? 'Scripts' : 'Fields';
    document.getElementById('title').textContent = d.kind === 'scripts' ? 'Script map' + (d.formName ? ' - ' + d.formName : '') + (d.etn ? ' (' + d.etn + ')' : '') : what + ' on this form' + (d.etn ? ' - ' + d.etn : '');
    if (d.kind === 'scripts') { document.getElementById('copyAll').textContent = 'Copy function names'; document.getElementById('copyCsv').textContent = 'Copy as table'; document.getElementById('q').placeholder = 'Search by function, script file or field'; }
    document.getElementById('sub').textContent = d.env ? 'Environment: ' + d.env : '';
    document.title = what + (d.etn ? ' - ' + d.etn : '') + ' (D365 EnvRadar)';
    if (d.kind === 'choices') document.getElementById('copyCsv').textContent = 'Copy as table';
    render();
  }

  q.addEventListener('input', render);
  document.getElementById('copyAll').addEventListener('click', function () {
    if (!data) return;
    if (data.kind === 'scripts') {
      var seen = {}, names = [];
      data.events.forEach(function (e) { e.handlers.forEach(function (h) { var k = h.lib + ': ' + h.fn; if (!seen[k]) { seen[k] = 1; names.push(h.fn); } }); });
      copy(names.join('\n'), names.length + ' function names'); return;
    }
    copy(data.fields.map(function (f) { return f.n; }).join('\n'), data.fields.length + ' names');
  });
  document.getElementById('copyCsv').addEventListener('click', function () {
    if (!data) return;
    var lines = [];
    if (data.kind === 'scripts') {
      lines.push('Event\tRuns when\tFunction\tScript file\tTurned on');
      data.events.forEach(function (e) { e.handlers.forEach(function (h) { lines.push([e.ev, e.target, h.fn, h.lib, h.on ? 'yes' : 'no'].join('\t')); }); });
      copy(lines.join('\n'), 'table (paste into Excel)'); return;
    }
    if (data.kind === 'choices') {
      lines.push('Label\tLogical name\tValue\tText');
      data.fields.forEach(function (f) { f.opts.forEach(function (o) { lines.push([f.l, f.n, o.v, o.t].join('\t')); }); });
    } else {
      lines.push('Label\tLogical name\tType\tRequired\tHidden\tRead-only');
      data.fields.forEach(function (f) {
        lines.push([f.l, f.n, f.t, f.rq === 'required' || f.rq === 'systemrequired' ? 'yes' : 'no', f.vis === false ? 'yes' : 'no', f.dis === true ? 'yes' : 'no'].join('\t'));
      });
    }
    copy(lines.join('\n'), 'table (paste into Excel)');
  });

  if (!/^envradarReport[a-z0-9]+$/.test(key)) { empty('This list is not available. Open Dev Tools on a form and choose it again.'); return; }
  chrome.storage.session.get(key, function (r) {
    var d = r && r[key];
    if (!d) { empty('This list has expired. Open Dev Tools on the form and choose it again.'); return; }
    load(d);
  });
})();
