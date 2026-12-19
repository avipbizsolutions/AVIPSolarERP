// Users → Change / Add a person: the small phone beside the form shows the sections as they are chosen. Served from this server only.
(function () {
  'use strict';
  var box = document.getElementById('uprev'); if (!box) return;
  function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function paint() {
    var any = false;
    all('select[data-sec]').forEach(function (s) {
      var a = s.getAttribute('data-sec'), on = s.value !== '';
      if (on) any = true;
      all('[data-prev="' + a + '"],[data-prev-tab="' + a + '"]').forEach(function (e) { e.hidden = !on; });
      all('[data-prev-role="' + a + '"]').forEach(function (e) { e.textContent = s.value; });
    });
    var none = document.getElementById('uprev_none'); if (none) none.hidden = any;
    var act = document.getElementById('r_active'), off = document.getElementById('uprev_off');
    if (off) off.hidden = !(act && act.value === 'no');
    box.style.opacity = act && act.value === 'no' ? '.45' : '1';
    var nm = document.getElementById('a_name'), ds = document.getElementById('a_des');
    if (nm) document.getElementById('uprev_name').textContent = nm.value || 'New person';
    if (ds) document.getElementById('uprev_sub').textContent = ds.value;
  }
  all('select[data-sec],#r_active').forEach(function (s) { s.addEventListener('change', paint); });
  all('#a_name,#a_des').forEach(function (s) { s.addEventListener('input', paint); });
  paint();
})();
