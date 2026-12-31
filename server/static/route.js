// The road of one bike journey on a map: start (green), end (red), halts (numbers).
(function () {
  'use strict';
  var box = document.getElementById('rmap'); if (!box || !window.L) return;
  var L = window.L, d = JSON.parse(box.getAttribute('data-route')), map = L.map(box);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  var line = L.polyline(d.pts, { color: '#6b3fa0', weight: 5, opacity: 0.8, dashArray: d.pts.length === 2 ? '6 9' : null }).addTo(map);
  function end(p, c, t) { L.circleMarker(p, { radius: 9, color: '#fff', weight: 3, fillColor: c, fillOpacity: 1 }).bindTooltip(t).addTo(map); }
  d.stops.forEach(function (s, i) { L.marker(s, { icon: L.divIcon({ className: 'pinn', html: String(i + 1), iconSize: [26, 26] }) }).addTo(map); });
  end(d.pts[0], '#1b7f4b', 'Start'); end(d.pts[d.pts.length - 1], '#c62828', 'End');
  map.fitBounds(line.getBounds().pad(0.12), { maxZoom: 16 });
})();
