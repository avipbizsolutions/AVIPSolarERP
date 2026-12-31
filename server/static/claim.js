// New claim: the bill photos are made smaller in the browser before they are sent, and shown. Without this script the form still works.
(function () {
  'use strict';
  var inp = document.getElementById('e_bill'), box = document.getElementById('shots'), form = document.getElementById('claimf'), busy = null, sent = false;
  function small(file) {
    if (!window.createImageBitmap || file.size < 400 * 1024) return Promise.resolve(file);
    return createImageBitmap(file).then(function (img) {
      var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return new Promise(function (ok) { c.toBlob(function (b) { ok(b && b.size < file.size ? new File([b], 'bill.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', 0.82); });
    }).catch(function () { return file; });
  }
  inp.addEventListener('change', function () {
    busy = Promise.all(Array.prototype.slice.call(inp.files, 0, 5).map(small)).then(function (list) {
      try { var dt = new DataTransfer(); list.forEach(function (f) { dt.items.add(f); }); inp.files = dt.files; } catch (_) { /* an old browser sends them as they are */ }
      box.textContent = '';
      list.forEach(function (f) { var i = new Image(); i.alt = 'Bill photo'; i.src = URL.createObjectURL(f); box.appendChild(i); });
      busy = null;
    });
  });
  form.addEventListener('submit', function (e) {
    if (sent) { e.preventDefault(); return; }
    if (busy) { e.preventDefault(); busy.then(function () { form.requestSubmit(); }); return; }
    sent = true; var b = form.querySelector('.go button'); b.textContent = 'Sending…'; b.style.opacity = '.7';
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) window.location.reload(); });
})();
