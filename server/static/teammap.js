// Team map: each field person's last recorded position, their day's trail on click, refreshed every minute for today.
(function () {
  'use strict';
  var L = window.L, $ = function (id) { return document.getElementById(id); };
  var map = L.map('tmap', { zoomControl: true }).setView([25.6, 85.1], 9); // Patna
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  var marks = L.layerGroup().addTo(map), trail = L.layerGroup().addTo(map);
  var data = null, chosen = '', fitted = false, timer = null;

  function age(ms) { return ms < 15 * 60000 ? 'g' : ms < 60 * 60000 ? 'a' : 'o'; }
  function hm(t) { var d = new Date(t); var h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + (h < 12 ? ' AM' : ' PM'); }
  function ago(ms) { var m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago'; }
  function km(pts) { var t = 0; for (var i = 1; i < pts.length; i++) t += map.distance([pts[i - 1][0], pts[i - 1][1]], [pts[i][0], pts[i][1]]); return Math.round(t / 100) / 10; }
  function short(n) { var p = String(n || '').trim().split(/\s+/); return p[0] + (p[1] ? ' ' + p[1].charAt(0) + '.' : ''); }
  function el(tag, attrs, kids) { var e = document.createElement(tag); for (var k in attrs || {}) { if (k === 'on') e.addEventListener('click', attrs.on); else e.setAttribute(k, attrs[k]); } (kids || []).forEach(function (c) { e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }

  function people() {
    var byMob = {}, list = [];
    (data.routes || []).forEach(function (r) { byMob[r.mobile] = r; });
    (data.people || []).forEach(function (p) { if (p.mobile && !byMob[p.mobile]) list.push({ name: p.name, mobile: p.mobile, points: [] }); });
    return (data.routes || []).slice().sort(function (a, b) { return b.points[b.points.length - 1][2] - a.points[a.points.length - 1][2]; }).concat(list.sort(function (a, b) { return a.name.localeCompare(b.name); }));
  }

  function showTrail(r) {
    trail.clearLayers();
    if (!r || !r.points.length) return;
    var ll = r.points.map(function (p) { return [p[0], p[1]]; });
    L.polyline(ll, { color: '#1f5fbf', weight: 4, opacity: 0.75 }).addTo(trail);
    L.circleMarker(ll[0], { radius: 6, color: '#1f5fbf', fillColor: '#fff', fillOpacity: 1, weight: 3 }).bindTooltip('Start ' + hm(r.points[0][2])).addTo(trail);
    // every hour, a small mark with the time
    var lastH = -1;
    r.points.forEach(function (p) { var h = new Date(p[2]).getHours(); if (h !== lastH) { lastH = h; L.circleMarker([p[0], p[1]], { radius: 3, color: '#1f5fbf', weight: 2 }).bindTooltip(hm(p[2])).addTo(trail); } });
    map.fitBounds(L.latLngBounds(ll).pad(0.15));
  }

  function render() {
    var live = data.date === data.today, list = people(), box = $('tlist');
    marks.clearLayers(); box.textContent = '';
    var bounds = [];
    list.forEach(function (r) {
      var has = r.points.length, last = has ? r.points[r.points.length - 1] : null;
      var cls = has ? (live ? age(data.now - last[2]) : 'o') : 'n';
      var sub = has ? (live ? 'Seen ' + ago(data.now - last[2]) + ' (' + hm(last[2]) + ')' : 'Last ' + hm(last[2])) + ' · ' + hm(r.points[0][2]) + ' start · ' + km(r.points) + ' km' : 'No location ' + (live ? 'today' : 'that day');
      var b = el('button', { type: 'button', class: 'tp' + (chosen === r.mobile ? ' on' : ''), on: function () { if (!has) return; chosen = chosen === r.mobile ? '' : r.mobile; render(); if (!chosen) trail.clearLayers(); } },
        [el('span', { class: 'dot ' + cls }), el('span', {}, [el('b', {}, [r.name || r.mobile]), el('br'), el('span', { class: 'mut', style: 'font-size:13px' }, [sub])])]);
      if (!has) b.disabled = true;
      box.appendChild(b);
      if (!has) return;
      bounds.push([last[0], last[1]]);
      L.marker([last[0], last[1]], { icon: L.divIcon({ className: '', html: '<span class="tmk ' + cls + '"></span>', iconSize: null, iconAnchor: [14, 10] }), keyboard: false })
        .on('add', function (e) { var s = e.target.getElement().querySelector('.tmk'); if (s) s.textContent = short(r.name); })
        .bindTooltip((r.name || '') + ' · ' + hm(last[2])).on('click', function () { chosen = r.mobile; render(); }).addTo(marks);
    });
    var c = list.filter(function (r) { return r.mobile === chosen; })[0];
    if (c) showTrail(c); else { trail.clearLayers(); if (!fitted && bounds.length) { map.fitBounds(L.latLngBounds(bounds).pad(0.2), { maxZoom: 14 }); fitted = true; } }
    var on = (data.routes || []).length;
    $('tinfo').textContent = (on ? on + ' with a location' : 'No locations') + (live ? ' · updated ' + hm(data.now) : '') + (data.recording ? '' : ' · Route recording is turned off in Settings');
  }

  function load() {
    var day = $('tday').value;
    fetch('/sales/map/data?date=' + encodeURIComponent(day), { credentials: 'same-origin' })
      .then(function (r) { if (r.status === 403 || r.redirected) throw new Error('login'); return r.json(); })
      .then(function (j) {
        if (!j.ok) { $('terr').textContent = j.error || 'Could not load.'; $('terr').hidden = false; return; }
        $('terr').hidden = true; data = j; render();
      })
      .catch(function (e) { $('terr').textContent = e.message === 'login' ? 'Your login has ended. Refresh the page.' : 'Could not reach the server. It will try again in a minute.'; $('terr').hidden = false; });
    clearTimeout(timer);
    timer = setTimeout(function () { if ($('tday').value === (data && data.today)) load(); }, 60000);
  }
  $('tday').addEventListener('change', function () { chosen = ''; fitted = false; load(); });
  load();
})();
