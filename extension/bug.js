/* The bug report page. The facts and the screenshot were collected when you started the report and are kept for
   this browser session only. Nothing leaves this computer until you paste the report somewhere yourself. */
(function () {
  'use strict';
  var M = ENVRADAR;
  var key = new URLSearchParams(location.search).get('k') || '';
  var $ = function (id) { return document.getElementById(id); };
  var toastEl = $('toast'), timer = 0, shotUrl = '', report = null;

  function toast(t) { toastEl.textContent = t; toastEl.className = 'toast on'; clearTimeout(timer); timer = setTimeout(function () { toastEl.className = 'toast'; }, 2200); }

  // ---------- Screenshot ----------
  function setShot(url, note) {
    shotUrl = url || '';
    var img = $('shot');
    if (shotUrl) { img.src = shotUrl; $('shotBox').classList.add('has'); }
    else { img.removeAttribute('src'); $('shotBox').classList.remove('has'); }
    $('shotNote').textContent = note || '';
  }
  function isImageUrl(u) { return typeof u === 'string' && /^data:image\/(png|jpeg);base64,[a-z0-9+\/=]+$/i.test(u) && u.length < 8000000; }

  function blobToUrl(blob, cb) {
    var fr = new FileReader();
    fr.onload = function () { cb(String(fr.result)); };
    fr.onerror = function () { cb(''); };
    fr.readAsDataURL(blob);
  }
  function addBlob(blob, note) {
    if (!blob || !/^image\/(png|jpeg)$/.test(blob.type) || blob.size > 6000000) { toast('Please use a PNG or JPEG image under 6 MB.'); return; }
    blobToUrl(blob, function (u) { if (isImageUrl(u)) setShot(u, note); else toast('Could not read that image.'); });
  }

  $('paste').addEventListener('click', function () {
    if (!navigator.clipboard || !navigator.clipboard.read) { toast('Press Ctrl+V on this page instead.'); return; }
    navigator.clipboard.read().then(function (items) {
      for (var i = 0; i < items.length; i++) {
        var t = items[i].types.filter(function (x) { return /^image\/(png|jpeg)$/.test(x); })[0];
        if (t) { items[i].getType(t).then(function (b) { addBlob(b, 'Pasted from the clipboard.'); }, function () { toast('Could not read the image from the clipboard.'); }); return; }
      }
      toast('There is no image on the clipboard.');
    }, function () { toast('Could not read the clipboard. Press Ctrl+V on this page instead.'); });
  });
  document.addEventListener('paste', function (ev) {
    var items = (ev.clipboardData && ev.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && /^image\/(png|jpeg)$/.test(items[i].type)) { ev.preventDefault(); addBlob(items[i].getAsFile(), 'Pasted from the clipboard.'); return; }
    }
  });
  $('grab').addEventListener('click', function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) { toast('Your browser cannot capture the screen here. Use Win+Shift+S and paste.'); return; }
    navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: false }).then(function (stream) {
      var v = document.createElement('video'); v.muted = true; v.srcObject = stream;
      function stopAll() { stream.getTracks().forEach(function (t) { t.stop(); }); }
      var guard = setTimeout(function () { stopAll(); toast('Could not capture the screen. Try again, or use Win+Shift+S and paste.'); }, 8000);
      v.onloadedmetadata = function () {
        clearTimeout(guard);
        v.play().then(function () {
          setTimeout(function () {
            var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
            c.getContext('2d').drawImage(v, 0, 0);
            stopAll();
            c.toBlob(function (b) { addBlob(b, 'Captured just now.'); }, 'image/png');
          }, 300);
        }, function () { stopAll(); toast('Could not capture the screen. Try again, or use Win+Shift+S and paste.'); });
      };
    }, function () { toast('Capture was cancelled.'); });
  });
  function shotAsPngBlob(cb) {
    if (!shotUrl) { cb(null); return; }
    var im = new Image();
    im.onload = function () {
      var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      c.getContext('2d').drawImage(im, 0, 0);
      c.toBlob(cb, 'image/png');
    };
    im.onerror = function () { cb(null); };
    im.src = shotUrl;
  }
  $('copyShot').addEventListener('click', function () {
    if (!shotUrl) { toast('No screenshot yet.'); return; }
    shotAsPngBlob(function (b) {
      if (!b || !navigator.clipboard || !window.ClipboardItem) { toast('Could not copy the picture. Use Download screenshot.'); return; }
      navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]).then(function () { toast('Screenshot copied. Paste it into the bug.'); }, function () { toast('Could not copy the picture. Use Download screenshot.'); });
    });
  });
  $('saveShot').addEventListener('click', function () {
    if (!shotUrl) { toast('No screenshot yet.'); return; }
    var a = document.createElement('a'); a.href = shotUrl; a.download = 'bug-screenshot.' + (/^data:image\/jpeg/.test(shotUrl) ? 'jpg' : 'png');
    document.body.appendChild(a); a.click(); a.remove();
  });
  $('clearShot').addEventListener('click', function () { setShot('', ''); });

  // ---------- Details text ----------
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function stamp(ms) { var d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function browserName() {
    var ua = navigator.userAgent, m = /(Edg|Chrome)\/([\d.]+)/.exec(ua);
    return m ? (m[1] === 'Edg' ? 'Edge ' : 'Chrome ') + m[2] : ua.slice(0, 80);
  }
  function osName() { var m = /\(([^)]*)\)/.exec(navigator.userAgent); return m ? m[1].slice(0, 80) : ''; }

  // lean = leave out the environment address, record and form IDs and security roles.
  function detailsText(r, lean) {
    var d = r.data, b = d.bug, L = [];
    function add(k, v) { if (v !== '' && v != null) L.push(k + ': ' + v); }
    add('Environment', d.env.name + (d.env.prod ? ' (PRODUCTION)' : ''));
    add('Reported', stamp(r.at) + (b.tz ? ' (' + b.tz + ')' : ''));
    add('Page', d.title);
    if (!lean) add('Link', d.url);
    if (d.page.entityName) add('Table', d.page.entityName);
    if (d.page.entityId && !lean) add('Record ID', d.page.entityId);
    if (d.page.pageType) add('Page type', d.page.pageType);
    if (b.form) { add('Form', b.form.name); if (!lean) add('Form ID', b.form.id); }
    if (b.dirty !== null) add('Unsaved changes on the form', b.dirty ? 'Yes' : 'No');
    add('Dynamics version', b.version);
    add('App client', [b.client, b.clientState].filter(Boolean).join(' / '));
    if (!lean) add('Security roles', b.roles.join(', '));
    add('Browser', browserName());
    add('Operating system', osName());
    add('Screen', b.screen);
    add('Language', b.lang);
    add('Reported with', 'D365 EnvRadar ' + chrome.runtime.getManifest().version);
    return L.join('\n');
  }

  function buildPlain() {
    var steps = $('steps').value.trim(), out = [];
    out.push('Title: ' + $('title').value.trim());
    out.push('Severity: ' + $('sev').value + '    Priority: ' + $('pri').value, '');
    out.push('Steps to reproduce:', steps || '(not filled in)', '');
    out.push('Expected result:', $('exp').value.trim() || '(not filled in)', '');
    out.push('Actual result:', $('act').value.trim() || '(not filled in)', '');
    out.push('System info:', $('info').value.trim());
    if (shotUrl) out.push('', '(Screenshot attached separately)');
    return out.join('\n');
  }
  function buildHtml() {
    var e = M.esc;
    function para(t) { return '<p>' + e(t || '(not filled in)').replace(/\n/g, '<br>') + '</p>'; }
    var h = '<h3>' + e($('title').value.trim()) + '</h3>' +
      '<p><b>Severity:</b> ' + e($('sev').value) + ' &nbsp; <b>Priority:</b> ' + e($('pri').value) + '</p>' +
      '<h4>Steps to reproduce</h4>' + para($('steps').value.trim()) +
      '<h4>Expected result</h4>' + para($('exp').value.trim()) +
      '<h4>Actual result</h4>' + para($('act').value.trim()) +
      '<h4>System info</h4><pre>' + e($('info').value.trim()) + '</pre>';
    if (shotUrl && isImageUrl(shotUrl)) h += '<h4>Screenshot</h4><img src="' + shotUrl + '" alt="Screenshot" style="max-width:100%">';
    return h;
  }

  $('copyText').addEventListener('click', function () {
    navigator.clipboard.writeText(buildPlain()).then(function () { toast('Copied as plain text.'); }, function () { toast('Could not copy.'); });
  });
  $('copyRich').addEventListener('click', function () {
    var html = buildHtml(), plain = buildPlain();
    if (navigator.clipboard && window.ClipboardItem) {
      navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })])
        .then(function () { toast(shotUrl ? 'Report copied. If the picture does not paste, use Copy screenshot.' : 'Report copied.'); },
          function () { navigator.clipboard.writeText(plain).then(function () { toast('Copied as plain text.'); }, function () { toast('Could not copy.'); }); });
    } else navigator.clipboard.writeText(plain).then(function () { toast('Copied as plain text.'); }, function () { toast('Could not copy.'); });
  });

  // Warn before the tab is closed while something has been typed.
  var typed = false;
  ['title', 'steps', 'exp', 'act'].forEach(function (id) { $(id).addEventListener('input', function () { typed = true; }); });
  window.addEventListener('beforeunload', function (ev) { if (typed) { ev.preventDefault(); ev.returnValue = ''; } });

  // ---------- Load ----------
  function fail(msg) {
    document.querySelector('main').innerHTML = '';
    var p = document.createElement('p'); p.textContent = msg; p.style.cssText = 'padding:30px;text-align:center;color:#6b7a86';
    document.querySelector('main').appendChild(p);
  }
  if (!/^envradarReport[a-z0-9]+$/.test(key)) { fail('This bug report is not available. Start it again from Dev Tools.'); return; }
  chrome.storage.session.get(key, function (res) {
    var r = res && res[key];
    if (!r || r.kind !== 'bug') { fail('This bug report has expired. Start it again from Dev Tools.'); return; }
    var data = M.cleanBug(r.data);
    if (!data) { fail('This bug report could not be read. Start it again.'); return; }
    report = { data: data, at: typeof r.at === 'number' ? r.at : Date.now() };
    document.documentElement.style.setProperty('--c', data.env.color);
    $('sub').textContent = 'Environment: ' + data.env.name + (data.env.prod ? ' (PRODUCTION)' : '');
    document.title = 'Bug report - ' + data.env.name + ' (D365 EnvRadar)';
    var what = data.bug.form && data.bug.form.name ? data.bug.form.name : data.page.entityName || data.title;
    $('title').value = ('[' + data.env.name + '] ' + (what || '')).trim().slice(0, 200) + ' - ';
    $('info').value = detailsText(report, false);
    var infoEdited = false;
    $('info').addEventListener('input', function () { infoEdited = true; });
    $('lean').addEventListener('change', function () {
      if (infoEdited && !confirm('This replaces the details text, including any edits you made to it. Continue?')) { $('lean').checked = !$('lean').checked; return; }
      $('info').value = detailsText(report, $('lean').checked); infoEdited = false;
    });
    if (isImageUrl(r.shot)) setShot(r.shot, 'Taken when you started the report. It may show customer data: check it before you share it.');
    else setShot('', '');
    if (!isImageUrl(r.shot)) $('shotNote').textContent = 'No automatic screenshot this time. Click Capture screen, paste one (Ctrl+V), or next time press Alt+Shift+B or click the toolbar icon on the page.';
    $('title').focus();
    var t = $('title'); t.setSelectionRange(t.value.length, t.value.length);
  });
})();
