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
  var kind = $('p_kind').value;
  function listRate(p, k) { return k === 'Franchisee' && p.fr ? p.fr : p.rate; }
  // the list's rates are without GST; on a form with GST-inclusive rates they are shown with GST added
  function withGst(r, g) { return Math.round(r * (1 + g / 100) * 100) / 100; }
  function note() {
    var missing = [];
    if (kind === 'Franchisee') rows.querySelectorAll('input[name$="_desc"]').forEach(function (i) { var p = prod[i.value.trim().toLowerCase()]; if (p && !p.fr) missing.push(p.desc); });
    document.getElementById('acc-ratenote').textContent = kind !== 'Franchisee' ? '' : 'Franchisee rates are used.' + (missing.length ? ' No franchisee rate in the price list, so the B2B rate is used for: ' + missing.join(', ') + '.' : '');
  }
  // when the party type changes, rows still at the list's rate move to the new one; a rate typed by hand stays
  function setKind(k) {
    var was = kind; kind = k; $('p_kind').value = k;
    if (was !== k) rows.querySelectorAll('tr').forEach(function (tr) {
      var f = function (n) { return tr.querySelector('[name$="_' + n + '"]'); };
      var p = prod[f('desc').value.trim().toLowerCase()]; if (!p) return;
      var old = listRate(p, was), now = listRate(p, k), g = Number(f('gst').value) || 0, r = num(f('rate').value);
      if (r === old) f('rate').value = now; else if (r === withGst(old, g)) f('rate').value = withGst(now, g);
    });
    note(); calc();
  }
  function fillParty() {
    var p = byName[String($('p_name').value || '').trim().toLowerCase()];
    if (!p) { $('party_id').value = ''; return; }
    $('party_id').value = p.id;
    ['gstin', 'mobile', 'email', 'address', 'place', 'pincode'].forEach(function (k) { $('p_' + k).value = p[k] || ''; });
    if (p.state) $('p_state').value = p.state;
    setKind(p.kind || 'Customer');
    var b = form.querySelector('input[name="btype"][value="' + (p.gstin ? 'B2B' : 'B2C') + '"]'); if (b) { b.checked = true; }
    var inc = form.querySelector('input[name="inclusive"][value="' + (p.gstin ? '0' : '1') + '"]'); if (inc && !form.dataset.touched) inc.checked = true;
    calc();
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
  form.addEventListener('input', calc);
  form.addEventListener('change', function (e) { if (e.target.name === 'p_name') fillParty(); else if (e.target.name === 'p_kind') setKind(e.target.value); else calc(); });
  form.querySelectorAll('input[name="btype"]').forEach(function (r) {
    r.addEventListener('change', function () { var inc = form.querySelector('input[name="inclusive"][value="' + (r.value === 'B2C' ? '1' : '0') + '"]'); if (inc && !form.dataset.touched) inc.checked = true; calc(); });
  });
  form.querySelectorAll('input[name="inclusive"]').forEach(function (r) { r.addEventListener('change', function () { form.dataset.touched = '1'; }); });
  note(); calc();
})();
