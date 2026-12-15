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
      if (!i || !i.pageType) return false;
      out.pageType = i.pageType;
      out.entityName = i.entityName || null;
      out.entityId = cleanId(i.entityId);
      out.dashboardId = cleanId(i.dashboardId);
      out.source = src;
      return true;
    }
    try { // the focused Customer Service workspace tab
      var s = window.Xrm.App.sessions.getFocusedSession();
      var tab = s && s.getFocusedTab && s.getFocusedTab();
      if (tab && take(tab.currentPageInput || tab.pageInput, 'workspace tab')) return out;
    } catch (e) { /* not available */ }
    try { // the normal page context
      if (take(window.Xrm.Utility.getPageContext().input, 'page context')) return out;
    } catch (e) { /* not available */ }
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

  // Request detail is "<id>" or "<id>|<action>". Actions: "meta" (also return the table's Web API name),
  // "form" (fields on the open form), "power" (Power View).
  window.addEventListener('mimoenv:request', function (ev) {
    var parts = String(ev.detail).split('|'), id = parts[0], action = parts[1] || '', wantMeta = action === 'meta';
    var r, sent = false, extra = {};
    try { r = info(); } catch (e) { r = { source: 'error' }; }
    try {
      if (action === 'form') extra.form = readForm();
      else if (action === 'names') extra.form = readNames();
      else if (action === 'power') extra.power = powerView();
    } catch (e) { extra.error = true; }
    function send() {
      if (sent) return; sent = true;
      window.dispatchEvent(new CustomEvent('mimoenv:response', { detail: JSON.stringify({ id: id, page: r, form: extra.form, power: extra.power }) }));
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
