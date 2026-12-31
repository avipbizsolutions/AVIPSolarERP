'use strict';
// Addresses under /installation: pages to read, and one address that takes every form (POST /installation/do).
const crypto = require('crypto');
const I = require('./installation');
const V = require('./installation-views');
const WHAT = ['create', 'edit', 'materials', 'submit', 'approve', 'back', 'dispatch', 'qc', 'remove', 'restore'];
const txt = (v, n) => String(v === null || v === undefined ? '' : v).trim().slice(0, n || 60);
const wait = (ms) => new Promise((r) => setTimeout(r, ms).unref());
const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
let PATIENCE = 25000; // how long a form waits before the "still saving" page

async function handle({ req, res, p, q, user, send, go, raw, sameSite, v, ask }) {
  const role = user.install, plain = (code, t) => send(res, code, t, 'text/plain; charset=utf-8');
  if (!role) return plain(403, 'The Installation pages are for people with a role in Installation.');
  const show = (tab, title, body, code, extra) => send(res, code || 200, v.layout({ tab, title, user, body, quiet: true, connected: true, sync: null, live: true }), undefined, extra);
  const base = (more) => Object.assign({ user, role, ref: crypto.randomBytes(12).toString('hex') }, more);
  const refOr = async () => { try { return await I.ref(user); } catch (_) { return {}; } };

  const sitePage = async (id, more, code) => {
    const d = await I.sites(user), s = I.find(d, id), g = !s && user.admin ? d.gone.find((x) => I.idOf(x) === id) : null;
    if (!s && !g) return show('/installation', 'Site', V.downPage('This site is not in your list. It may have been deleted, or closed more than 60 days ago.'), 404);
    return show('/installation/site', s ? s['Customer Name'] : 'Deleted site', V.sitePage(base(Object.assign({ site: s || g, isGone: !!g, ref_: await refOr() }, more))), code);
  };
  const siteForm = async (id, f, error, code) => {
    let s = null;
    if (id) {
      s = I.find(await I.sites(user), id); if (!s || !I.can(role, s).edit) return sitePage(id, { error: error || 'This site cannot be edited now.' }, 409);
      if (!f) f = { name: s['Customer Name'], mobile: s.Mobile, whatsapp: txt(s.WhatsApp) === txt(s.Mobile) ? '' : s.WhatsApp, address: s.Address, district: s.District, map: I.mapUrl(s), kw: s['Site Size (kW)'], system: s['System Type'], app: s['PM Surya Ghar App No.'], discom: s.DISCOM, ca: s['CA No.'], surveyBy: s['Survey By'], surveyDate: txt(s['Survey Date'], 10), note: s['Sales Note'], sales: s['Sales Person'] };
    } else if (!['Sales', 'Manager'].includes(role)) return plain(403, 'Your role cannot add a site.');
    return show(id ? '/installation/site' : '/installation/new', id ? 'Edit site' : 'New site', V.formPage(base({ site: s, f: f || { surveyBy: user.name, surveyDate: today(), system: 'On-grid', sales: user.name }, error, ref_: await refOr() })), code);
  };
  const materials = async (id, f, error, code) => {
    const s = I.find(await I.sites(user), id); if (!s || !I.can(role, s).materials) return sitePage(id, { error: error || 'The material list of this site cannot be changed now.' }, 409);
    return show('/installation/site', 'Material list', V.materialsPage(base({ site: s, f, error, ref_: await I.ref(user) })), code);
  };
  /** After a form: to the site, or back to the form with what was typed. */
  const finish = (j) => {
    if (!j.error) return go(res, j.what === 'remove' ? '/installation?f=all&m=deleted' : `/installation/site?id=${encodeURIComponent(j.result.id)}&m=${j.result.msg}`);
    if (j.what === 'create' || j.what === 'edit') return siteForm(j.what === 'edit' ? j.f.id : '', j.f, j.error, 409);
    if (j.what === 'materials') return materials(j.f.id, j.f, j.error, 409);
    return sitePage(j.f.id, { error: j.error, f: j.f }, 409);
  };

  try {
    if (p === '/installation/do') {
      if (req.method !== 'POST') return go(res, '/installation');
      let f; try { f = Object.fromEntries(new URLSearchParams(await raw(req, 200000))); } catch (_) { return plain(413, 'Too large.'); }
      if (!sameSite(req) || f.csrf !== user.csrf) return plain(403, 'Not allowed');
      let what = f.what; if (what === 'approve' && f.go === 'back') what = 'back';
      if (!WHAT.includes(what) || !/^[a-f0-9]{24}$/.test(String(f.ref)) || (what !== 'create' && !/^[\w-]{3,40}$/.test(String(f.id)))) return plain(400, 'This form cannot be read. Go back and refresh.');
      const j = I.start(user, what, f);
      await Promise.race([j.run, wait(PATIENCE)]);
      return j.done ? finish(j) : go(res, '/installation/saving?ref=' + f.ref);
    }
    if (req.method !== 'GET') return plain(405, 'This page cannot be saved. Go back and refresh.');
    if (p === '/installation/saving') {
      const j = I.job(user, txt(q.ref)); if (!j) return go(res, '/installation?fresh=1');
      if (!j.done) await Promise.race([j.run, wait(3000)]);
      return j.done ? finish(j) : show('/installation/site', 'Saving', V.savingPage((Date.now() - j.at) / 1000), 200, { Refresh: '3' });
    }
    if (p === '/installation/file') { // a photo, a signature or a PDF of a site this person sees
      const d = await I.sites(user), s = I.find(d, txt(q.site)) || (user.admin && d.gone.find((x) => I.idOf(x) === txt(q.site))), x = s && I.filesOf(s).find((y) => y.key === q.k);
      if (!x || !x.id) return plain(404, 'No such file.');
      try { await I.file(x.id, ask); } catch (_) { return plain(404, 'This file could not be fetched from Google Drive. Open it in the app, or try again in 10 minutes.'); }
      const b = I.bytes(x.id), ok = /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(b.mime);
      return send(res, 200, b.data, ok ? b.mime : 'application/octet-stream', { 'Cache-Control': 'private, max-age=86400' });
    }
    if (p === '/installation/site') return await sitePage(txt(q.id), { m: q.m });
    if (p === '/installation/new') return await siteForm('');
    if (p === '/installation/edit') return await siteForm(txt(q.id));
    if (p === '/installation/materials') return await materials(txt(q.id));
    if (p !== '/installation') return plain(404, 'Not found');

    const d = await I.sites(user, q.fresh === '1'), tile = I.TILES.find((t) => t[0] === q.f), words = txt(q.q).toLowerCase();
    let f_ = tile ? tile[0] : ['action', 'all'].includes(q.f) || (q.f === 'deleted' && user.admin) ? q.f : words ? 'all' : 'action';
    if (!q.f && f_ === 'action' && !d.list.some((s) => I.mine(role, s))) f_ = 'all';
    let shown = f_ === 'deleted' ? d.gone : tile ? d.list.filter((s) => tile[2].includes(s.Status)) : f_ === 'action' ? d.list.filter((s) => I.mine(role, s)) : d.list;
    if (words) shown = shown.filter((s) => [s['Customer Name'], s.Mobile, s.District, s.Address, s['Site ID'], s['Sales Person']].some((t) => String(t || '').toLowerCase().includes(words)));
    const picked = shown.find((s) => I.idOf(s) === txt(q.id));
    return show('/installation', 'Sites', V.listPage(base({ list: d.list, gone: d.gone, at: d.at, stale: d.error, f_, q: txt(q.q), shown, picked: !!picked, sel: picked || shown[0], m: q.m, back: '/installation?' + new URLSearchParams(Object.assign({ f: f_ }, words ? { q: txt(q.q) } : {})), ref_: await refOr() })));
  } catch (e) { console.error('installation page:', String(e.message).slice(0, 200)); return show('/installation', 'Sites', V.downPage(e.message), 503); }
}

module.exports = { handle, setPatience: (ms) => { PATIENCE = ms; } };
