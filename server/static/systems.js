// Sales systems grid: one column per system, one row per detail, as in the sheet. Every change is saved at once
// to the working copy; the Sales team sees nothing until "Review and publish". Plain DOM, served from this server only.
(function () {
  'use strict';
  var root = document.getElementById('sgrid'), bar = document.getElementById('pbar'), status = document.getElementById('pstatus');
  var S = { tabs: {}, pub: {}, labels: {}, csrf: '', at: 'ONGRID' };
  function el(tag, attrs, kids) {
    var e = document.createElement(tag), k;
    for (k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'on') { for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); } else if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function say(msg, bad) { status.textContent = msg; status.style.color = bad ? '#b3261e' : '#5a685f'; }
  function isMoney(label) { return /price|discount/i.test(label || ''); }
  function shown(label, v) { var t = String(v == null ? '' : v); if (!isMoney(label) || t === '' || isNaN(Number(t))) return t; return (/price/i.test(label) ? '₹' : '') + Number(t).toLocaleString('en-IN'); }
  function send(op) {
    op.tab = S.at; say('Saving…');
    return fetch('/prices/systems/save', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csrf: S.csrf, op: op }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: r.status === 401 || r.status === 403 ? 'You are logged out. Open the page again.' : 'Could not save (' + r.status + ').' }; }); })
      .then(function (j) { if (j.ok) { S.tabs[S.at] = j.tab; say('All changes saved'); } else say(j.error || 'Could not save.', true); return j; })
      .catch(function () { say('No connection. The change was not saved.', true); return { ok: false }; });
  }
  // row names as keys: "No. of Panels" comes twice in the list, so a repeat becomes "No. of Panels (2)"
  function rowKeys(rows) { var seen = {}; return rows.map(function (r) { var k = r.label.toLowerCase(); seen[k] = (seen[k] || 0) + 1; return seen[k] > 1 ? r.label + ' (' + seen[k] + ')' : r.label; }); }
  // what the team sees now, by system name and row key
  function pubCell(col, row) {
    var p = S.pub[S.at]; if (!p) return undefined;
    var ci = -1, r = null, i, pk = rowKeys(p.rows);
    for (i = 0; i < p.cols.length; i++) if (p.cols[i].name === col) ci = i;
    for (i = 0; i < p.rows.length; i++) if (pk[i] === row) r = p.rows[i];
    return ci < 0 || !r ? undefined : (r.cells[ci] || '');
  }
  function pubCol(name) { var p = S.pub[S.at], i; if (!p) return null; for (i = 0; i < p.cols.length; i++) if (p.cols[i].name === name) return p.cols[i]; return null; }
  function countChanges() {
    var n = 0;
    Object.keys(S.tabs).forEach(function (k) {
      var t = S.tabs[k], p = S.pub[k] || { cols: [], rows: [] }, pc = {}, pr = {}, tc = {}, tr = {}, pk = rowKeys(p.rows), tk = rowKeys(t.rows);
      p.cols.forEach(function (c, i) { pc[c.name] = i; }); p.rows.forEach(function (r, i) { pr[pk[i]] = r; });
      t.cols.forEach(function (c) { tc[c.name] = 1; }); tk.forEach(function (x) { tr[x] = 1; });
      t.cols.forEach(function (c, ci) {
        if (!(c.name in pc)) { n++; return; }
        if (!!p.cols[pc[c.name]].hidden !== !!c.hidden) n++;
        t.rows.forEach(function (r, i) { var o = pr[tk[i]]; if (o && (o.cells[pc[c.name]] || '') !== (r.cells[ci] || '')) n++; });
      });
      p.cols.forEach(function (c) { if (!tc[c.name]) n++; });
      tk.forEach(function (x) { if (!pr[x]) n++; });
      pk.forEach(function (x) { if (!tr[x]) n++; });
    });
    return n;
  }
  function paintBar() {
    var n = countChanges();
    bar.style.display = n ? 'flex' : 'none';
    document.getElementById('pcount').textContent = n + (n === 1 ? ' change' : ' changes') + ' not published';
  }
  function inputs(sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); }
  function focusCell(r, c) { var i = root.querySelector('input[data-r="' + r + '"][data-c="' + c + '"]'); if (i) { i.focus(); i.select(); } return !!i; }
  function onKey(e) {
    var i = e.target, r = Number(i.getAttribute('data-r')), c = Number(i.getAttribute('data-c')), d = 0, k;
    if (e.key === 'Enter') d = e.shiftKey ? -1 : 1; else if (e.key === 'ArrowDown') d = 1; else if (e.key === 'ArrowUp') d = -1;
    else if (e.key === 'Escape') { i.value = i.getAttribute('data-v') || ''; i.blur(); return; } else return;
    e.preventDefault();
    for (k = r + d; k >= 0 && k < 200; k += d) if (focusCell(k, c)) return; // skips the calculated rows
  }
  function render() {
    var t = S.tabs[S.at]; root.textContent = '';
    document.querySelectorAll('#stabs button[data-tab]').forEach(function (b) { var k = b.getAttribute('data-tab'); b.setAttribute('aria-pressed', k === S.at ? 'true' : 'false'); b.textContent = S.labels[k] + ' (' + (S.tabs[k] ? S.tabs[k].cols.length : 0) + ')'; });
    if (!t) return;
    var hr = el('tr', {}, [el('th', { class: 'lab', text: 'Detail' })]);
    t.cols.forEach(function (c, ci) {
      var name = el('input', { class: 'cname', value: c.name, 'aria-label': 'Name of system ' + (ci + 1), maxlength: '60', autocomplete: 'off' });
      name.addEventListener('change', function () { send({ op: 'colname', c: ci, value: name.value }).then(function () { render(); }); });
      name.addEventListener('keydown', function (e) { if (e.key === 'Enter') name.blur(); else if (e.key === 'Escape') { name.value = c.name; name.blur(); } });
      var sw = el('button', { type: 'button', class: 'sw', 'aria-pressed': c.hidden ? 'false' : 'true', 'aria-label': 'Show ' + c.name + ' to the team', title: c.hidden ? 'Hidden from the team. Press to show it.' : 'Shown to the team. Press to hide it.', on: { click: function () { send({ op: 'hide', c: ci, on: c.hidden ? 0 : 1 }).then(render); } } }, [el('span')]);
      function act(label, title, op, cls, ask) { return el('button', { type: 'button', class: 'mini' + (cls ? ' ' + cls : ''), title: title, 'aria-label': title + ': ' + c.name, on: { click: function () { if (ask && !window.confirm(ask)) return; send(op).then(render); } } }, [label]); }
      var isNew = S.pub[S.at] && !pubCol(c.name);
      hr.appendChild(el('th', { class: 'sys' + (c.hidden ? ' off' : '') + (isNew ? ' new' : '') }, [name,
        el('div', { class: 'tools' }, [sw, el('span', { class: 'st', text: c.hidden ? 'hidden' : 'shown to team' })]),
        el('div', { class: 'tools' }, [act('\u25C0', 'Move left', { op: 'movecol', c: ci, dir: -1 }), act('\u25B6', 'Move right', { op: 'movecol', c: ci, dir: 1 }), act('Copy', 'Add a new system as a copy of this one', { op: 'addcol', c: ci }),
          act('Remove', 'Remove this system', { op: 'delcol', c: ci }, 'del', 'Remove the system "' + c.name + '"?\n\nThe team keeps seeing it until you publish.')])]));
    });
    var body = el('tbody');
    var keys = rowKeys(t.rows);
    t.rows.forEach(function (r, ri) {
      var lab = el('input', { class: 'rlab', value: r.label, 'aria-label': 'Name of row ' + (ri + 1), maxlength: '80', autocomplete: 'off' });
      lab.addEventListener('change', function () { send({ op: 'label', r: ri, value: lab.value }).then(render); });
      lab.addEventListener('keydown', function (e) { if (e.key === 'Enter') lab.blur(); else if (e.key === 'Escape') { lab.value = r.label; lab.blur(); } });
      var del = /best price/i.test(r.label) ? null : el('button', { type: 'button', class: 'mini del x', title: 'Remove this row', 'aria-label': 'Remove the row ' + r.label, on: { click: function () { if (window.confirm('Remove the row "' + r.label + '" from ' + S.labels[S.at] + '?')) send({ op: 'delrow', r: ri }).then(render); } } }, ['\u00D7']);
      var add = el('button', { type: 'button', class: 'mini x', title: 'Add a row under this one', 'aria-label': 'Add a row under ' + r.label, on: { click: function () { send({ op: 'addrow', r: ri }).then(render); } } }, ['+']);
      var tr = el('tr', { class: (r.calc ? 'calc' : '') + (/best price/i.test(r.label) ? ' price' : '') }, [el('th', { class: 'lab' }, [el('div', {}, [lab, r.calc ? el('i', { text: 'calculated' }) : null, add, del])])]);
      t.cols.forEach(function (c, ci) {
        var was = pubCell(c.name, keys[ri]), chg = was !== undefined && was !== (r.cells[ci] || '');
        if (r.calc) { tr.appendChild(el('td', { class: 'ro' + (c.hidden ? ' off' : ''), text: r.cells[ci] || '' })); return; }
        var i = el('input', { 'data-r': ri, 'data-c': ci, 'data-v': r.cells[ci] || '', value: shown(r.label, r.cells[ci]), 'aria-label': r.label + ' of ' + c.name, autocomplete: 'off', inputmode: isMoney(r.label) ? 'decimal' : null,
          class: (isMoney(r.label) ? 'num' : '') + (chg ? ' cellchg' : ''), title: chg ? 'The team sees now: ' + (was === '' ? '(empty)' : shown(r.label, was)) : null });
        i.addEventListener('focus', function () { i.value = i.getAttribute('data-v') || ''; i.select(); });
        i.addEventListener('blur', function () { if (i.value === (i.getAttribute('data-v') || '')) i.value = shown(r.label, i.value); });
        i.addEventListener('change', function () {
          var v = isMoney(r.label) ? i.value.replace(/[₹,\s]/g, '') : i.value;
          send({ op: 'cell', r: ri, c: ci, value: v }).then(function (j) {
            // the grid is drawn again: keep the cursor in the cell the founder has moved to meanwhile
            var keep = document.activeElement, fr = keep && keep.getAttribute ? keep.getAttribute('data-r') : null, fc = keep && keep.getAttribute ? keep.getAttribute('data-c') : null;
            var box = root, sx = box.scrollLeft, sy = box.scrollTop;
            render(); box.scrollLeft = sx; box.scrollTop = sy;
            if (!j.ok) focusCell(ri, ci); else if (fr !== null && keep !== i) focusCell(fr, fc);
          });
        });
        i.addEventListener('keydown', onKey);
        tr.appendChild(el('td', { class: c.hidden ? 'off' : '' }, [i]));
      });
      body.appendChild(tr);
    });
    root.appendChild(el('table', {}, [el('thead', {}, [hr]), body]));
    if (!t.cols.length) root.appendChild(el('p', { class: 'mut', style: 'padding:18px', text: 'No systems here yet. Press "+ Add system".' }));
    paintBar();
  }
  document.querySelectorAll('#stabs button[data-tab]').forEach(function (b) { b.addEventListener('click', function () { S.at = b.getAttribute('data-tab'); try { window.sessionStorage.setItem('avip_sys_tab', S.at); } catch (e) { /* ignore */ } render(); }); });
  document.getElementById('addsys').addEventListener('click', function () { send({ op: 'addcol' }).then(function (j) { render(); if (j.ok) { var n = inputs('input.cname'); if (n.length) { n[n.length - 1].focus(); n[n.length - 1].select(); } } }); });
  document.getElementById('addrow').addEventListener('click', function () { send({ op: 'addrow' }).then(function (j) { render(); if (j.ok) { var n = inputs('input.rlab'); if (n.length) { n[n.length - 1].focus(); n[n.length - 1].select(); } } }); });
  say('Loading…');
  fetch('/prices/systems/data', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
    S.tabs = d.tabs; S.pub = d.pub || {}; S.csrf = d.csrf; S.labels = d.labels;
    try { var k = window.sessionStorage.getItem('avip_sys_tab'); if (k && S.tabs[k]) S.at = k; } catch (e) { /* ignore */ }
    render(); say('All changes saved');
  }).catch(function () { say('Could not load the systems. Refresh the page.', true); });
})();
