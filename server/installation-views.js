'use strict';
// The Installation pages: the sites with the picked one beside them, one site in full, the site form and the material list.
const I = require('./installation');
const { icon } = require('./shell');
const { S } = I;
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const txt = (v) => String(v === null || v === undefined ? '' : v).trim();
const enc = encodeURIComponent, n = (v) => Number(v) || 0;
const qty = (v) => String(Math.round(n(v) * 1000) / 1000);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (v) => { const m = txt(v).match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${Number(m[3])} ${MON[m[2] - 1]} ${m[1]}` : txt(v); };
const clock = (ms) => new Date(ms).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).toUpperCase();
const KIND = { [S.SUBMITTED]: 'Pending', [S.SENT_BACK]: 'Rejected', [S.APPROVED]: 'Pending', [S.BALANCE]: 'Pending', [S.DISPATCHED]: 'Open', [S.IN_PROGRESS]: 'Open', [S.QC]: 'Approved', [S.REWORK]: 'Rejected', [S.CLOSED]: 'Paid' };
const tag = (s) => `<span class="tag ${KIND[s.Status] || ''}">${esc(I.label(s.Status))}</span>`;
const system = (s) => [txt(s['Site Size (kW)']) && qty(s['Site Size (kW)']) + ' kW', txt(s['System Type'])].filter(Boolean).join(' ');
const place = (s) => txt(s.District) || txt(s.Address).slice(0, 60);
const siteHref = (s) => '/installation/site?id=' + enc(I.idOf(s));
const SAID = { added: 'The site is saved with the usual material list. Check the quantities, then send it for verification.', saved: 'Site details saved.', materials: 'Material list saved.', submitted: 'Sent to the manager for verification.', approved: 'Approved and sent to the dispatch team.',
  back: 'Sent back to Sales with your note.', dispatched: 'Dispatched.', balance: 'Dispatched. What was not sent is kept as balance.', closed: 'QC approved. The site is closed.', rework: 'Sent back to the installation team for rework.', deleted: 'Site deleted. It is under "Deleted" and can be brought back.', restored: 'The site is back.' };
const said = (m) => (SAID[m] ? `<div class="note" role="status" style="background:#e1f3e8;border-color:#b5dcc4">${esc(SAID[m])}</div>` : '');
const wrong = (e) => (e ? `<div class="note bad" role="alert"><b>Not saved.</b> ${esc(e)}</div>` : '');
const dl = (rows) => `<dl class="kv">${rows.filter((r) => r && txt(r[1])).map(([k, v, raw]) => `<div><dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd></div>`).join('')}</dl>`;
const out = (href, t) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`;

const CSS = `<style>.tiles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:16px}.tiles a{background:#fff;border:1px solid var(--line);border-radius:14px;padding:13px 18px;text-decoration:none;color:var(--ink)}.tiles b{display:block;font-size:27px;line-height:1.15;font-variant-numeric:tabular-nums}.tiles a.on{background:var(--p);border-color:var(--p);color:#fff}
.ibar{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-bottom:16px}.ibar .pills{margin:0}.pills a{min-height:44px;display:inline-flex;align-items:center;font-size:15px}.ibar form{display:flex;gap:8px;flex:1 1 220px;max-width:340px}.ibar form input{flex:1;min-width:0;border-radius:22px;min-height:44px;padding:0 16px}.ibar>.pbtn{margin-left:auto}
.two{display:flex;gap:18px;align-items:flex-start}.two>.list{flex:1 1 56%;min-width:0}.two>.pick{flex:1 1 44%;min-width:0}.list td{vertical-align:middle;font-size:15px}.list td a{color:var(--ink);text-decoration:none;font-weight:600;display:block}.list small{color:var(--mut);font-size:13.5px}.list tr.on td{background:var(--pl)}.list tr:hover td{background:#f6faf7}.list tr.on:hover td{background:var(--pl)}
.box h2:first-child,.stack>h2,.stack>input+h2{margin-top:0}form.stack>h2:not(:first-of-type){margin-top:8px}.hd{display:flex;gap:12px;justify-content:space-between;align-items:flex-start;margin-bottom:10px}.hd h2{margin:0;font-size:20px}.kv{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px 18px}.kv div{min-width:0}.kv dt{color:var(--mut);font-size:13px}.kv dd{margin:0;overflow-wrap:anywhere}
.mat{margin:14px 0}.mat td,.mat th{vertical-align:middle;font-size:15px;background:none}.mat td small{display:block;color:var(--mut)}.mat td:first-child,.mat th:first-child{padding-left:0}.mat td:last-child,.mat th:last-child{padding-right:0}.mat input{width:92px;min-height:44px;text-align:right;border-color:#b3c0b8}.mat input.mk{width:100%;min-width:130px;text-align:left}.mat .grp td{font-weight:700;color:var(--pd);padding-top:16px}
.go{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start;margin-top:14px}.sure{border-radius:14px}.sure>summary{list-style:none;cursor:pointer}.sure>summary::-webkit-details-marker{display:none}.sure[open]{flex:1 1 100%;background:var(--pl);padding:14px}.sure[open]>summary{display:none}.sure p{margin:0 0 12px}.pbtn{font:inherit;font-weight:600;min-height:44px;padding:0 20px}.pbtn.o{background:#fff;color:var(--p)}.pbtn.red{border-color:#b3261e;color:#b3261e;background:#fff}
.steps{display:flex;gap:6px;list-style:none;padding:0;margin:0 0 16px}.steps li{flex:1;border-top:5px solid #cfd8d2;padding-top:6px;font-size:13.5px;color:var(--mut)}.steps li.did{border-color:var(--p);color:var(--pd)}.steps li.now{border-color:#f6a21b;color:var(--ink);font-weight:700}
.shots{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:10px}.shots a{color:var(--ink);text-decoration:none;font-size:13px}.shots img{display:block;width:100%;height:112px;object-fit:cover;border-radius:10px;background:#e6ebe8;color:var(--mut);font-size:12px;margin-bottom:4px}.tip{display:flex;gap:14px;align-items:center;background:var(--pl);color:var(--pd);border-radius:14px;padding:14px 18px;margin-top:16px}.tip svg{flex:none}
.stack{display:flex;flex-direction:column;gap:16px}.wide{flex:3 1 460px;min-width:0}.slim{flex:2 1 360px;min-width:0}.backto{display:none}.ta{padding:10px 12px;min-height:76px}
@media(max-width:900px){.two{display:block}.two.one>.list,.two:not(.one)>.pick,.two.one~.tip{display:none}.has .tiles,.has .ibar{display:none}.backto{display:inline-block;margin-bottom:12px}}
@media(max-width:640px){.mat{table-layout:auto}.mat td,.mat th{padding:8px 5px}.mat input{width:64px;padding:0 8px}.mat input.mk{min-width:84px}.tiles{gap:6px}.tiles a{padding:9px 8px;text-align:center;font-size:12.5px}.tiles b{font-size:20px}.list .sm{display:none}.ibar>.pbtn{margin-left:0}.ibar form{max-width:none;flex-basis:100%;order:3}.box{padding:16px 14px}.wide,.slim{flex-basis:100%}}</style>`;

const hidden = (d, what, s) => `<input type="hidden" name="csrf" value="${esc(d.user.csrf)}"><input type="hidden" name="ref" value="${esc(d.ref)}"><input type="hidden" name="what" value="${what}">${s ? `<input type="hidden" name="id" value="${esc(I.idOf(s))}">` : ''}`;
// a second press before anything is sent, as the app asks "Approve?" (plain HTML, no script)
const sure = (name, cls, ask, button) => `<details class="sure"><summary class="pbtn ${cls}">${esc(name)}</summary><p>${esc(ask)}</p>${button}</details>`;
const qtyInput = (l, f, label) => `<input name="q_${esc(l.sr)}" value="${esc(f['q_' + l.sr] !== undefined ? f['q_' + l.sr] : qty(l.qty))}" inputmode="decimal" maxlength="11" aria-label="${esc(label + ': ' + l.item)}">`;
const itemCell = (l) => `<td>${esc(l.item)}${l.make ? `<small>${esc(l.make)}</small>` : ''}</td>`;

/** The material of a site as it stands. */
function matTable(s) {
  const list = (s.materials || []).filter((m) => I.need(m) > 0 || n(m['Qty Dispatched']) > 0), sent = I.step(s.Status) >= 2;
  if (!list.length) return '<p class="mut">No material yet.</p>';
  return `<table class="mat"><thead><tr><th>Material</th><th class="num">Needed</th>${sent ? '<th class="num">Sent</th><th class="num">Balance</th>' : ''}</tr></thead><tbody>${list.map((m) => `<tr><td>${esc(m.Item)}${txt(m['Make / Size']) ? `<small>${esc(m['Make / Size'])}</small>` : ''}</td><td class="num">${qty(I.need(m))} ${esc(m.Unit)}</td>${sent ? `<td class="num">${qty(m['Qty Dispatched'])}</td><td class="num"${n(m.Balance) > 0 ? ' style="color:var(--bad);font-weight:700"' : ''}>${qty(Math.max(0, n(m.Balance)))}</td>` : ''}</tr>`).join('')}</tbody></table>`;
}

/** What this person does next with the site: the form of its present step. */
function actions(d, s) {
  const can = I.can(d.role, s), f = (d.f && d.f.id === I.idOf(s) && d.f) || {}, id = I.idOf(s), b = d.ref_ || {};
  const note = (label) => `<div style="margin-top:14px"><label class="lbl" for="i_note">${label}</label><textarea class="fin ta" id="i_note" name="note" rows="2" maxlength="500">${esc(f.note || '')}</textarea></div>`;
  if (can.verify) {
    const list = I.lines(s, b.bom || [], 'manager').filter((l) => l.now !== null && (l.asked > 0 || l.need > 0)), team = b.installers || [], sel = f.team || txt(s['Installation Team']);
    const date = (name, label, v) => `<div><label for="i_${name}">${label}</label><input class="fin" type="date" id="i_${name}" name="${name}" value="${esc(f[name] || txt(v).slice(0, 10))}" required></div>`;
    return `<form method="post" action="/installation/do">${hidden(d, 'approve', s)}
${txt(s['Sales Note']) ? `<div class="note"><b>Note from Sales:</b> ${esc(s['Sales Note'])}</div>` : ''}
${list.length ? `<table class="mat"><thead><tr><th>Material</th><th class="num">Asked</th><th class="num">Approve</th></tr></thead><tbody>${list.map((l) => `<tr>${itemCell(l)}<td class="num">${qty(l.asked)} ${esc(l.unit)}</td><td class="num">${qtyInput(l, f, 'Approve')}</td></tr>`).join('')}</tbody></table>` : '<div class="note bad">The material list is empty.</div>'}
<p style="margin:0 0 14px"><a href="/installation/materials?id=${enc(id)}">Add another item or change a make</a></p>
${I.mapUrl(s) ? '' : `<div class="note bad">No map location yet. <a href="/installation/edit?id=${enc(id)}">Add it</a> before you approve.</div>`}
<div class="fgrid" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px">${date('dispatchDate', 'Dispatch date', s['Dispatch Date'])}${date('installDate', 'Installation date', s['Installation Date'])}
<div><label for="i_team">Installation team</label><select class="fin" id="i_team" name="team" required><option value="">Choose</option>${team.map((t) => `<option${t === sel ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div></div>
${team.length ? '' : '<div class="note bad" style="margin-top:12px">Nobody has the Installation role yet. Give it on the Team page.</div>'}${note('Note, needed to send back to Sales')}
<div class="go">${sure('Approve, send to dispatch', '', 'The site goes to the dispatch team with these quantities and dates.', '<button class="pbtn">Yes, approve</button>')}${sure('Send back to Sales', 'o', 'The site goes back to Sales with your note. They correct it and send it again.', '<button class="pbtn" name="go" value="back" formnovalidate>Yes, send back</button>')}</div></form>`;
  }
  if (can.qc) return `<form method="post" action="/installation/do">${hidden(d, 'qc', s)}${note('Remark, needed for rework')}
<label class="opt" style="margin-top:12px"><input type="checkbox" name="portal" value="yes"${f.portal ? ' checked' : ''} style="accent-color:var(--p)">Uploaded on the PM Surya Ghar portal</label>
<div class="go">${sure('Approve QC', '', 'The site is closed as complete.', '<button class="pbtn" name="result" value="Approved">Yes, approve and close</button>')}${sure('Send for rework', 'red', 'The site goes back to the installation team with your remark.', '<button class="pbtn" name="result" value="Rework">Yes, send for rework</button>')}</div></form>`;
  if (can.dispatch) {
    const all = I.lines(s, b.bom || [], 'dispatch').filter((l) => l.need > 0 || l.sent > 0), miss = I.serialsMissing(s, all);
    return `<form method="post" action="/installation/do">${hidden(d, 'dispatch', s)}
${miss.length ? `<div class="note"><b>Serial numbers first:</b> ${miss.map((x) => `${esc(x.item)} ${x.have} of ${x.of}`).join(', ')}. They are added with a label photo on the phone, at the godown.</div>` : ''}
<table class="mat"><thead><tr><th>Material</th><th class="num">Needed</th><th class="num">Sent in all</th></tr></thead><tbody>${all.map((l) => `<tr>${itemCell(l)}<td class="num">${qty(l.need)} ${esc(l.unit)}</td><td class="num">${qtyInput(l, f, 'Sent')}</td></tr>`).join('')}</tbody></table>
<div class="fgrid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px"><div><label for="i_veh">Vehicle number</label><input class="fin" id="i_veh" name="vehicle" value="${esc(f.vehicle || '')}" maxlength="30" placeholder="BR 01 XX 0000" required></div><div><label for="i_drv">Driver's mobile</label><input class="fin" id="i_drv" name="driver" value="${esc(f.driver || '')}" inputmode="numeric" maxlength="14" placeholder="10 digits"></div></div>${note('Note')}
<div class="go">${sure(s.Status === S.APPROVED ? 'Dispatch' : 'Dispatch the balance', '', 'These quantities are saved as sent. Anything less than needed stays as balance.', '<button class="pbtn">Yes, dispatched</button>')}</div></form>`;
  }
  if (can.submit) return `${s.Status === S.SENT_BACK && txt(s['Manager Note']) ? `<div class="note bad"><b>Sent back by the manager:</b> ${esc(s['Manager Note'])}</div>` : ''}<form method="post" action="/installation/do">${hidden(d, 'submit', s)}<div class="go">${sure('Send for verification', '', 'The site and its material list go to the manager. Sales cannot change them after that.', '<button class="pbtn">Yes, send</button>')}</div></form>`;
  if ([S.DISPATCHED, S.BALANCE, S.IN_PROGRESS, S.REWORK].includes(s.Status)) return `<div class="tip" style="margin-top:0">${icon('phone', 24)}<span>The installation team works on this site on the phone. It comes here for QC when they submit it.</span></div>`;
  return '';
}

const links = (d, s) => { const can = I.can(d.role, s), id = enc(I.idOf(s)); return [can.edit && `<a href="/installation/edit?id=${id}">Edit site</a>`, can.materials && `<a href="/installation/materials?id=${id}">Edit material list</a>`, I.mapUrl(s) && out(I.mapUrl(s), 'Open map')].filter(Boolean).join(' · '); };

/** The site beside the list: who, where, and what to do now. */
function pick(d, s) {
  const files = I.filesOf(s).filter((x) => x.key[0] === 'p').length, form = actions(d, s), gone = d.f_ === 'deleted';
  return `<section class="box pick"><a class="backto" href="${esc(d.back)}">‹ All sites</a><div class="hd"><div><h2>${esc(s['Customer Name'] || I.idOf(s))}</h2><span class="mut">${esc([system(s), place(s), txt(s['Sales Person']) && 'by ' + txt(s['Sales Person'])].filter(Boolean).join(' · '))}</span></div>${tag(s)}</div>
<p style="margin:0 0 12px">${[`<a href="${siteHref(s)}"><b>Full details${files ? ` and ${files} photo${files === 1 ? '' : 's'}` : ''}</b></a>`, gone ? '' : links(d, s)].filter(Boolean).join(' · ')}</p>
${gone ? restoreForm(d, s) : `${s.Status === S.QC ? work(s) : ''}${form || ''}${I.can(d.role, s).verify || I.can(d.role, s).dispatch ? '' : s.Status === S.QC ? '' : matTable(s)}`}</section>`;
}
const restoreForm = (d, s) => `<div class="note">This site was deleted. Nobody sees it on the phone or here.</div><form method="post" action="/installation/do">${hidden(d, 'restore', s)}<button class="pbtn">Bring this site back</button></form>`;

/** d: { user, role, list, gone, at, error, f_ (chip or tile), q, sel, back, m, ref, ref_ } */
function listPage(d) {
  const count = (st) => d.list.filter((s) => st.includes(s.Status)).length, chip = (k, t, c) => `<a href="/installation?f=${k}"${d.f_ === k ? ' class="on" aria-current="true"' : ''}>${t}${c ? ` (${c})` : ''}</a>`, mine = d.list.filter((s) => I.mine(d.role, s)).length;
  const row = (s) => { const on = d.sel && I.idOf(d.sel) === I.idOf(s), h = '/installation?' + new URLSearchParams(Object.assign({ f: d.f_ }, d.q ? { q: d.q } : {}, { id: I.idOf(s) })); return `<tr${on ? ' class="on"' : ''}><td><a href="${esc(h)}"${on ? ' aria-current="true"' : ''}>${esc(s['Customer Name'] || I.idOf(s))}</a><small>${esc(place(s))}</small></td><td>${esc(system(s))}</td><td>${tag(s)}</td><td class="sm">${esc(s['Sales Person'])}</td></tr>`; };
  const shown = d.shown.slice(0, 300);
  return `${CSS}<div${d.picked ? ' class="has"' : ''}><h1>Sites</h1>${said(d.m)}${wrong(d.error)}${d.stale ? `<div class="note">The Installation sheet is not answering just now. This is the copy of ${clock(d.at)}.</div>` : ''}
<div class="tiles">${I.TILES.map(([k, t, st]) => `<a href="/installation?f=${k}"${d.f_ === k ? ' class="on" aria-current="true"' : ''}><b>${count(st)}</b>${t}</a>`).join('')}</div>
<div class="ibar"><div class="pills">${chip('action', 'Your actions', mine)}${chip('all', 'All sites', '')}${d.user.admin && d.gone.length ? chip('deleted', 'Deleted', d.gone.length) : ''}</div>
<form method="get" action="/installation" role="search"><input type="hidden" name="f" value="${d.f_ === 'deleted' ? 'deleted' : 'all'}"><input type="search" name="q" value="${esc(d.q)}" placeholder="Name, mobile, place or site ID" aria-label="Search sites" maxlength="60"></form>
${['Sales', 'Manager'].includes(d.role) ? `<a class="pbtn sun" href="/installation/new">${icon('plus', 18)}&nbsp; New site</a>` : ''}</div>
${shown.length ? `<div class="two${d.picked ? ' one' : ''}"><div class="list"><div class="tw"><table><thead><tr><th>Site</th><th>System</th><th>Status</th><th class="sm">Sales person</th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>${d.shown.length > 300 ? `<p class="sub">The newest 300 of ${d.shown.length}. Search to find an older one.</p>` : ''}
<div class="tip">${icon('phone', 24)}<span>Checklist, GPS photos, serial numbers and the customer's signature are done on the phone. They appear here for QC.</span></div></div>${d.sel ? pick(d, d.sel) : ''}</div>`
    : `<div class="box">${d.q ? 'No site matches. Try part of the name or the last digits of the mobile number.' : d.f_ === 'action' ? 'Nothing is waiting for you. <a href="/installation?f=all">See all sites</a>' : 'No sites here now.'}</div>`}
<p class="sub" style="margin-top:14px">Same records as the phone app, read at ${clock(d.at)}. <a href="/installation?${esc(new URLSearchParams({ f: d.f_, fresh: '1' }))}">Refresh</a>${d.f_ === 'closed' && d.role === 'Manager' ? ' · Closed sites of the last 60 days.' : ''}</p></div>`;
}

/** The checklist of the present round, what is not OK, what is pending, and the sign-off. */
function work(s) {
  const r = String(I.round(s)), rows = (s.checklist || []).filter((x) => String(x.Round) === r), bad = rows.filter((x) => x.Result === 'Not OK'), c = (k) => rows.filter((x) => x.Result === k).length, so = (s.signoffs || []).slice(-1)[0], open = (s.pending || []).filter((x) => x.Status === 'Open');
  if (!rows.length && !so && !open.length) return '';
  return `<div class="kpis" style="margin:4px 0 14px;grid-template-columns:repeat(3,1fr)">${[[c('OK'), 'Checked OK'], [bad.length, 'Not OK'], [c('NA'), 'Not needed']].map(([a, t], i) => `<div style="grid-column:auto"><small>${t}</small><b${i === 1 && a ? ' style="color:var(--bad)"' : ''}>${a}</b></div>`).join('')}</div>
${bad.map((x) => `<div class="note bad"><b>Not OK:</b> ${esc(x['Checklist Item'])}${txt(x.Remark) ? `<br>${esc(x.Remark)}` : ''}</div>`).join('')}${open.map((x) => `<div class="note"><b>Pending:</b> ${esc(x['Pending Item'])}${txt(x.Reason) ? ' · ' + esc(x.Reason) : ''}${txt(x['Expected Date']) ? ' · by ' + esc(day(x['Expected Date'])) : ''}</div>`).join('')}
${so ? dl([['Submitted', [txt(so['Team Leader']), day(so['Submitted On'])].filter(Boolean).join(', ')], ['Customer demo given', so['Customer Demo Given']], ['QC', [txt(so['QC Result']), txt(so['QC By']), day(so['QC On'])].filter(Boolean).join(', ')], ['QC remark', so['QC Remarks']], ['On the PM Surya Ghar portal', so['Portal Upload Done']]]) : ''}`;
}

function sitePage(d) {
  const s = d.site, id = I.idOf(s), at = I.step(s.Status), files = I.filesOf(s), view = (x) => (x.id ? `/installation/file?site=${enc(id)}&k=${x.key}` : x.link);
  const card = (t, inner, link) => (inner ? `<section class="box"><div class="hd"><h2>${t}</h2>${link || ''}</div>${inner}</section>` : '');
  const can = I.can(d.role, s), form = d.isGone ? '' : actions(d, s), shots = files.filter((x) => x.key[0] === 'p'), papers = files.filter((x) => 'crtv'.includes(x.key[0]));
  const tel = (v) => { const m = String(v || '').replace(/\D/g, '').slice(-10); return m.length === 10 ? `<a href="tel:+91${m}">${m}</a>` : esc(v); };
  const next = can.verify ? 'Verify' : can.qc ? 'QC' : can.dispatch ? 'Dispatch' : 'Next step';
  return `${CSS}<h1>${esc(s['Customer Name'] || id)}</h1><p style="margin:0 0 14px"><a href="/installation?f=${d.isGone ? 'deleted' : 'all'}">‹ Sites</a> &nbsp; ${tag(s)} &nbsp; <span class="mut">${esc([system(s), id].filter(Boolean).join(' · '))}</span></p>${said(d.m)}${wrong(d.error)}
<ol class="steps">${['Sales', 'Verify', 'Dispatch', 'Install', 'QC'].map((t, i) => `<li class="${i < at ? 'did' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>
<div class="cols"><div class="stack wide">${d.isGone ? card('Deleted site', restoreForm(d, s)) : card(next, form)}
${card('Installation' + (I.round(s) > 1 ? `, round ${I.round(s)}` : ''), work(s))}
${card(`Photos (${shots.length})`, shots.length ? `<div class="shots">${shots.map((x) => `<a href="${esc(view(x))}" target="_blank" rel="noopener noreferrer">${x.id ? `<img loading="lazy" src="${esc(view(x))}" alt="Photo: ${esc(x.name)}">` : ''}${esc(x.name || 'Photo')}</a>`).join('')}</div>` : '')}
${can.verify || can.dispatch ? '' : card('Material', matTable(s), can.materials ? `<a href="/installation/materials?id=${enc(id)}">Edit</a>` : '')}</div>
<div class="stack slim">${card('Customer and site', dl([['Mobile', tel(s.Mobile), 1], ['WhatsApp', txt(s.WhatsApp) && txt(s.WhatsApp) !== txt(s.Mobile) ? tel(s.WhatsApp) : '', 1], ['Address', [txt(s.Address), txt(s.District)].filter(Boolean).join(', ')], ['Map', I.mapUrl(s) ? out(I.mapUrl(s), 'Open map') : '<b style="color:var(--bad)">Not set</b>', 1], ['Sales person', s['Sales Person']], ['System quoted', s['Quoted System']],
    ['PM Surya Ghar application', s['PM Surya Ghar App No.']], ['DISCOM and CA number', [txt(s.DISCOM), txt(s['CA No.'])].filter(Boolean).join(' · ')], ['Survey', [txt(s['Survey By']), day(s['Survey Date'])].filter(Boolean).join(', ')], ['Note from Sales', s['Sales Note']]]), can.edit && !d.isGone ? `<a href="/installation/edit?id=${enc(id)}">Edit</a>` : '')}
${at >= 2 || txt(s['Verified By']) ? card('Plan', dl([['Dispatch date', day(s['Dispatch Date'])], ['Installation date', day(s['Installation Date'])], ['Installation team', s['Installation Team']], ['Verified by', [txt(s['Verified By']), day(s['Verified On'])].filter(Boolean).join(', ')], ['Manager\'s note', s['Manager Note']]])) : ''}
${card('Serial numbers', (s.serials || []).length ? `<table class="mat"><tbody>${s.serials.map((x, i) => `<tr><td>${esc(x['Serial No.'])}<small>${esc(x['Item Type'])}</small></td><td>${x['Matched at Site'] === 'Yes' ? '<span class="tag Paid">Matched at site</span>' : ''}</td><td class="num">${files.some((q) => q.key === 's' + i) ? `<a href="${esc(view(files.find((q) => q.key === 's' + i)))}" target="_blank" rel="noopener noreferrer">Label</a>` : ''}</td></tr>`).join('')}</tbody></table>` : '')}
${card('Papers', papers.length ? papers.map((x) => `<p style="margin:0 0 8px">${out(view(x), x.name)}</p>`).join('') : '')}
${d.user.admin && !d.isGone ? `<section class="box"><h2>Delete site</h2><form method="post" action="/installation/do">${hidden(d, 'remove', s)}${sure('Delete this site', 'red', `It goes away from everyone's phone and from here.${at >= 2 ? ' Work on this site has already moved on (' + I.label(s.Status) + ').' : ''} You can bring it back from "Deleted".`, '<button class="pbtn red">Yes, delete</button>')}</form></section>` : ''}</div></div>`;
}

/** New site, or its details. d: { f, site, role, ref_, error } */
function formPage(d) {
  const f = d.f, s = d.site, b = d.ref_ || {}, sales = b.salesPeople || [];
  const inp = (name, label, ph, extra) => `<div><label for="s_${name}">${label}</label><input class="fin" id="s_${name}" name="${name}" value="${esc(f[name] || '')}" placeholder="${esc(ph || '')}" ${extra || ''}></div>`;
  const opts = (name, legend, list) => `<fieldset style="border:0;margin:0;padding:0"><legend class="lbl">${legend}</legend>${list.map((o) => `<label class="opt"><input type="radio" name="${name}" value="${esc(o)}"${o === f[name] ? ' checked' : ''} style="accent-color:var(--p)">${esc(o)}</label>`).join('')}</fieldset>`;
  return `${CSS}<h1>${s ? 'Edit site' : 'New site'}</h1><p style="margin:0 0 14px"><a href="${s ? siteHref(s) : '/installation'}">‹ ${s ? esc(s['Customer Name']) : 'Sites'}</a></p>${wrong(d.error)}
<form method="post" action="/installation/do" class="box stack" style="max-width:900px" autocomplete="off">${hidden(d, s ? 'edit' : 'create', s)}
<h2>Customer</h2><div class="fgrid">${inp('name', 'Customer name *', 'As on the electricity bill', 'required maxlength="120"')}${inp('mobile', 'Mobile *', '10-digit number', 'required inputmode="numeric" maxlength="14"')}${inp('whatsapp', 'WhatsApp', 'Leave blank if it is the same', 'inputmode="numeric" maxlength="14"')}${inp('district', 'District', 'e.g. Patna', 'maxlength="60"')}</div>
<div class="fgrid">${inp('address', 'Full address *', 'House, street, locality, police station', 'required maxlength="300"')}</div>
<div class="fgrid" style="gap:0;grid-template-columns:1fr">${inp('map', 'Map location *', 'Paste a Google Map link, or 25.6093, 85.1376', 'required maxlength="500"')}<div class="mut" style="font-size:13.5px;padding-top:5px;grid-column:1/-1">The installation team drives to this place. The exact point is best taken on the phone at the site.</div></div>
<h2>System and PM Surya Ghar</h2><div class="fgrid">${inp('kw', 'Site size (kW) *', 'e.g. 3', 'required inputmode="decimal" maxlength="8"')}${inp('app', 'PM Surya Ghar application number', '', 'maxlength="60"')}${inp('ca', 'CA number (consumer number)', 'On the electricity bill', 'maxlength="40"')}</div>
<div style="display:flex;flex-wrap:wrap;gap:12px 32px">${opts('system', 'System type', I.SYSTEMS)}${opts('discom', 'DISCOM', I.DISCOMS)}</div>
<div class="fgrid">${inp('surveyBy', 'Survey by', '', 'maxlength="80"')}${inp('surveyDate', 'Survey date', '', 'type="date"')}${d.role === 'Manager' && sales.length ? `<div><label for="s_sales">Sales person</label><select class="fin" id="s_sales" name="sales">${[...new Set([f.sales || '', ...sales])].map((x) => `<option value="${esc(x)}"${x === (f.sales || '') ? ' selected' : ''}>${esc(x || 'Choose')}</option>`).join('')}</select></div>` : ''}</div>
<div><label class="lbl" for="s_note">Note for the manager and dispatch</label><textarea class="fin ta" id="s_note" name="note" maxlength="500" placeholder="e.g. third-floor roof, long DC cable needed">${esc(f.note || '')}</textarea></div>
<div class="go"><button class="pbtn">${s ? 'Save' : 'Save site'}</button><a style="padding:11px 6px" href="${s ? siteHref(s) : '/installation'}">Cancel</a></div>${s ? '' : '<p class="mut" style="margin:0">The usual material list is filled in for you. Saving takes up to a minute.</p>'}</form>`;
}

function materialsPage(d) {
  const s = d.site, mode = d.role === 'Manager' ? 'manager' : 'sales', list = I.lines(s, (d.ref_ || {}).bom || [], mode), f = d.f || {};
  let sec = null;
  return `${CSS}<h1>Material list</h1><p style="margin:0 0 14px"><a href="${siteHref(s)}">‹ ${esc(s['Customer Name'])}</a> &nbsp; ${tag(s)} &nbsp; <span class="mut">${esc(system(s))}</span></p>${wrong(d.error)}
<form method="post" action="/installation/do" class="box" style="max-width:900px" autocomplete="off">${hidden(d, 'materials', s)}<table class="mat" style="margin-top:0"><thead><tr><th>Material</th><th>Make or size</th>${mode === 'manager' ? '<th class="num">Asked</th>' : ''}<th class="num">${mode === 'manager' ? 'Approve' : 'Needed'}</th></tr></thead><tbody>
${list.map((l) => { const h = l.section !== sec ? `<tr class="grp"><td colspan="${mode === 'manager' ? 4 : 3}">${esc(l.section)}</td></tr>` : ''; sec = l.section; return `${h}<tr><td>${esc(l.item)}<small>${esc(l.unit)}</small></td><td><input class="mk" name="k_${esc(l.sr)}" value="${esc(f['k_' + l.sr] !== undefined ? f['k_' + l.sr] : l.make)}" maxlength="100" aria-label="Make or size: ${esc(l.item)}"></td>${mode === 'manager' ? `<td class="num">${qty(l.asked)}</td>` : ''}<td class="num">${qtyInput(l, f, 'Quantity')}</td></tr>`; }).join('')}</tbody></table>
<div class="go"><button class="pbtn">Save material list</button><a style="padding:11px 6px" href="${siteHref(s)}">Cancel</a></div></form>`;
}

const savingPage = (since) => `${CSS}<h1>Saving</h1><div class="box" role="status"><b>The Installation sheet is still saving this.</b><p style="margin:6px 0 0">${since > 60 ? 'It is taking longer than usual. ' : ''}This page opens the site by itself when it is done. You do not need to send it again.</p></div>`;
const downPage = (e) => `${CSS}<h1>Sites</h1><div class="note bad" role="alert"><b>The sites could not be read.</b> ${esc(e)}</div><p><a class="pbtn" href="/installation">Try again</a></p>`;

/** The block of the app's Home: sites in hand, by stage. */
function homeBlock(x) {
  const all = x.parts.reduce((a, p) => a + p[1], 0);
  return `<div style="padding:4px 18px 16px"><b style="font-size:19px">${x.hand} site${x.hand === 1 ? '' : 's'} in hand</b>${all ? `<div aria-hidden="true" style="display:flex;gap:3px;height:12px;border-radius:6px;overflow:hidden;margin:10px 0 12px">${x.parts.filter((p) => p[1]).map((p) => `<i style="flex:${p[1]};background:${p[2]}"></i>`).join('')}</div>` : '<div style="height:8px"></div>'}
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px 14px">${x.parts.map((p) => `<span style="display:flex;gap:8px;align-items:center;white-space:nowrap"><i style="width:11px;height:11px;border-radius:4px;flex:none;background:${p[2]}"></i><span class="mut">${p[0]}</span><b>${p[1]}</b></span>`).join('')}</div></div>`;
}

module.exports = { CSS, sure, dl, listPage, sitePage, formPage, materialsPage, savingPage, downPage, homeBlock };
