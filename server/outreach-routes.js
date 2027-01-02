'use strict';
// Addresses of B2B > Outreach. Founders only: who has which vendor, the daily targets, and the report.
const fs = require('fs'), path = require('path'), B = require('./b2b'), O = require('./outreach'), V = require('./outreach-views');
const MINE = ['/b2b/outreach', '/b2b/outreach/report.csv', '/b2b/outreach/vendors', '/b2b/outreach/vendors.js', '/b2b/outreach/team'], SIZE = 100;
const CSP = "default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const txt = (x, n) => String(x === null || x === undefined ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n || 60), many = (k, w) => `${k.toLocaleString('en-IN')} ${w}${k === 1 ? '' : 's'}`;

async function handle({ req, res, p, q, user, send, go, raw, sameSite, v, gas }) {
  if (!B.rights((user.circle || {}).role).outreach) return send(res, 403, 'Only founders can open this page.', 'text/plain; charset=utf-8');
  if (p === '/b2b/outreach/vendors.js') return send(res, 200, fs.readFileSync(path.join(__dirname, 'static', 'outreach.js')), 'text/javascript; charset=utf-8');
  const show = (title, body, code, extra) => send(res, code || 200, v.layout({ tab: p, title, body, user, quiet: true, connected: true, sync: null, live: true }), 'text/html; charset=utf-8', extra);
  const post = req.method === 'POST', stop = (t, code) => show('Outreach', `<h1>Outreach</h1><div class="note bad">${t}</div><p><a class="btn o" href="${p}">Go back</a></p>`, code || 409);
  if (req.method !== 'GET' && !(post && (p === '/b2b/outreach/vendors' || p === '/b2b/outreach/team'))) return stop('This page cannot be saved.', 405);
  let f = new URLSearchParams();
  if (post) {
    try { f = new URLSearchParams(await raw(req, 3000000)); } catch (_) { return stop('This form is too large.', 413); }
    if (!sameSite(req) || !f.get('csrf') || f.get('csrf') !== user.csrf) return stop('This page was open from an earlier login. Nothing was saved. Open it again.', 403);
  }
  const what = f.get('what'), log = (...a) => console.log(new Date().toISOString(), 'outreach', ...a, 'by', user.name), why = (e) => String(e.message || e).slice(0, 240);

  if (p === '/b2b/outreach' || p === '/b2b/outreach/report.csv') {
    const r = await O.report(O.PERIODS[q.period] ? q.period : 'today');
    if (p.endsWith('.csv')) return send(res, 200, O.csv(r), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="AVIP-Outreach-${r.from}${r.to === r.from ? '' : '-to-' + r.to}.csv"` });
    return show('Outreach', V.reportPage({ r, empty: !(await O.vendors({}, 1, 1)).total, team: (await O.team()).length }));
  }

  if (p === '/b2b/outreach/vendors') {
    const filters = (get) => ({ district: txt(get('district')), inst: txt(get('inst'), 10), status: txt(get('status'), 20), owner: txt(get('owner'), 10), q: txt(get('q')) });
    const page = async (o, code, fl) => {
      const fs1 = fl || filters((k) => q[k]), size = SIZE; let at = Math.max(1, Math.floor(Number(q.page)) || 1), d = await O.vendors(fs1, at, size); if (!d.rows.length && at > 1) { at = 1; d = await O.vendors(fs1, 1, size); }
      return show('Outreach vendors', V.vendorsPage(Object.assign({ user, f: fs1, rows: d.rows, total: d.total, page: at, size, team: await O.team(), any: d.total || (await O.vendors({}, 1, 1)).total, loose: (await O.vendors({ owner: '-' }, 1, 1)).total, note: txt(q.note, 400) }, o)), code, { 'Content-Security-Policy': CSP });
    };
    if (!post) return page({});
    const fl = filters((k) => f.get('f_' + k)), back = (note) => go(res, '/b2b/outreach/vendors?' + new URLSearchParams(Object.entries(Object.assign({}, fl, { note })).filter(([, x]) => x)));
    try {
      const said = (r) => `${many(r.added, 'vendor')} added, ${r.updated.toLocaleString('en-IN')} brought up to date${r.skipped ? `, ${r.skipped.toLocaleString('en-IN')} left out (no valid mobile number, or the same number twice)` : ''}${r.given ? `. ${many(r.given, 'vendor')} went to the person who has the district` : ''}.`;
      if (what === 'assign' || what === 'district') {
        const to = f.get('to') === '-' ? '' : txt(f.get('to'), 10); if (!f.get('to')) throw new Error('Choose who gets them.');
        const o = what === 'district' ? { filter: { district: O.DISTRICTS.includes(f.get('district')) ? f.get('district') : '\u0000' } } : f.get('all') ? { filter: fl } : { ids: f.getAll('v').map(Number).filter((x) => x > 0) };
        const k = await O.assign(o, to), name = to ? ((await O.team()).find((t) => t.mobile === to) || {}).name : 'nobody'; log(what, k, 'vendors to', name); return back(k ? `${many(k, 'vendor')} ${to ? 'given to ' + name : 'taken back'}.` : 'Nothing to change: they were already there.');
      }
      if (what === 'divide') { const r = await O.divide(); log('divided'); return back('Divided: ' + r.map((x) => `${x.name} got ${x.got}, has ${x.has} now`).join('; ') + '.'); }
      if (what === 'import') { const r = await O.bringIn(O.fromSheet(f.get('sheet') || ''), 'Vendor sheet'); log('import', JSON.stringify(r)); return back(said(r)); }
      if (what === 'parties') { const r = await O.bringParties(); log('parties', JSON.stringify(r)); return back(said(r)); }
      return stop('This form cannot be read.', 400);
    } catch (e) { return page({ error: why(e), note: '' }, 409, fl); }
  }

  // ---- team and targets
  const roster = async () => { const r = await gas.expense.admin({ type: 'roster', app: 'circle' }); if (!r || !r.ok) throw new Error('The list of users could not be read. Try again in a minute.'); return r.people.filter((x) => O.SELLERS.includes(x.role) && O.ten(x.mobile)).map((x) => ({ name: txt(x.name, 120), role: x.role, mobile: O.ten(x.mobile) })); };
  const page = async (o, code) => { const team = await O.team(); let others = [], e = ''; try { others = (await roster()).filter((x) => !team.some((t) => t.mobile === x.mobile)); } catch (x) { e = why(x); } return show('Outreach team', V.teamPage(Object.assign({ user, team, others, days: await O.workDays(), auto: await O.autoOn(), note: txt(q.note, 300), unread: e }, o)), code); };
  if (!post) return page({});
  const back = (note) => go(res, '/b2b/outreach/team?note=' + encodeURIComponent(note)), who = txt(f.get('who'), 10);
  try {
    if (what === 'add') { const x = (await roster()).find((r) => r.mobile === who); if (!x) throw new Error('Choose a person.'); await O.addMember(x); log('team +', x.name); return back(`${x.name} is on the team. Set the targets, then assign the vendors.`); }
    if (what === 'drop') { const k = await O.dropMember(who); log('team -', who.slice(-4)); return back(`Taken off the team. ${many(k, 'vendor')} ${k === 1 ? 'waits' : 'wait'} under "Not assigned".`); }
    if (what === 'save') {
      const rows = (await O.team()).filter((t) => f.has('calls_' + t.mobile)).map((t) => ({ mobile: t.mobile, calls: f.get('calls_' + t.mobile), wa: f.get('wa_' + t.mobile), fresh: f.get('fresh_' + t.mobile), districts: f.getAll('d_' + t.mobile) }));
      await O.saveTeam(rows, f.getAll('day').filter((x) => /^[0-6]$/.test(x)), f.get('auto') === '1'); log('targets saved'); return back('Saved. The app shows the new targets at the next refresh.');
    }
    return stop('This form cannot be read.', 400);
  } catch (e) { return page({ error: why(e), note: '' }, 409); }
}
module.exports = { MINE, handle };
