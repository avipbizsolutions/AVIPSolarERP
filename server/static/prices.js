// The B2B Price Offer grid: type in a cell as in the sheet. Every change is saved at once to the working copy;
// partners see nothing until "Review and publish". No library: plain DOM, served from this server only.
(function () {
  'use strict';
  var root = document.getElementById('grid'), bar = document.getElementById('pbar'), status = document.getElementById('pstatus');
  var S = { items: [], cats: [], pub: {}, stock: {}, csrf: '', q: '', only: '', undo: [] };
  var COLS = [['product', 'Product', ''], ['brand', 'Brand', '120px'], ['spec', 'Spec', '96px'], ['unit', 'Unit', '84px'], ['min_qty', 'Min qty', '70px'], ['rate', 'Rate (₹)', '110px'], ['rate_fr', 'Franchisee (₹)', '118px']];
  function isRate(f) { return f === 'rate' || f === 'rate_fr'; }
  // Column widths: drag the line at the right of a heading. A dragged width is remembered in this browser;
  // Product takes whatever room is left unless it was dragged itself.
  var WKEY = 'avip_prices_cols', WKEYS = ['mark', 'product', 'brand', 'spec', 'unit', 'min_qty', 'rate', 'rate_fr', 'calc', 'gst', 'qty', 'stock', 'acts'];
  var WDEF = { mark: 44, product: 0, brand: 130, spec: 96, unit: 84, min_qty: 70, rate: 110, rate_fr: 118, calc: 170, gst: 64, qty: 92, stock: 132, acts: 290 };
  function savedW() { try { var o = JSON.parse(window.localStorage.getItem(WKEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
  function colWidths() {
    var sv = savedW(), w = {}, rest = 0;
    WKEYS.forEach(function (k) { var n = Number(sv[k]); w[k] = n >= 40 && n <= 1200 ? Math.round(n) : WDEF[k]; if (k !== 'product') rest += w[k]; });
    if (!w.product) w.product = Math.max(280, root.clientWidth - rest - 2);
    return w;
  }
  function applyWidths(t) {
    t = t || root.querySelector('table'); if (!t) return;
    var w = colWidths(), sum = 0, cols = t.querySelectorAll('col');
    WKEYS.forEach(function (k, i) { cols[i].style.width = w[k] + 'px'; sum += w[k]; });
    t.style.width = sum + 'px';
    var rb = document.getElementById('colreset'); if (rb) rb.style.display = Object.keys(savedW()).length ? '' : 'none';
  }
  function grip(key, label) {
    var g = el('span', { class: 'grip', role: 'separator', 'aria-orientation': 'vertical', title: 'Drag to change the width of ' + label + '. Double-click to set it back.' });
    g.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      var t = root.querySelector('table'), i = WKEYS.indexOf(key), col = t.querySelectorAll('col')[i];
      var x0 = e.clientX, w0 = parseFloat(col.style.width) || 100, tw0 = parseFloat(t.style.width) || t.offsetWidth, w = w0;
      g.classList.add('on'); try { g.setPointerCapture(e.pointerId); } catch (er) { /* older browser */ }
      function mv(ev) { w = Math.max(key === 'product' ? 120 : 48, Math.min(900, Math.round(w0 + ev.clientX - x0))); col.style.width = w + 'px'; t.style.width = (tw0 + w - w0) + 'px'; }
      function up() {
        g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); g.classList.remove('on');
        if (w !== w0) { var sv = savedW(); sv[key] = w; try { window.localStorage.setItem(WKEY, JSON.stringify(sv)); } catch (er) { /* private window: works until the page is closed */ } }
        applyWidths();
      }
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
    g.addEventListener('dblclick', function () { var sv = savedW(); delete sv[key]; try { window.localStorage.setItem(WKEY, JSON.stringify(sv)); } catch (er) { /* ignore */ } applyWidths(); });
    return g;
  }
  var CMP = ['rate', 'rate_fr', 'product', 'brand', 'spec', 'unit', 'gst', 'min_qty', 'in_stock', 'notes', 'pack', 'category'];
  function el(tag, attrs, kids) {
    var e = document.createElement(tag), k;
    for (k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'on') { for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); } else if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function qtyText(n) { return (Math.round(Number(n) * 1000) / 1000).toLocaleString('en-IN'); }
  function inr(n) { return '₹' + Math.round(n).toLocaleString('en-IN'); }
  function say(msg, bad) { status.textContent = msg; status.style.color = bad ? '#b3261e' : '#5a685f'; }
  function post(ops) {
    say('Saving…');
    return fetch('/prices/save', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csrf: S.csrf, ops: ops }) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: r.status === 401 || r.status === 403 ? 'You are logged out. Open the page again.' : 'Could not save (' + r.status + ').' }; }); })
      .then(function (j) { if (j.ok) say('All changes saved'); else say(j.error || 'Could not save.', true); return j; })
      .catch(function () { say('No connection. The change was not saved.', true); return { ok: false, results: [] }; });
  }
  function changedFields(it) {
    var o = S.pub[it.pid]; if (!o) return null;
    return CMP.filter(function (f) { return String(f === 'in_stock' ? (o[f] ? 1 : 0) : (o[f] == null ? '' : o[f])) !== String(f === 'in_stock' ? (it[f] ? 1 : 0) : (it[f] == null ? '' : it[f])); });
  }
  function worksOut(it) {
    var r = parseFloat(it.rate); if (!(r > 0)) return '—';
    var wp = parseFloat(it.wp), q = parseFloat(it.min_qty) || 1;
    if (/wp/i.test(it.rate_basis || '') && wp > 0) return q > 1 ? inr(r * wp * q) + ' / ' + (it.pack || 'pack').toLowerCase() + ' of ' + q : inr(r * wp) + ' / panel';
    var g = parseFloat(it.gst) || 0;
    return inr(r * (1 + g / 100)) + ' with GST';
  }
  function visible(it) {
    if (S.q) { var t = (it.product + ' ' + it.brand + ' ' + it.spec + ' ' + it.category).toLowerCase(); if (t.indexOf(S.q) < 0) return false; }
    if (S.only === 'changed') { var c = changedFields(it); if (c !== null && !c.length) return false; }
    if (S.only === 'norate' && String(it.rate || '') !== '') return false;
    return true;
  }
  function removedCount() { var have = {}, n = 0; S.items.forEach(function (i) { have[i.pid] = 1; }); for (var k in S.pub) if (!have[k]) n++; return n; }
  function pendingCount() { var n = removedCount(); S.items.forEach(function (i) { var c = changedFields(i); n += c === null ? 1 : c.length; }); return n; }
  function paintBar() {
    var n = pendingCount();
    bar.style.display = n ? 'flex' : 'none';
    document.getElementById('pcount').textContent = n + (n === 1 ? ' change' : ' changes') + ' not published';
    var b = document.getElementById('onlychanged'); if (b) b.textContent = 'Only changed (' + n + ')';
    var w = document.getElementById('onlynorate'); if (w) w.textContent = 'Only without a rate (' + S.items.filter(function (i) { return String(i.rate || '') === ''; }).length + ')';
  }
  // the rate is shown with Indian commas (91,905) while not being typed in; typing shows the plain number
  function shown(f, v) {
    var t = v == null ? '' : String(v);
    if (!isRate(f) || t === '' || isNaN(Number(t))) return t;
    return Number(t).toLocaleString('en-IN', { maximumFractionDigits: 4 });
  }
  function plain(f, v) { return isRate(f) ? String(v == null ? '' : v).replace(/[,\s]/g, '') : v; }
  function setRow(tr, it, force) {
    var c = changedFields(it);
    tr.className = c === null ? 'new' : c.length ? 'chg' : '';
    tr.querySelector('.mark').textContent = c === null ? 'New' : '';
    tr.querySelector('.calc').textContent = worksOut(it);
    tr.querySelectorAll('input[data-f]').forEach(function (i) {
      var f = i.getAttribute('data-f');
      if (force || document.activeElement !== i) i.value = document.activeElement === i ? (it[f] == null ? '' : it[f]) : shown(f, it[f]);
      var o = S.pub[it.pid];
      i.title = o && c && c.indexOf(f) >= 0 ? 'Partners see now: ' + (String(o[f] || '') === '' ? '(empty)' : o[f]) : (f === 'product' ? String(it[f] || '') : '');
      i.classList.toggle('cellchg', !!(c && c.indexOf(f) >= 0));
    });
    var st = S.stock[it.pid], auto = !!(st && !st.manual), on = auto ? st.on : !!it.in_stock, when = st && st.at ? new Date(st.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    var sw = tr.querySelector('.sw'); sw.setAttribute('aria-pressed', on ? 'true' : 'false'); sw.setAttribute('aria-label', 'In stock: ' + (on ? 'yes' : 'no') + (auto ? ' (from the stock count)' : ''));
    sw.disabled = auto; sw.classList.toggle('auto', auto);
    var rb = tr.querySelector('.rule'); rb.style.display = st ? '' : 'none'; rb.textContent = auto ? 'Auto' : 'Manual'; rb.setAttribute('aria-pressed', st && st.manual ? 'true' : 'false');
    rb.title = auto ? 'In stock follows the stock count. Press to decide yourself, for a product you sell on order.' : 'You decide In stock for this product; the stock count is ignored. Press to follow the stock count again.';
    sw.title = st && st.manual ? 'You decide here (Manual). The stock count shows ' + qtyText(st.qty) + '.' : st ? (st.parent ? 'Follows the stock of the product above: ' + qtyText(st.qty) + ' counted' + (on ? '' : ', less than one pallet') : 'Follows the stock count: ' + qtyText(st.qty) + ' in the godown') + (when ? ' on ' + when : '') + '. It changes when the team counts stock in the app.' : 'Not counted in a stock take yet, so you decide here.';
    var qc = tr.querySelector('.qty'); qc.textContent = st ? qtyText(st.qty) : '\u2014';
    qc.className = 'qty' + (!st ? ' none' : st.parent ? ' par' : st.qty <= 0 ? ' out' : st.low ? ' low' : '');
    qc.title = st ? (st.parent ? 'Stock of the product above. ' : '') + 'Counted' + (when ? ' on ' + when : '') + (st.by ? ' by ' + st.by : '') + (st.low ? '. Below the minimum level.' : '') : 'Not counted yet';
  }
  function find(pid) { for (var i = 0; i < S.items.length; i++) if (S.items[i].pid === pid) return S.items[i]; return null; }
  function commit(pid, field, value, noUndo) {
    var it = find(pid); if (!it) return Promise.resolve();
    var old = it[field];
    if (String(old == null ? '' : old) === String(value == null ? '' : value)) return Promise.resolve();
    return post([{ op: 'set', pid: pid, field: field, value: value }]).then(function (j) {
      var r = j.results && j.results[0];
      var tr = document.querySelector('tr[data-pid="' + CSS.escape(pid) + '"]');
      if (j.ok && r && r.item) { if (!noUndo) S.undo.push({ pid: pid, field: field, value: old }); Object.assign(it, r.item); }
      if (tr) { var inp = tr.querySelector('input[data-f="' + field + '"]'); if (inp && document.activeElement === inp && !j.ok) inp.select(); else if (inp && !j.ok) inp.value = it[field] == null ? '' : it[field]; setRow(tr, it); }
      paintBar();
    });
  }
  function colInputs(field) { return Array.prototype.slice.call(root.querySelectorAll('tr[data-pid] input[data-f="' + field + '"]')).filter(function (i) { return i.offsetParent !== null; }); }
  function move(inp, d) { var list = colInputs(inp.getAttribute('data-f')), i = list.indexOf(inp) + d; if (list[i]) { list[i].focus(); list[i].select(); } }
  function onKey(e) {
    var inp = e.target;
    if (e.key === 'Enter') { e.preventDefault(); move(inp, e.shiftKey ? -1 : 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); move(inp, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(inp, -1); }
    else if (e.key === 'Escape') { var it = find(inp.closest('tr').getAttribute('data-pid')); inp.value = it[inp.getAttribute('data-f')] || ''; inp.blur(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      var it2 = find(inp.closest('tr').getAttribute('data-pid'));
      if (String(inp.value) === String(it2[inp.getAttribute('data-f')] || '') && S.undo.length) { e.preventDefault(); var u = S.undo.pop(); commit(u.pid, u.field, u.value, true); }
    }
  }
  function onPaste(e) {
    var text = (e.clipboardData || window.clipboardData).getData('text') || '';
    var lines = text.replace(/\r/g, '').split('\n'); if (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.length < 2) return; // one value: the browser's own paste
    e.preventDefault();
    var f = e.target.getAttribute('data-f'), list = colInputs(f), at = list.indexOf(e.target), ops = [], pids = [];
    lines.slice(0, 300).forEach(function (ln, k) { var inp = list[at + k]; if (!inp) return; var pid = inp.closest('tr').getAttribute('data-pid'); ops.push({ op: 'set', pid: pid, field: f, value: ln.split('\t')[0] }); pids.push(pid); });
    post(ops).then(function (j) {
      (j.results || []).forEach(function (r, k) { if (r && r.item) { var it = find(pids[k]); if (it) { S.undo.push({ pid: it.pid, field: f, value: it[f] }); Object.assign(it, r.item); var tr = document.querySelector('tr[data-pid="' + CSS.escape(it.pid) + '"]'); if (tr) setRow(tr, it, true); } } });
      paintBar();
    });
  }
  function rowEl(it) {
    var tds = [el('td', { class: 'mark' })];
    COLS.forEach(function (c) {
      var inp = el('input', { 'data-f': c[0], 'aria-label': c[1], value: shown(c[0], it[c[0]]), placeholder: c[0] === 'rate' ? 'Not available' : c[0] === 'rate_fr' ? '—' : null, inputmode: isRate(c[0]) || c[0] === 'min_qty' ? 'decimal' : null, autocomplete: 'off',
        class: (c[0] === 'product' ? (it.pack ? 'sub' : 'name') : '') + (isRate(c[0]) || c[0] === 'min_qty' || c[0] === 'spec' ? ' num' : '') + (c[0] === 'rate' ? ' rate' : '') });
      inp.addEventListener('change', function () { commit(it.pid, c[0], plain(c[0], inp.value)); });
      inp.addEventListener('keydown', onKey); inp.addEventListener('paste', onPaste);
      inp.addEventListener('focus', function () { var cur = find(it.pid) || it; if (isRate(c[0])) inp.value = cur[c[0]] == null ? '' : cur[c[0]]; inp.select(); });
      if (isRate(c[0])) inp.addEventListener('blur', function () { var cur = find(it.pid) || it; if (plain(c[0], inp.value) === String(cur[c[0]] == null ? '' : cur[c[0]])) inp.value = shown(c[0], cur[c[0]]); });
      tds.push(el('td', {}, [inp]));
    });
    tds.push(el('td', { class: 'calc' }));
    var g = el('input', { 'data-f': 'gst', 'aria-label': 'GST %', value: it.gst || '', class: 'num', inputmode: 'decimal', autocomplete: 'off' });
    g.addEventListener('change', function () { commit(it.pid, 'gst', g.value); }); g.addEventListener('keydown', onKey); g.addEventListener('paste', onPaste); g.addEventListener('focus', function () { g.select(); });
    tds.push(el('td', {}, [g]));
    tds.push(el('td', { class: 'qty' }));
    var sw = el('button', { type: 'button', class: 'sw', on: { click: function () { var st = S.stock[it.pid]; if (!st || st.manual) commit(it.pid, 'in_stock', it.in_stock ? 0 : 1); } } }, [el('span')]);
    var rule = el('button', { type: 'button', class: 'rule', on: { click: function () {
      var st = S.stock[it.pid]; if (!st) return; var to = st.manual ? 0 : 1;
      say('Saving…');
      fetch('/prices/stock/rule', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csrf: S.csrf, pid: it.pid, manual: to }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j.ok) return say(j.error || 'Could not save.', true);
          st.manual = to; say(to ? 'Saved. You now decide In stock for this product.' : 'Saved. In stock follows the stock count again.');
          var row = document.querySelector('tr[data-pid="' + CSS.escape(it.pid) + '"]'); if (row) setRow(row, find(it.pid) || it);
        }).catch(function () { say('No connection. The change was not saved.', true); });
    } } });
    tds.push(el('td', { class: 'stk' }, [sw, rule]));
    var more = el('td', { class: 'acts' }, [
      el('button', { type: 'button', title: 'Move this line up', 'aria-label': 'Move ' + it.product + ' up', on: { click: function () { moveItem(it.pid, -1); } } }, ['\u25B2']),
      el('button', { type: 'button', title: 'Move this line down', 'aria-label': 'Move ' + it.product + ' down', on: { click: function () { moveItem(it.pid, 1); } } }, ['\u25BC']),
      it.pack || /wp/i.test(it.rate_basis || '') ? null : el('button', { type: 'button', title: 'Add a loose (per piece / per metre) rate under this product', 'aria-label': 'Add a loose rate under ' + it.product, on: { click: function () { addItem(it.category, it.pid, 'loose'); } } }, ['+ loose']),
      it.pack ? null : el('button', { type: 'button', title: 'Add a pallet / pack rate under this product', 'aria-label': 'Add a pack rate under ' + it.product, on: { click: function () { addItem(it.category, it.pid, true); } } }, ['+ pack']),
      el('button', { type: 'button', class: 'del', title: 'Remove this line', 'aria-label': 'Remove ' + it.product, on: { click: function () { if (window.confirm('Remove "' + it.product + (it.brand ? ' · ' + it.brand : '') + '" from the price list?\n\nPartners keep seeing it until you publish.')) removeItem(it.pid); } } }, ['Remove'])]);
    tds.push(more);
    var tr = el('tr', { 'data-pid': it.pid }, tds);
    setRow(tr, it);
    return tr;
  }
  function addItem(category, after, pack) {
    post([{ op: 'add', category: category, after: after || '', pack: pack === 'loose' ? 'loose' : !!pack }]).then(function (j) {
      var r = j.results && j.results[0]; if (!j.ok || !r || !r.item) return;
      var at = after ? S.items.indexOf(find(after)) + 1 : (function () { var last = -1; S.items.forEach(function (x, i) { if (x.category === category) last = i; }); return last < 0 ? S.items.length : last + 1; })();
      S.items.splice(at, 0, r.item); S.q = ''; S.only = ''; var q = document.getElementById('pq'); if (q) q.value = '';
      render();
      var inp = document.querySelector('tr[data-pid="' + CSS.escape(r.item.pid) + '"] input[data-f="' + (pack === 'loose' ? 'rate' : pack ? 'min_qty' : 'product') + '"]'); if (inp) { inp.focus(); inp.select(); }
    });
  }
  function moveItem(pid, dir) {
    post([{ op: 'move', pid: pid, dir: dir }]).then(function (j) {
      var r = j.results && j.results[0]; if (!j.ok || !r || !r.moved) return;
      var i = S.items.indexOf(find(pid)), k = S.items.indexOf(find(r.swapped)); if (i < 0 || k < 0) return;
      var t = S.items[i]; S.items[i] = S.items[k]; S.items[k] = t; render();
      var b = document.querySelector('tr[data-pid="' + CSS.escape(pid) + '"] td.acts button'); if (b) (dir < 0 ? b : b.nextSibling).focus();
    });
  }
  function removeItem(pid) { post([{ op: 'del', pid: pid }]).then(function (j) { if (!j.ok) return; S.items = S.items.filter(function (x) { return x.pid !== pid; }); render(); }); }
  // the name turns into a box: Enter or Save keeps it, Esc leaves it as it was
  function renameCat(c, btn) {
    var row = btn.parentNode, name = row.querySelector('b'), busy = false;
    var inp = el('input', { type: 'text', value: c.name, maxlength: '120', 'aria-label': 'New name for ' + c.name, class: 'catname' });
    function back() { render(); var b = document.querySelector('button[data-cat="' + CSS.escape(c.name) + '"]'); if (b) b.focus(); }
    function save() {
      var to = inp.value.trim(); if (busy) return; if (!to || to === c.name) return back();
      busy = true;
      post([{ op: 'catname', name: c.name, to: to }]).then(function (j) {
        busy = false; var r = j.results && j.results[0]; if (!j.ok || !r || !r.category) { inp.focus(); return; }
        S.items.forEach(function (i) { if (i.category === c.name) i.category = r.category.name; });
        c.name = r.category.name; back(); say('Saved. Partners see the new name after you publish.');
      });
    }
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); back(); } });
    row.replaceChild(inp, name);
    row.insertBefore(el('button', { type: 'button', on: { click: back } }, ['Cancel']), btn.nextSibling);
    row.replaceChild(el('button', { type: 'button', on: { click: save } }, ['Save']), btn);
    inp.focus(); inp.select();
  }
  function render() {
    var body = el('tbody'), jump = document.getElementById('jump'); jump.textContent = '';
    S.cats.forEach(function (c, ci) {
      var rows = S.items.filter(function (i) { return i.category === c.name; }), shown = rows.filter(visible);
      if ((S.q || S.only) && !shown.length) return;
      jump.appendChild(el('a', { href: '#cat' + ci, text: c.name }));
      body.appendChild(el('tr', { class: 'cat', id: 'cat' + ci }, [el('td', { colspan: '13' }, [el('div', {}, [
        el('b', { text: c.name }), el('button', { type: 'button', 'data-cat': c.name, title: 'Change the name of this category', 'aria-label': 'Rename ' + c.name, on: { click: function (e) { renameCat(c, e.currentTarget); } } }, ['Rename']), el('span', { text: rows.length + (rows.length === 1 ? ' product' : ' products') + ' · GST ' + (c.gst || '—') + '% · rate ' + String(c.rate_basis || 'per unit').toLowerCase() }),
        el('button', { type: 'button', on: { click: function () { addItem(c.name, '', false); } } }, ['+ Add product'])])])]));
      shown.forEach(function (it) { body.appendChild(rowEl(it)); });
    });
    if (!body.children.length) body.appendChild(el('tr', {}, [el('td', { colspan: '13', class: 'none', text: 'No product matches.' })]));
    function th(key, text, right) { return el('th', { style: right ? 'text-align:right' : null }, [text || '', key === 'mark' ? null : grip(key, text || 'the buttons')]); }
    var head = el('thead', {}, [el('tr', {}, [th('mark')].concat(COLS.map(function (c) { return th(c[0], c[1], /rate|min_qty|spec/.test(c[0])); }),
      [th('calc', 'Works out to', true), th('gst', 'GST %', true), th('qty', 'Stock', true), th('stock', 'In stock'), th('acts')]))]);
    var t = el('table', {}, [el('colgroup', {}, WKEYS.map(function () { return el('col'); })), head, body]);
    applyWidths(t);
    root.textContent = ''; root.appendChild(t); paintBar();
  }
  function wire() {
    var rb = document.getElementById('colreset');
    if (rb) rb.addEventListener('click', function () { try { window.localStorage.removeItem(WKEY); } catch (er) { /* ignore */ } applyWidths(); });
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { applyWidths(); }, 150); });
    var q = document.getElementById('pq'), timer;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { S.q = q.value.trim().toLowerCase(); render(); }, 180); });
    [['onlychanged', 'changed'], ['onlynorate', 'norate']].forEach(function (p) {
      var b = document.getElementById(p[0]);
      b.addEventListener('click', function () { S.only = S.only === p[1] ? '' : p[1]; document.getElementById('onlychanged').setAttribute('aria-pressed', S.only === 'changed'); document.getElementById('onlynorate').setAttribute('aria-pressed', S.only === 'norate'); render(); });
    });
  }
  say('Loading…');
  fetch('/prices/data', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
    S.items = d.items; S.cats = d.cats; S.stock = d.stock || {}; S.csrf = d.csrf; S.pub = {}; (d.pub || []).forEach(function (x) { S.pub[x.pid] = x; });
    wire(); render(); say('All changes saved');
  }).catch(function () { say('Could not load the price list. Refresh the page.', true); });
})();
