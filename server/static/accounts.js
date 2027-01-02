'use strict';
// Quotation / tax invoice form: add and remove item rows, fill a party's or a product's details when picked from the list,
// and show the GST and the total as you type. The server works everything out again when the form is saved.
(function () {
  var form = document.getElementById('acc-doc'); if (!form) return;
  var data = JSON.parse(document.getElementById('acc-data').textContent);
  var rows = document.getElementById('acc-rows'), tot = document.getElementById('acc-tot');
  var $ = function (n) { return form.elements[n]; };
  var num = function (v) { var s = String(v || '').replace(/[₹,\s]/g, ''); return s === '' ? 0 : Number(s) || 0; };
  var fmt = function (p) { return '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var byName = {}; data.parties.forEach(function (p) { byName[p.name.toLowerCase()] = p; });
  var prod = {}; data.products.forEach(function (p) { prod[p.desc.toLowerCase()] = p; });

  function renumber() {
    var trs = rows.querySelectorAll('tr');
    trs.forEach(function (tr, i) { tr.querySelectorAll('input,select').forEach(function (el) { el.name = el.name.replace(/^l\d+_/, 'l' + i + '_'); }); });
    $('n').value = trs.length;
  }
  function radio(n) { var r = form.querySelector('input[name="' + n + '"]:checked'); return r ? r.value : ''; }
  function calc() {
    var gstin = String($('p_gstin').value || '').trim().toUpperCase();
    var pos = gstin.length >= 2 && /^\d\d/.test(gstin) ? gstin.slice(0, 2) : $('p_state').value;
    var intra = pos === data.home, incl = radio('inclusive') === '1';
    var taxable = 0, tax = 0;
    rows.querySelectorAll('tr').forEach(function (tr) {
      var f = function (k) { return tr.querySelector('[name$="_' + k + '"]'); };
      var q = num(f('qty').value), r = num(f('rate').value), d = num(f('disc').value), g = Number(f('gst').value);
      var gross = Math.round(q * r * 100 * (1 - d / 100)), tv, t;
      if (incl) { tv = Math.round(gross / (1 + g / 100)); t = gross - tv; if (intra && t % 2) { tv += 1; t -= 1; } }
      else { tv = gross; t = intra ? 2 * Math.round(tv * g / 200) : Math.round(tv * g / 100); }
      taxable += tv; tax += t;
      tr.querySelector('.acc-amt').textContent = gross ? fmt(tv + t) : '';
    });
    var sum = taxable + tax, total = data.roundOff ? Math.round(sum / 100) * 100 : sum;
    var h = '<span>Taxable value</span><b>' + fmt(taxable) + '</b>';
    h += intra ? '<span>CGST</span><b>' + fmt(tax / 2) + '</b><span>SGST</span><b>' + fmt(tax / 2) + '</b>' : '<span>IGST</span><b>' + fmt(tax) + '</b>';
    if (total !== sum) h += '<span>Round off</span><b>' + fmt(total - sum) + '</b>';
    h += '<span><b>Total</b></span><b style="font-size:19px">' + fmt(total) + '</b>';
    tot.innerHTML = h;
  }
  // the price list's rate for this party: a franchisee gets the franchisee rate, or the B2B rate where none is typed
  var kind = $('p_kind').value, incl = radio('inclusive') === '1', picked = data.parties.find(function (p) { return String(p.id) === $('party_id').value; }) || null;
  function listRate(p, k) { return k === 'Franchisee' && p.fr ? p.fr : p.rate; }
  // the list's rates are without GST; on a form with GST-inclusive rates they are shown with GST added
  function withGst(r, g) { return Math.round(r * (1 + g / 100) * 100) / 100; }
  function note() {
    var missing = [];
    if (kind === 'Franchisee') rows.querySelectorAll('input[name$="_desc"]').forEach(function (i) { var p = prod[i.value.trim().toLowerCase()]; if (p && !p.fr) missing.push(p.desc); });
    document.getElementById('acc-ratenote').textContent = (kind === 'Franchisee' ? 'Franchisee rates are used.' : !picked ? '' : kind !== (picked.kind || 'Customer') ? 'B2B rates are used.' : picked.name + ' is saved as ' + kind + ', so B2B rates are used. If it is a franchisee, change the party type here; it is saved with the party.')
      + (missing.length ? ' No franchisee rate in the price list, so the B2B rate is used for: ' + missing.join(', ') + '.' : '');
  }
  // the party type or "with / without GST" changed: rows still at the list's rate move to the new one; a rate typed by hand stays
  function reprice() {
    var k = $('p_kind').value, inc = radio('inclusive') === '1';
    if (k !== kind || inc !== incl) rows.querySelectorAll('tr').forEach(function (tr) {
      var f = function (n) { return tr.querySelector('[name$="_' + n + '"]'); };
      var p = prod[f('desc').value.trim().toLowerCase()]; if (!p) return;
      var g = Number(f('gst').value) || 0, shown = function (kd, ic) { var r = listRate(p, kd); return ic ? withGst(r, g) : r; };
      if (num(f('rate').value) === shown(kind, incl)) f('rate').value = shown(k, inc);
    });
    kind = k; incl = inc; note(); calc();
  }
  function fillParty() {
    var p = byName[String($('p_name').value || '').trim().toLowerCase()], was = picked, keys = ['gstin', 'mobile', 'email', 'address', 'place', 'pincode'];
    picked = p || null;
    if (!p) { // a new name: what the party picked before had filled in goes
      $('party_id').value = '';
      if (was) { keys.forEach(function (k) { if ($('p_' + k).value === (was[k] || '')) $('p_' + k).value = ''; }); $('p_kind').value = 'Customer'; }
      reprice(); return;
    }
    $('party_id').value = p.id;
    keys.forEach(function (k) { $('p_' + k).value = p[k] || ''; });
    if (p.state) $('p_state').value = p.state;
    $('p_kind').value = p.kind || 'Customer';
    var b = form.querySelector('input[name="btype"][value="' + (p.gstin ? 'B2B' : 'B2C') + '"]'); if (b) { b.checked = true; }
    var inc = form.querySelector('input[name="inclusive"][value="' + (p.gstin ? '0' : '1') + '"]'); if (inc && !form.dataset.touched) inc.checked = true;
    reprice();
  }
  function fillProduct(e) {
    var el = e.target; if (!/_desc$/.test(el.name)) return;
    var p = prod[String(el.value || '').trim().toLowerCase()]; if (!p) return;
    var tr = el.closest('tr'), f = function (k) { return tr.querySelector('[name$="_' + k + '"]'); };
    if (p.hsn) f('hsn').value = p.hsn;
    if (p.unit) f('unit').value = p.unit;
    if (p.gst !== undefined && p.gst !== '') f('gst').value = String(Number(p.gst));
    var r = listRate(p, kind);
    if (r && !num(f('rate').value)) f('rate').value = radio('inclusive') === '1' ? withGst(r, Number(f('gst').value) || 0) : r;
    if (!num(f('qty').value)) f('qty').value = 1;
    calc();
  }
  document.getElementById('acc-add').addEventListener('click', function () {
    var last = rows.querySelector('tr:last-child'), tr = last.cloneNode(true);
    tr.querySelectorAll('input').forEach(function (i) { i.value = ''; });
    tr.querySelector('[name$="_gst"]').value = '18'; tr.querySelector('[name$="_unit"]').value = 'NOS';
    rows.appendChild(tr); renumber(); calc(); tr.querySelector('input').focus();
  });
  rows.addEventListener('click', function (e) {
    if (!e.target.classList.contains('acc-del')) return;
    var trs = rows.querySelectorAll('tr'), tr = e.target.closest('tr');
    if (trs.length > 1) tr.remove(); else tr.querySelectorAll('input').forEach(function (i) { i.value = ''; });
    renumber(); note(); calc();
  });
  rows.addEventListener('change', function (e) { fillProduct(e); note(); });
  form.addEventListener('input', function (e) { // picked from the list: fill at once, without waiting for the next field
    if (!e.inputType || e.inputType === 'insertReplacementText') { if (e.target.name === 'p_name' && byName[e.target.value.trim().toLowerCase()]) fillParty(); else if (/_desc$/.test(e.target.name)) { fillProduct(e); note(); } }
    calc();
  });
  form.addEventListener('change', function (e) { if (e.target.name === 'p_name') fillParty(); else if (e.target.name === 'p_kind') reprice(); else calc(); });
  form.querySelectorAll('input[name="btype"]').forEach(function (r) {
    r.addEventListener('change', function () { var inc = form.querySelector('input[name="inclusive"][value="' + (r.value === 'B2C' ? '1' : '0') + '"]'); if (inc && !form.dataset.touched) inc.checked = true; reprice(); });
  });
  form.querySelectorAll('input[name="inclusive"]').forEach(function (r) { r.addEventListener('change', function () { form.dataset.touched = '1'; reprice(); }); });
  note(); calc();
})();
