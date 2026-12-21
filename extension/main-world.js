/* Runs inside the page itself (not the extension sandbox) so it can ask Dynamics
   which workspace tab is open. It only answers requests from content.js. */
(function () {
  'use strict';
  function cleanId(v) { return v ? String(v).replace(/[{}]/g, '').toLowerCase() : null; }

  function info() {
    var out = { pageType: null, entityName: null, entityId: null, dashboardId: null, source: 'none' };
    try { // used by easy setup: org name and the Power Platform environment ID of this CRM org
      var os = window.Xrm.Utility.getGlobalContext().organizationSettings;
      if (os) { out.orgName = os.uniqueName || null; out.envId = cleanId(os.bapEnvironmentId); }
    } catch (e) { /* not available */ }
    function take(i, src) {
      out.pageType = i.pageType;
      out.entityName = i.entityName || null;
      out.entityId = cleanId(i.entityId);
      out.dashboardId = cleanId(i.dashboardId);
      out.source = src;
      return true;
    }
    function isRecord(i) { return !!(i && String(i.pageType).toLowerCase() === 'entityrecord' && i.entityName && i.entityId); }
    // Three places can say what is open. The address bar of the Customer Service workspace does not, so ask them all
    // and prefer the first one that names an open record.
    var cands = [];
    try { // the focused Customer Service workspace tab
      var s = window.Xrm.App.sessions.getFocusedSession();
      var tab = s && s.getFocusedTab && s.getFocusedTab();
      if (tab) cands.push([tab.currentPageInput || tab.pageInput, 'workspace tab']);
    } catch (e) { /* not available */ }
    try { cands.push([window.Xrm.Utility.getPageContext().input, 'page context']); } catch (e) { /* not available */ }
    var f = formCtx(), form = null;
    if (f) {
      try {
        var fid = cleanId(f.data.entity.getId()), fetn = String(f.data.entity.getEntityName() || '');
        if (fid && fetn) form = { pageType: 'entityrecord', entityName: fetn, entityId: fid };
      } catch (e) { /* no record on the form yet (for example a new, unsaved record) */ }
    }
    // Use the open form too, unless another source names a different record. Dashboards or lists reported by
    // the workspace tab or page context do not count against it: in the Customer Service workspace those can
    // still describe the page the tab started on while a record form is open.
    if (form) {
      var other = false;
      for (var k = 0; k < cands.length; k++) {
        var c = cands[k][0], t = c && c.pageType ? String(c.pageType).toLowerCase() : '';
        if (t === 'entityrecord' && c.entityName && c.entityId &&
            (String(c.entityName).toLowerCase() !== form.entityName.toLowerCase() || cleanId(c.entityId) !== form.entityId)) other = true;
      }
      if (!other) cands.push([form, 'open form']);
    }
    var i, done = false;
    for (i = 0; i < cands.length && !done; i++) if (isRecord(cands[i][0])) done = take(cands[i][0], cands[i][1]);
    for (i = 0; i < cands.length && !done; i++) if (cands[i][0] && cands[i][0].pageType) done = take(cands[i][0], cands[i][1]);
    // The record's main name (for example the ticket number and title), when the open form is that record.
    if (form && out.entityId === form.entityId) {
      try { out.recordName = String(f.data.entity.getPrimaryAttributeValue ? f.data.entity.getPrimaryAttributeValue() || '' : ''); } catch (e) { /* ignore */ }
    }
    return out;
  }

  // ---- The open form (only read when you click a Dev Tools option) ----
  function formCtx() {
    try {
      var p = window.Xrm && window.Xrm.Page;
      if (p && p.data && p.data.entity && p.data.entity.getEntityName && p.ui) return p;
    } catch (e) { /* no form open */ }
    return null;
  }
  function each(col, fn) { try { if (col && col.forEach) col.forEach(fn); } catch (e) { /* ignore */ } }

  // Every field that is on the form, with its choice values when it is a choice field.
  function readForm() {
    var f = formCtx();
    if (!f) return { found: false };
    var out = { found: true, etn: String(f.data.entity.getEntityName() || ''), fields: [] };
    each(f.data.entity.attributes, function (a) {
      try {
        var row = { n: a.getName(), t: a.getAttributeType ? a.getAttributeType() : '' }, c = null;
        try { c = a.controls.get(0); } catch (e) { /* no control */ }
        row.l = c && c.getLabel ? c.getLabel() : '';
        try { row.rq = a.getRequiredLevel ? a.getRequiredLevel() : ''; } catch (e) { row.rq = ''; }
        row.vis = c && c.getVisible ? !!c.getVisible() : null;
        row.dis = c && c.getDisabled ? !!c.getDisabled() : null;
        if ((row.t === 'optionset' || row.t === 'multiselectoptionset' || row.t === 'boolean') && a.getOptions) {
          var o = a.getOptions(), list = [];
          each(o, function (x) { if (x && typeof x === 'object') list.push({ v: x.value, t: String(x.text == null ? '' : x.text) }); });
          if (list.length) row.opts = list;
        }
        out.fields.push(row);
      } catch (e) { /* skip this field */ }
    });
    return out;
  }

  // Only the field names (light version, used to label the form on screen).
  function readNames() {
    var f = formCtx();
    if (!f) return { found: false };
    var out = { found: true, etn: '', fields: [] };
    try { out.etn = String(f.data.entity.getEntityName() || ''); } catch (e) { /* ignore */ }
    each(f.data.entity.attributes, function (a) { try { out.fields.push({ n: a.getName() }); } catch (e) { /* skip */ } });
    return out;
  }

  // Power View: show every hidden tab, section and field on the form and unlock read-only fields.
  // This only changes the screen. Nothing is saved, and reloading the page puts the form back.
  // The form tab the user is looking at (the page shows it as the selected tab in the tab list).
  function selectedTabName() {
    try {
      var list = document.querySelectorAll('[role="tab"][aria-selected="true"]');
      for (var i = 0; i < list.length; i++) {
        var id = list[i].getAttribute('data-id') || '', m = /^tablist-(.+)$/.exec(id);
        if (m && list[i].offsetParent !== null) return m[1];
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function powerView() {
    var f = formCtx();
    if (!f) return { found: false };
    var keep = selectedTabName();
    var r = { found: true, tabs: 0, sections: 0, shown: 0, unlocked: 0 };
    // Showing hidden items can make the form jump to another tab. Put the user back where they were.
    function restore() {
      try {
        if (!keep || selectedTabName() === keep) return;
        var t = f.ui.tabs.get ? f.ui.tabs.get(keep) : null;
        if (t && t.setFocus) t.setFocus();
      } catch (e) { /* ignore */ }
      try { // second way: click the same tab header again
        if (selectedTabName() !== keep) {
          var hs = document.querySelectorAll('[role="tab"]');
          for (var i = 0; i < hs.length; i++) if (hs[i].getAttribute('data-id') === 'tablist-' + keep) { hs[i].click(); break; }
        }
      } catch (e) { /* ignore */ }
    }
    if (keep) { setTimeout(restore, 150); setTimeout(restore, 600); setTimeout(restore, 1500); }
    each(f.ui.tabs, function (t) {
      try { if (t.getVisible && !t.getVisible()) { t.setVisible(true); r.tabs++; } } catch (e) { /* ignore */ }
      try { if (t.getDisplayState && t.getDisplayState() !== 'expanded') t.setDisplayState('expanded'); } catch (e) { /* ignore */ }
      each(t.sections, function (s) {
        try { if (s.getVisible && !s.getVisible()) { s.setVisible(true); r.sections++; } } catch (e) { /* ignore */ }
      });
    });
    each(f.ui.controls, function (c) {
      try { if (c.getVisible && !c.getVisible() && c.setVisible) { c.setVisible(true); r.shown++; } } catch (e) { /* ignore */ }
      try { if (c.getDisabled && c.getDisabled() && c.setDisabled) { c.setDisabled(false); r.unlocked++; } } catch (e) { /* ignore */ }
    });
    return r;
  }

  // Which form is open (its ID and name). Used by the script map to read the form's definition.
  function formId() {
    var f = formCtx();
    if (!f) return { found: false };
    var out = { found: true, id: null, name: '', etn: '' };
    try { out.etn = String(f.data.entity.getEntityName() || ''); } catch (e) { /* ignore */ }
    try {
      var it = f.ui.formSelector.getCurrentItem();
      if (it) { out.id = cleanId(it.getId()); out.name = String(it.getLabel() || ''); }
    } catch (e) { /* ignore */ }
    if (!out.id) { // a table with one form has no form selector: use formid from the address when it is there
      try { var m = /[?&]formid=([0-9a-f-]{36})/i.exec(location.search); if (m) out.id = cleanId(m[1]); } catch (e) { /* ignore */ }
    }
    return out;
  }

  // Facts a tester normally puts in a bug: who, which app version, which form, screen.
  function bugInfo() {
    var b = { found: true, roles: [], version: '', client: '', clientState: '', formFactor: '', appUrl: '', form: null,
      dirty: null, screen: window.innerWidth + 'x' + window.innerHeight + ' (screen ' + (screen && screen.width) + 'x' + (screen && screen.height) + ')',
      lang: navigator.language || '', tz: '' };
    try { b.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* ignore */ }
    try {
      var g = window.Xrm.Utility.getGlobalContext();
      try { each(g.userSettings.roles, function (r) { if (r && r.name && b.roles.length < 30) b.roles.push(String(r.name)); }); } catch (e) { /* ignore */ }
      try { b.version = String(g.getVersion() || ''); } catch (e) { /* ignore */ }
      try { b.client = String(g.client.getClient() || ''); b.clientState = String(g.client.getClientState() || ''); b.formFactor = String(g.client.getFormFactor()); } catch (e) { /* ignore */ }
      try { b.appUrl = String(g.getClientUrl() || ''); } catch (e) { /* ignore */ }
    } catch (e) { /* no Xrm on this page */ }
    var fi = formId();
    if (fi.found) b.form = { id: fi.id, name: fi.name, etn: fi.etn };
    try { var f = formCtx(); if (f) b.dirty = !!f.data.entity.getIsDirty(); } catch (e) { /* ignore */ }
    return b;
  }

  // Control name -> field name for every control on the form (header_, header_process_ and
  // duplicate controls such as title1 all point back to their field). Used by Field history.
  function controlMap() {
    var f = formCtx();
    if (!f) return { found: false };
    var map = {}, n = 0;
    each(f.ui.controls, function (c) {
      try {
        if (n >= 1500 || !c.getName || !c.getAttribute) return;
        var a = c.getAttribute(), cn = c.getName();
        if (!a || !a.getName || !cn) return;
        map[String(cn).toLowerCase()] = String(a.getName()).toLowerCase(); n++;
      } catch (e) { /* skip */ }
    });
    each(f.data.entity.attributes, function (a) {
      try { var an = String(a.getName()).toLowerCase(); if (!map[an] && n < 1500) { map[an] = an; n++; } } catch (e) { /* skip */ }
    });
    return { found: true, map: map };
  }

  // The label a Two Options field shows for its current value, or null when it cannot be found.
  function boolLabel(a, name, v) {
    var want = v === true || v === 1 || v === 'true';
    function fromOptions(list) {
      var found = null;
      each(list, function (x) { if (x && typeof x === 'object' && (x.value === want || x.value === (want ? 1 : 0)) && x.text != null && found === null) found = String(x.text); });
      return found;
    }
    var r = null;
    try { if (typeof a.getText === 'function') { var tx = a.getText(); if (tx != null && tx !== '' && tx !== String(v)) return String(tx); } } catch (e) { /* next */ }
    try { if (typeof a.getOptions === 'function') r = fromOptions(a.getOptions()); } catch (e) { r = null; }
    if (r !== null) return r;
    try {
      var c = a.controls && a.controls.get ? a.controls.get(0) : null;
      if (c && typeof c.getOptions === 'function') r = fromOptions(c.getOptions());
    } catch (e) { r = null; }
    if (r !== null) return r;
    // Last resort: read what the control shows on the page (a drop-down or a toggle).
    try {
      var box = document.querySelector('[data-id="' + name + '-FieldSectionItemContainer"]') || document.querySelector('[data-id^="' + name + '."]');
      if (box) {
        var sel = box.querySelector('select');
        if (sel && sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) return String(sel.options[sel.selectedIndex].text).trim();
        var st = box.querySelector('[class*="Toggle-stateText"],[class*="toggleText"]');
        if (st && st.textContent.trim()) return st.textContent.trim();
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  // The value of one field as shown on the form now, as text.
  function fieldValue(name) {
    var f = formCtx();
    if (!f || !/^[a-z0-9_]+$/.test(name)) return { found: false };
    var a = null;
    try { a = f.data.entity.attributes.get(name); } catch (e) { a = null; }
    if (!a) return { found: false };
    var t = '', v = null, out = { found: true, n: name, type: '', text: '', dirty: false };
    try { t = a.getAttributeType ? String(a.getAttributeType()) : ''; } catch (e) { t = ''; }
    try { v = a.getValue(); } catch (e) { v = null; }
    try { out.dirty = !!(a.getIsDirty && a.getIsDirty()); } catch (e) { /* ignore */ }
    out.type = t; out.known = true;
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) out.text = '';
    else if (t === 'boolean') {
      // Two Options fields have no getText(). Their labels can be renamed (for example false = "Normal"), so find the label.
      var lab = boolLabel(a, name, v);
      if (lab === null) { out.known = false; out.text = ''; } else out.text = lab;
    } else if (t === 'optionset' || t === 'multiselectoptionset') {
      var tx = null; try { tx = a.getText(); } catch (e) { tx = null; }
      out.text = Array.isArray(tx) ? tx.join('; ') : String(tx == null ? v : tx);
    } else if (t === 'lookup') out.text = (Array.isArray(v) ? v : []).map(function (x) { return x && x.name ? String(x.name) : ''; }).join('; ');
    else if (v instanceof Date) out.text = v.toLocaleString();
    else out.text = String(v);
    out.text = out.text.slice(0, 200);
    return out;
  }

  // The open record's ID and its main name (for the recent records list).
  function recInfo() {
    var f = formCtx();
    if (!f) return { found: false };
    var id = '', name = '';
    try { id = cleanId(f.data.entity.getId()) || ''; } catch (e) { /* ignore */ }
    try { name = String(f.data.entity.getPrimaryAttributeValue ? f.data.entity.getPrimaryAttributeValue() || '' : ''); } catch (e) { /* ignore */ }
    return { found: !!id, id: id, etn: String(f.data.entity.getEntityName() || ''), name: name };
  }

  // Request detail is "<id>" or "<id>|<action>" or "<id>|value|<field>". Actions: "meta" (also return the table's Web API name),
  // "form" (fields on the open form), "names" (field names only), "power" (Power View),
  // "formid" (which form is open), "bug" (facts for a bug report).
  window.addEventListener('envradar:request', function (ev) {
    var parts = String(ev.detail).split('|'), id = parts[0], action = parts[1] || '', arg = parts[2] || '', wantMeta = action === 'meta';
    var r, sent = false, extra = {};
    try { r = info(); } catch (e) { r = { source: 'error' }; }
    try {
      if (action === 'form') extra.form = readForm();
      else if (action === 'names') extra.form = readNames();
      else if (action === 'power') extra.power = powerView();
      else if (action === 'formid') extra.fid = formId();
      else if (action === 'bug') extra.bug = bugInfo();
      else if (action === 'ctlmap') extra.ctl = controlMap();
      else if (action === 'value') extra.val = fieldValue(arg);
      else if (action === 'recname') extra.rec = recInfo();
    } catch (e) { extra.error = true; }
    function send() {
      if (sent) return; sent = true;
      window.dispatchEvent(new CustomEvent('envradar:response', { detail: JSON.stringify({ id: id, page: r, form: extra.form, power: extra.power, fid: extra.fid, bug: extra.bug, ctl: extra.ctl, val: extra.val, rec: extra.rec }) }));
    }
    if (wantMeta && r.entityName) {
      try {
        window.Xrm.Utility.getEntityMetadata(r.entityName, []).then(function (m) {
          if (m && m.EntitySetName) r.entitySet = m.EntitySetName;
          send();
        }, send);
        setTimeout(send, 600);
        return;
      } catch (e) { /* fall through */ }
    }
    send();
  });
})();
