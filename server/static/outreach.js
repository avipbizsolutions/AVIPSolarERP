// Outreach, Vendors: tick all on the page, how many are ticked, and a chosen file put into the paste box. The page works without it.
(function () {
  'use strict';
  var give = document.getElementById('give'), file = document.getElementById('vfile');
  if (give && document.getElementById('allv')) {
    var boxes = Array.prototype.slice.call(give.querySelectorAll('input[name=v]')), page = document.getElementById('allp'), all = document.getElementById('allv'), says = document.getElementById('picked'), was = says.textContent;
    page.hidden = false;
    var show = function () { var n = boxes.filter(function (b) { return b.checked; }).length; page.checked = n === boxes.length; page.indeterminate = n > 0 && n < boxes.length; says.textContent = all.checked ? was + ' selected' : n ? n + (n === 1 ? ' vendor selected' : ' vendors selected') : was; };
    page.addEventListener('change', function () { boxes.forEach(function (b) { b.checked = page.checked; }); show(); });
    all.addEventListener('change', show); boxes.forEach(function (b) { b.addEventListener('change', show); }); show();
  }
  if (file) file.addEventListener('change', function () { var f = file.files[0]; if (!f) return; var r = new FileReader(); r.onload = function () { document.getElementById('vtext').value = String(r.result); }; r.readAsText(f); });
})();
