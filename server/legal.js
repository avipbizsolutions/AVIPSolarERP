'use strict';
// Public pages Google Play asks for: the privacy policy and the "delete my account" page of each app
// listed on the Play Store. Plain files in static/legal, with the stylesheet put inline (the site's
// Content-Security-Policy allows inline styles only).
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'static', 'legal');
const PAGES = {
  '/legal/avip-solar/privacy': 'avip-solar-privacy.html',
  '/legal/avip-solar/delete-account': 'avip-solar-delete-account.html',
  '/legal/solar-circle/privacy': 'solar-circle-privacy.html',
  '/legal/solar-circle/delete-account': 'solar-circle-delete-account.html',
  '/legal/solarsite-pro/privacy': 'solarsite-pro-privacy.html',
};

/** The page for this path, or null. */
function page(p) {
  const f = PAGES[p.replace(/\/+$/, '')];
  if (!f) return null;
  const css = fs.readFileSync(path.join(DIR, 'style.css'), 'utf8');
  return fs.readFileSync(path.join(DIR, f), 'utf8').replace('<!--STYLE-->', '<style>\n' + css + '</style>');
}

module.exports = { page, PAGES };
