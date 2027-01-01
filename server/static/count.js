// Stock count: keeps what is typed in this browser until the count is submitted, finds a product, shows how many are counted. The page works without it.
(function () {
  'use strict';
  var f = document.getElementById('countf'), find = document.getElementById('cfind'), done = document.getElementById('cdone'), key = f.getAttribute('data-keep');
  var qs = Array.prototype.slice.call(f.querySelectorAll('input.q')), rows = Array.prototype.slice.call(f.querySelectorAll('tr[data-t]')), heads = Array.prototype.slice.call(f.querySelectorAll('tr.catr'));
  var idOf = function (q) { return f.elements['p_' + q.name.slice(2)].value; }, noteOf = function (q) { return f.elements['n_' + q.name.slice(2)]; };
  if (f.getAttribute('data-fresh')) try {
    var had = JSON.parse(localStorage.getItem(key) || '{}');
    qs.forEach(function (q) { var v = had[idOf(q)]; if (v) { q.value = v[0]; noteOf(q).value = v[1]; } });
  } catch (_) { /* nothing kept */ }
  function keep() {
    var o = {}, n = 0;
    qs.forEach(function (q) { var t = noteOf(q).value; if (q.value.trim()) n++; if (q.value.trim() || t) o[idOf(q)] = [q.value, t]; });
    done.textContent = n + ' of ' + qs.length + ' counted';
    try { localStorage.setItem(key, JSON.stringify(o)); Object.keys(localStorage).forEach(function (k) { if (k.indexOf('count-') === 0 && Date.now() - Number(k.slice(6)) > 864e5) localStorage.removeItem(k); }); } catch (_) { /* no room */ }
  }
  f.addEventListener('input', keep); keep();
  f.addEventListener('keydown', function (e) { // Enter goes to the next product, and does not send the form
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return; e.preventDefault();
    var seen = qs.filter(function (q) { return q.offsetParent; }), i = seen.indexOf(e.target); if (i >= 0 && seen[i + 1]) { seen[i + 1].focus(); seen[i + 1].select(); }
  });
  find.hidden = false;
  find.addEventListener('input', function () {
    var w = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    rows.forEach(function (r) { var t = r.getAttribute('data-t'); r.hidden = !w.every(function (x) { return t.indexOf(x) >= 0; }); });
    heads.forEach(function (h) { var r = h.nextElementSibling, any = false; while (r && !r.classList.contains('catr')) { if (!r.hidden) any = true; r = r.nextElementSibling; } h.hidden = !any; });
  });
})();
