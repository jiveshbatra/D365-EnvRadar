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

  function render() {
    if (!data) return;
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
    var what = d.kind === 'choices' ? 'Choice values' : 'Fields';
    document.getElementById('title').textContent = what + ' on this form' + (d.etn ? ' - ' + d.etn : '');
    document.getElementById('sub').textContent = d.env ? 'Environment: ' + d.env : '';
    document.title = what + (d.etn ? ' - ' + d.etn : '') + ' (D365 EnvRadar)';
    if (d.kind === 'choices') document.getElementById('copyCsv').textContent = 'Copy as table';
    render();
  }

  q.addEventListener('input', render);
  document.getElementById('copyAll').addEventListener('click', function () {
    if (data) copy(data.fields.map(function (f) { return f.n; }).join('\n'), data.fields.length + ' names');
  });
  document.getElementById('copyCsv').addEventListener('click', function () {
    if (!data) return;
    var lines = [];
    if (data.kind === 'choices') {
      lines.push('Label\tLogical name\tValue\tText');
      data.fields.forEach(function (f) { f.opts.forEach(function (o) { lines.push([f.l, f.n, o.v, o.t].join('\t')); }); });
    } else {
      lines.push('Label\tLogical name\tType');
      data.fields.forEach(function (f) { lines.push([f.l, f.n, f.t].join('\t')); });
    }
    copy(lines.join('\n'), 'table (paste into Excel)');
  });

  if (!/^mimoReport[a-z0-9]+$/.test(key)) { empty('This list is not available. Open Dev Tools on a form and choose it again.'); return; }
  chrome.storage.session.get(key, function (r) {
    var d = r && r[key];
    if (!d) { empty('This list has expired. Open Dev Tools on the form and choose it again.'); return; }
    load(d);
  });
})();
