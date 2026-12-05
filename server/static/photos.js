// Product photos page: pick a picture, it is made smaller in the browser and sent; or remove one.
(function () {
  'use strict';
  var csrf = document.getElementById('pcsrf').value, msg = document.getElementById('pmsg');
  function say(t) { msg.textContent = t || ''; msg.hidden = !t; if (t) msg.scrollIntoView({ block: 'nearest' }); }
  function send(card, body) {
    card.classList.add('busy'); say('');
    body.csrf = csrf; body.id = card.getAttribute('data-pid'); body.category = card.getAttribute('data-category'); body.product = card.getAttribute('data-product'); body.brand = card.getAttribute('data-brand');
    return fetch('/prices/photos/set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.ok) { card.classList.remove('busy'); say(j.error || 'Could not save the photo.'); return; } window.location.reload(); })
      .catch(function () { card.classList.remove('busy'); say('Could not reach the server. Check the internet and try again.'); });
  }
  function small(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 1200 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('bad')); };
      img.src = url;
    });
  }
  document.addEventListener('change', function (e) {
    var inp = e.target; if (!inp.matches || !inp.matches('.ph input[type=file]') || !inp.files || !inp.files[0]) return;
    var card = inp.closest('.ph');
    small(inp.files[0]).then(function (b64) { return send(card, { image: b64 }); }, function () { say('That file is not a photo this browser can read. Choose a JPG or PNG.'); });
  });
  document.addEventListener('click', function (e) {
    var b = e.target; if (!b.matches || !b.matches('.ph .rm')) return;
    var card = b.closest('.ph');
    if (window.confirm('Delete the photo of "' + card.getAttribute('data-product') + '"? The app will show the category icon.')) send(card, {});
  });
})();
