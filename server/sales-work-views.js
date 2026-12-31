'use strict';
// The working pages of Sales: one lead (call result, visit, history), booking a visit, a quotation from the price list and a cash receipt. Plain HTML, no script.
const A = require('./sales-acts');
const M = require('./sales-money');
const { icon } = require('./shell');
const { CSS: BASE, sure, dl: list } = require('./installation-views');
const dl = (rows) => list(rows.filter((r) => r[1]));
const { inr, one, two } = M;
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (v) => { const m = String(v || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${Number(m[3])} ${MON[m[2] - 1]} ${m[1]}` : ''; };
const local = (ms) => (ms > 0 ? new Date(ms + 19800000).toISOString().slice(0, 16) : '');
/** A bill as it was typed: "2800" and "₹2,800" both read ₹2,800. */
const rupees = (x) => { const n = String(x || '').replace(/[₹, ]/g, ''); return /^\d+$/.test(n) ? inr(n) : '₹' + String(x); };
const wa = (mobile, text) => `https://wa.me/91${A.ten(mobile)}?text=${enc(text)}`;
const out = (href, t, cls) => `<a${cls ? ` class="${cls}"` : ''} href="${esc(href)}" target="_blank" rel="noopener noreferrer">${t}</a>`;
const tag = (stage) => `<span class="tag ${esc(String(stage).split(' ')[0])}">${esc(stage)}</span>`;

const CSS = BASE + `<style>.wide>.box,.slim>.box{margin:0}.wide>.box+.box,.slim>.box+.box{margin-top:16px}.stack.wide>.box+.box{margin-top:0}@media(max-width:900px){.two>*+*{margin-top:16px}}.opts{display:grid;grid-template-columns:1fr 1fr;gap:8px;border:0;margin:0 0 14px;padding:0}.opts label{display:flex;align-items:center;gap:9px;min-height:46px;padding:6px 14px;border:1px solid #b3c0b8;border-radius:12px;font-weight:600;cursor:pointer;background:#fff}.opts label:has(:checked){border:2px solid var(--p);background:var(--pl);padding:5px 13px}.opts input{accent-color:var(--p);width:18px;height:18px;flex:none;margin:0}
.whenf{margin-bottom:14px}@supports selector(:has(*)){form.res .whenf{display:none}form.res:has([value=later]:checked) .w-later,form.res:has([value=no]:checked) .w-no,form.res:has(.open:checked) .w-open,form.res:has([value=Converted]:checked) .w-conv{display:block}}
.hist{list-style:none;margin:0;padding:0}.hist li{border-top:1px solid var(--line);padding:11px 0}.hist b{font-weight:600;display:block}.hist small{color:var(--mut);font-size:13.5px}.acts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 16px}.acts form{margin:0}.acts .sure[open]{flex:1 1 100%}.act{display:inline-flex;align-items:center;gap:7px;text-decoration:none}.pick .kv,.slim .kv{grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.vis{background:#fff4e0;border:1px solid #f6c46e;border-radius:14px;padding:13px 16px;margin-bottom:16px}.vis b{font-size:16.5px}.vis p{margin:3px 0 8px}.give{display:flex;gap:8px;flex-wrap:wrap}.give select{flex:1 1 180px;width:auto}
.sys{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}.sys .box{display:flex;flex-direction:column;gap:12px;margin:0}.sys h2{margin:0;font-size:19px}.sys .kv{grid-template-columns:1fr;gap:7px}.sys .kv div{display:flex;gap:12px;justify-content:space-between}.sys .kv dd{text-align:right}.sum{border-top:1px solid var(--line);padding-top:12px;margin-top:auto}.sum div,.bill div{display:flex;justify-content:space-between;gap:12px;padding:2px 0}.sum b{font-size:20px;font-variant-numeric:tabular-nums}
.bill{font-variant-numeric:tabular-nums}.bill .t{border-top:1px solid var(--line);margin-top:7px;padding-top:9px;font-size:20px;font-weight:700}.good{color:#1b7f4b}.hint{color:var(--mut);font-size:13.5px;margin:6px 0 0}.big{font-size:30px;font-weight:700;margin:4px 0}.busy{margin:0;padding:0;list-style:none}.busy li{border-top:1px solid var(--line);padding:9px 0}
@media(max-width:480px){.opts{grid-template-columns:1fr}}</style>`;

const SAID = { added: 'The lead is added.', call: 'Call result saved.', lost: 'The lead is marked lost.', nego: 'The lead is in negotiation.', reopen: 'The lead is open again.', edit: 'Details saved.', visit: 'The visit is booked. It shows in the phone of the person who will go.', assign: 'The lead is given.', interested: 'Call result saved. Now book the visit.',
  made: 'The quotation is ready and saved with the office.', changed: 'Details changed. The PDF is made again.', follow: 'Follow-up saved.', pdf: 'The PDF is ready.' };
const said = (m) => (SAID[m] ? `<div class="note" role="status" style="background:#e1f3e8;border-color:#b5dcc4">${esc(SAID[m])}</div>` : '');
const wrong = (e) => (e ? `<div class="note bad" role="alert"><b>Not saved.</b> ${esc(e)}</div>` : '');
const hidden = (d, o) => Object.entries(Object.assign({ csrf: d.user.csrf, ref: d.ref }, o)).filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('');
const field = (f, name, label, o) => { o = o || {}; const id = 'w_' + name; return `<div><label class="lbl" for="${id}">${esc(label)}</label><input class="fin" id="${id}" name="${name}" value="${esc(f[name] === undefined ? o.def || '' : f[name])}" ${o.ph ? `placeholder="${esc(o.ph)}" ` : ''}${o.attr || ''} maxlength="${o.max || 120}"></div>`; };
const select = (f, name, label, list, first) => { const id = 'w_' + name; return `<div><label class="lbl" for="${id}">${esc(label)}</label><select class="fin" id="${id}" name="${name}">${first === undefined ? '' : `<option value="">${esc(first)}</option>`}${list.map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}"${String(f[name] === undefined ? '' : f[name]) === String(v) ? ' selected' : ''}>${esc(t)}</option>`; }).join('')}</select></div>`; };
const radios = (name, list, sel, open) => `<div class="opts" role="radiogroup">${list.map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<label><input type="radio" name="${name}" value="${esc(v)}"${v === sel ? ' checked' : ''}${open && open.includes(v) ? ' class="open"' : ''} required>${esc(t)}</label>`; }).join('')}</div>`;
const who = (p) => p.name + (p.role === 'Franchisee' ? ' (Franchisee)' : '');

/** What comes next with a lead, for the list. r: a row of the leads table; now: "2026-12-31 20:05:00". */
function nextStep(r, now) {
  const at = (t) => { const m = String(t).match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/); return m ? `${Number(m[3])} ${MON[m[2] - 1]}, ${m[4] % 12 || 12}${m[5] === '00' ? '' : ':' + m[5]} ${m[4] < 12 ? 'AM' : 'PM'}` : ''; };
  if (r.stage === 'Lost') return [r.lost_reason || 'Lost', 0]; if (r.stage === 'Booked') return ['Booked', 0];
  if (r.next_action_at) return String(r.next_action_at) < now ? ['Call overdue: ' + at(r.next_action_at), 1] : ['Call back: ' + at(r.next_action_at), 0];
  if (r.stage === 'Visit booked' && r.visit_at) return String(r.visit_at) < now ? ['Visit was ' + at(r.visit_at), 1] : ['Visit: ' + at(r.visit_at), 0];
  return r.stage === 'New' ? ['Call now', 1] : ['', 0];
}

/** The customer's WhatsApp message about a booked visit, in the app's words. */
const visitText = (l, u) => `Namaste ${l.name} ji,\nAVIP Solar se ${l.exec || u.name} aapke yahan ${A.when(l.visitAt)} ko solar site visit ke liye aayenge.\n${l.visitAddress ? `Pata: ${l.visitAddress}\n` : ''}Kripya bijli ka ek bill taiyar rakhein.\nKoi badlav ho to call karein: ${A.ten(l.execMobile || u.mobile)}\nAVIP Solar, 92881 76289`;

/** One lead. d: { user, lead, team, ref, m, error, f, back (the list it was opened from), whole (a page of its own) } */
function leadParts(d) {
  const l = d.lead, f = d.f || {}, open = !['Booked', 'Lost'].includes(l.stage), id = enc(l.id), keep = { id: l.id, back: d.back || '' };
  const post = (what, inner, cls) => `<form method="post" action="/sales/leads/do"${cls ? ` class="${cls}"` : ''}>${hidden(d, Object.assign({ what }, keep))}${inner}</form>`;
  const reason = (n) => select({ reason: f.reason }, 'reason', n, A.LOST, 'Choose').replace(/w_reason/g, 'w_reason' + (n === 'Why was it lost?' ? '2' : ''));
  const head = `<div class="hd"><div><h2>${esc(l.name)}</h2><span class="mut">${esc([l.mobile, l.area, l.source].filter(Boolean).join(' · '))}</span></div>${tag(l.stage)}</div>
<div class="acts"><a class="pbtn o act" href="tel:+91${esc(A.ten(l.mobile))}">${icon('phone', 18)}Call</a>${out(wa(l.mobile, `Namaste ${l.name} ji, AVIP Solar se ${d.user.name}.`), 'WhatsApp', 'pbtn o act')}${d.whole ? '' : `<a class="pbtn o act" href="/sales/leads/view?id=${id}">Open full page</a>`}</div>`;
  const visit = l.stage === 'Visit booked' && l.visitAt > 0 ? `<div class="vis"><b>Visit: ${esc(A.when(l.visitAt))}</b><p class="mut">${esc([l.visitAddress || l.area, l.exec].filter(Boolean).join(' · '))}</p><a href="/sales/leads/visit?id=${id}">Change the time</a> · ${out(wa(l.mobile, visitText(l, d.user)), 'Tell the customer on WhatsApp')}</div>` : '';
  const call = open ? post('call', `<h2 style="font-size:16px;margin:0 0 10px">Result of the call</h2>${radios('result', Object.entries(A.RESULTS), f.what === 'call' ? f.result : '')}
<div class="whenf w-later">${field(f, 'next', 'Call back on', { attr: 'type="datetime-local"' })}</div><div class="whenf w-no">${reason('Why did the customer say no?')}</div>
<div style="margin-bottom:14px">${field(f, 'note', 'Note', { ph: 'e.g. decides after the bank visit', max: 200 })}</div><button class="pbtn">Save result</button>`, 'res') : '';
  const more = [open && `<a class="pbtn o act" href="/sales/leads/visit?id=${id}">${l.stage === 'Visit booked' ? 'Change visit' : 'Book a visit'}</a>`, `<a class="pbtn o act" href="/sales/quote?lead=${id}">Make quotation</a>`, l.stage === 'Quoted' && post('nego', '<button class="pbtn o">Mark negotiation</button>'),
    l.stage === 'Lost' && post('reopen', '<button class="pbtn">Reopen</button>'), open && sure('Mark lost', 'o', 'The lead leaves the open list. It can be reopened later.', post('lost', `<div style="margin-bottom:12px">${reason('Why was it lost?')}</div><button class="pbtn red">Yes, mark lost</button>`))].filter(Boolean).join('');
  const facts = dl([['Mobile', l.mobile], ['Electricity bill', l.bill && rupees(l.bill) + ' a month'], ['For', [l.type, l.finance !== 'Unknown' && l.finance].filter(Boolean).join(' · ')], ['Executive', l.exec || 'Not assigned'], ['Next call', l.nextAt > 0 && A.when(l.nextAt) + (l.nextNote ? ' · ' + l.nextNote : '')],
    ['Referred by', l.referredBy], ['Quotation or visit', l.visitNumber && (/^AVQ-W-/.test(l.visitNumber) ? `<a href="/sales/quote/view?no=${enc(l.visitNumber)}">${esc(l.visitNumber)}</a>` : `<a href="/sales/visits?q=${enc(l.visitNumber)}">${esc(l.visitNumber)}</a>`), 1], ['Lost because', l.lostReason], ['Note', l.notes], ['Added', l.createdAt > 0 && A.when(l.createdAt) + (l.createdBy ? ' · ' + l.createdBy : '')]]);
  const give = d.team && open ? post('give', `<label class="lbl" for="w_to">${l.execMobile ? 'Give to someone else' : 'Give this lead to'}</label><div class="give"><select class="fin" id="w_to" name="to" required><option value="">Choose a person</option>${d.team.filter((p) => A.ten(p.mobile) !== A.ten(l.execMobile)).map((p) => `<option value="${esc(p.mobile)}">${esc(who(p))}</option>`).join('')}</select><button class="pbtn o">Give</button></div>`) : '';
  const list = (l.history || []).slice().sort((a, b) => b.at - a.at).slice(0, d.whole ? 60 : 8);
  const hist = `<ul class="hist">${list.map((e) => `<li><b>${esc(e.text)}</b><small>${esc([e.by, e.at > 0 && A.when(e.at)].filter(Boolean).join(' · '))}</small></li>`).join('') || '<li class="mut">Nothing yet.</li>'}</ul>`;
  return { top: said(d.m) + wrong(d.error), head, visit, call, more, facts, give, hist, edit: `<a href="/sales/leads/edit?id=${id}">Edit details</a>` };
}
function leadPick(d) {
  const p = leadParts(d);
  return `<div class="pick"><section class="box"><a class="backto" href="${esc(d.back || '/sales/leads')}">‹ All leads</a>${p.top}${p.head}${p.visit}${p.call}<div class="acts" style="margin:14px 0 0">${p.more}</div></section>
<section class="box"><div class="hd"><h2 style="font-size:17px">Details</h2>${p.edit}</div>${p.facts}<div style="margin-top:16px">${p.give}</div></section><section class="box"><h2 style="font-size:17px">History</h2>${p.hist}</section></div>`;
}
function leadPage(d) {
  const p = leadParts(Object.assign({ whole: 1 }, d)), at = A.STAGES.indexOf(d.lead.stage), lost = d.lead.stage === 'Lost';
  return `${CSS}<h1>${esc(d.lead.name)}</h1><p style="margin:0 0 14px"><a href="${esc(d.back || '/sales/leads')}">‹ All leads</a></p>${p.top}
<ol class="steps">${['New', 'Called', 'Visit', 'Quoted', 'Negotiation', 'Booked'].map((s, i) => `<li class="${lost ? '' : i < at ? 'did' : i === at ? 'now' : ''}">${s}</li>`).join('')}</ol>
<div class="two" style="flex-wrap:wrap"><div class="wide"><section class="box">${p.head}${p.visit}${p.call}<div class="acts" style="margin:14px 0 0">${p.more}</div></section><section class="box"><h2>History</h2>${p.hist}</section></div>
<div class="slim"><section class="box"><div class="hd"><h2>Details</h2>${p.edit}</div>${p.facts}<div style="margin-top:16px">${p.give}</div></section></div></div>`;
}
function leadEdit(d) {
  const f = d.f, group = (name, label, list) => `<fieldset style="border:0;margin:0;padding:0"><legend class="lbl">${label}</legend>${list.map((o) => `<label class="opt"><input type="radio" name="${name}" value="${esc(o)}"${o === f[name] ? ' checked' : ''} style="accent-color:var(--p)">${esc(o)}</label>`).join('')}</fieldset>`;
  return `${CSS}<h1>Edit lead</h1><p style="margin:0 0 14px"><a href="/sales/leads/view?id=${enc(d.lead.id)}">‹ ${esc(d.lead.name)}</a></p>${wrong(d.error)}
${d.dup ? `<div class="note bad" role="alert"><b>This mobile number is already a lead:</b> ${esc(d.dup.name)} · ${esc(d.dup.stage)} · with ${esc(d.dup.exec)}. Tick the box below if you still want to save.</div>` : ''}
<form method="post" action="/sales/leads/do" class="box stack" style="max-width:860px">${hidden(d, { what: 'edit', id: d.lead.id })}
<div class="fgrid">${field(f, 'name', 'Customer name *', { attr: 'required', max: 100 })}${field(f, 'mobile', 'Mobile *', { attr: 'required inputmode="tel"', max: 16 })}${field(f, 'area', 'Area / village *', { attr: 'required' })}${field(f, 'bill', 'Monthly electricity bill (₹)', { attr: 'inputmode="numeric"', max: 8 })}</div>
${d.dup ? '<label class="opt"><input type="checkbox" name="again" value="yes">Save it even though this number is already a lead</label>' : ''}
${group('source', 'Lead came from *', A.SOURCES.includes(f.source) || !f.source ? A.SOURCES : A.SOURCES.concat(f.source))}${field(f, 'referredBy', 'Referred by (only for a referral)', { max: 100 })}${group('type', 'For', A.FOR)}${group('finance', 'Payment', A.PAYMENTS)}
<div><label class="lbl" for="w_notes">Note</label><textarea class="fin ta" id="w_notes" name="notes" rows="3" maxlength="1000">${esc(f.notes)}</textarea></div>
<div class="go"><button class="pbtn">Save</button><a class="pbtn o act" href="/sales/leads/view?id=${enc(d.lead.id)}">Cancel</a></div></form>`;
}
/** Book a visit. d: { lead, team, f, busy: [{ at, name, exec, area }], clash, today, last } */
function visitForm(d) {
  const l = d.lead, f = d.f, slot = (h) => `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`;
  return `${CSS}<h1>Book a visit</h1><p style="margin:0 0 14px"><a href="/sales/leads/view?id=${enc(l.id)}">‹ ${esc(l.name)}</a></p>${d.m ? said(d.m) : ''}${wrong(d.error)}
${d.clash ? `<div class="note bad" role="alert"><b>${esc(d.clash.exec || 'This person')} already has a visit then:</b> ${esc(d.clash.name)}${d.clash.area ? ', ' + esc(d.clash.area) : ''}. Choose another time, or tick the box to book anyway.</div>` : ''}
<div class="two" style="flex-wrap:wrap"><form method="post" action="/sales/leads/do" class="box stack wide">${hidden(d, { what: 'visit', id: l.id })}
<div class="fgrid">${field(f, 'day', 'Day *', { attr: `type="date" required min="${d.today}" max="${d.last}"` })}${select(f, 'hour', 'Time *', Array.from({ length: 11 }, (_, i) => [String(i + 9), slot(i + 9)]), 'Choose').replace('<select ', '<select required ')}</div>
${field(f, 'address', 'Address / landmark *', { ph: 'e.g. Bihta bazar, near Durga mandir', attr: 'required', max: 300 })}
${d.team ? select(f, 'exec', 'Who will go', (l.execMobile && !d.team.some((p) => A.ten(p.mobile) === A.ten(l.execMobile)) ? [[l.execMobile, l.exec]] : []).concat(d.team.map((p) => [p.mobile, who(p)])), l.execMobile ? undefined : 'Choose').replace('<select ', '<select required ') : `<p class="hint">${esc(l.exec || d.user.name)} will go.</p>`}
${d.clash ? '<label class="opt"><input type="checkbox" name="anyway" value="yes">Book anyway</label>' : ''}<div class="go"><button class="pbtn">Book the visit</button><a class="pbtn o act" href="/sales/leads/view?id=${enc(l.id)}">Cancel</a></div></form>
<section class="box slim"><h2>Visits already booked</h2><ul class="busy">${d.busy.map((b) => `<li><b>${esc(b.when)}</b><br><span class="mut">${esc([b.exec, b.name, b.area].filter(Boolean).join(' · '))}</span></li>`).join('') || '<li class="mut">No visit is booked in the coming days.</li>'}</ul></section></div>`;
}

// ---- quotations
const TIERS = { ONGRID: 'On-grid', HYBRID: 'Hybrid', CHAKKI: 'Aatta Chakki' };
/** The systems to quote. d: { type, list, kw, sizes, settings, lead, made } */
function priceList(d) {
  const L = d.lead ? '&lead=' + enc(d.lead.id) : '', on = (x) => (x ? ' class="on"' : '');
  return `${CSS}<h1>Quotations</h1>${d.lead ? `<div class="note" style="background:var(--pl);border-color:#b5dcc4">Quotation for <b>${esc(d.lead.name)}</b>, ${esc([d.lead.mobile, d.lead.area].filter(Boolean).join(', '))}. <a href="/sales/leads/view?id=${enc(d.lead.id)}">Back to the lead</a></div>` : ''}
<div class="ibar"><div class="pills">${Object.entries(TIERS).map(([k, t]) => `<a${on(d.type === k)} href="/sales/quote?t=${k}${L}">${t}</a>`).join('')}<a href="/sales/quote/new?t=${d.type}&s=custom${L}">Not in the list</a></div>${d.made ? '<a class="pbtn o act" href="/sales/visits?kind=quote">All quotations made</a>' : ''}</div>
${d.sizes.length > 1 ? `<div class="pills"><a${on(!d.kw)} href="/sales/quote?t=${d.type}${L}">All sizes</a>${d.sizes.map((k) => `<a${on(d.kw === k)} href="/sales/quote?t=${d.type}&kw=${k}${L}">${k} kW</a>`).join('')}</div>` : ''}
${d.list.length ? `<div class="sys">${d.list.map((p) => { const m = M.money({ pack: p, discount: 0 }, d.settings); return `<section class="box"><div><h2>${one(p.kwp)} kWp ${esc(p.label)}</h2><span class="mut">${esc(p.name)}</span></div>${dl([['Panels', `${p.panelBrand}, ${p.panelLine()}`], [p.isChakki ? 'Solar VFD' : 'Inverter', p.inverter], ['Battery', p.battery], ['Motor', p.isChakki && p.motor]])}
<div class="sum"><div><span>Price with GST</span><b>${inr(p.price)}</b></div>${m.subsidy > 0 ? `<div class="mut"><span>Subsidy up to</span><span class="good">${inr(m.subsidy)}</span></div><div class="mut"><span>After subsidy</span><span>${inr(m.total - m.subsidy)}</span></div>` : ''}</div>
<a class="pbtn act" style="justify-content:center" href="/sales/quote/new?t=${d.type}&s=${enc(p.name)}${L}">Make quotation</a></section>`; }).join('')}</div>` : `<div class="box">No ${esc(TIERS[d.type])} system is on the price list. <a href="/sales/quote/new?t=${d.type}&s=custom${L}">Type one in</a>.</div>`}`;
}
/** Customer, payment and follow-up of a quotation. d: { type, pack (null = typed in here), f, number, lead } */
function quoteForm(d) {
  const f = d.f, p = d.pack, back = d.number ? '/sales/quote/view?no=' + enc(d.number) : `/sales/quote?t=${d.type}${f.lead ? '&lead=' + enc(f.lead) : ''}`;
  return `${CSS}<h1>${d.number ? 'Change quotation' : 'New quotation'}</h1><p style="margin:0 0 14px"><a href="${esc(back)}">‹ ${d.number ? esc(d.number) : 'Price list'}</a></p>${wrong(d.error)}
<div class="two" style="flex-wrap:wrap"><form method="post" action="/sales/quote/do" class="stack wide">${hidden(d, { what: 'make', no: d.number || '', t: d.type, s: d.number ? '' : p ? p.name : 'custom', lead: f.lead || '', seen: p && !d.number ? p.price : '' })}
${p ? '' : `<section class="box"><h2>The system</h2><div class="pills">${Object.entries(TIERS).map(([k, t]) => `<a${k === d.type ? ' class="on"' : ''} href="/sales/quote/new?t=${k}&s=custom${f.lead ? '&lead=' + enc(f.lead) : ''}">${t}</a>`).join('')}</div><div class="fgrid">${M.CUSTOM[d.type].map((c) => field(f, 'c_' + c.key, c.label, { ph: c.hint, def: c.def, attr: (c.n ? 'inputmode="decimal" ' : '') + (/\*$/.test(c.label) ? 'required' : ''), max: 120 })).join('')}</div></section>`}
<section class="box"><h2>Customer</h2><div class="fgrid">${field(f, 'name', 'Customer name *', { attr: 'required', max: 80 })}${field(f, 'mobile', 'WhatsApp number *', { attr: 'required inputmode="tel"', ph: '10-digit mobile', max: 16 })}${field(f, 'address', 'Address', { ph: 'Village / colony, town', max: 200 })}${field(f, 'district', 'District', { ph: 'e.g. Patna', max: 40 })}</div></section>
<section class="box"><h2>Payment</h2>${radios('funding', ['Own fund', 'Loan'], f.funding || 'Own fund')}<p class="hint" style="margin:-4px 0 14px">With Loan, the quotation also shows the bank loan and the EMI.</p>
${!p || p.maxDiscount > 0 ? (p ? field(f, 'discount', `Discount (₹), up to ${inr(p.maxDiscount)}`, { attr: 'inputmode="numeric"', ph: '0', max: 8 }) : '') : '<p class="mut" style="margin:0">No discount is allowed on this system.</p>'}</section>
${d.number ? '' : `<section class="box"><h2>Follow-up</h2><div class="fgrid">${field(f, 'follow', 'Call back on (optional)', { attr: `type="date" min="${d.today}"` })}${field(f, 'followNote', 'Note for the call', { ph: 'e.g. discuss with family', max: 200 })}</div></section>`}
<div class="go" style="margin:0"><button class="pbtn">${d.number ? 'Save and make the PDF again' : 'Make quotation'}</button><a class="pbtn o act" href="${esc(back)}">Cancel</a></div></form>
${p ? `<section class="box slim"><h2>${one(p.kwp)} kWp ${esc(p.label)}</h2><p class="mut" style="margin:-6px 0 14px">${esc(p.name)}</p>${dl([['Panels', `${p.panelBrand}, ${p.panelLine()}`], [p.isChakki ? 'Solar VFD' : 'Inverter', p.inverter], ['Battery', p.battery], ['Structure', p.structure]])}<div class="bill" style="margin-top:14px"><div class="t"><span>Price with GST</span><span>${inr(p.price)}</span></div>${d.sums.subsidy > 0 ? `<div class="mut"><span>Subsidy up to</span><span class="good">${inr(d.sums.subsidy)}</span></div>` : ''}</div></section>` : ''}</div>`;
}
/** A quotation made on the web. d: { q (number, …, data), sums, f, error, m, can, today } */
function quotePage(d) {
  const q = d.q, x = q.data, p = d.pack, m = d.sums, no = enc(q.number), f = d.f || {}, open = x.status === 'Open';
  const text = `Namaste ${x.name}, please find your AVIP Solar quotation for a ${one(p.kwp)} kWp ${p.label} solar system (${q.number}). For any question call ${x.officer} on ${A.ten(x.officerMobile)}.`;
  const line = (a, b, c) => `<div${c ? ` class="${c}"` : ''}><span>${esc(a)}</span><span>${b}</span></div>`;
  return `${CSS}<h1>${esc(q.number)}</h1><p style="margin:0 0 14px"><a href="/sales/visits?kind=quote">‹ All quotations</a>${x.leadId ? ` · <a href="/sales/leads/view?id=${enc(x.leadId)}">Open the lead</a>` : ''}</p>${said(d.m)}${wrong(d.error)}
<div class="two" style="flex-wrap:wrap"><section class="box wide"><div class="hd"><div><h2>${esc(x.name)}</h2><span class="mut">${esc([x.mobile, x.address, x.district].filter(Boolean).join(' · '))}</span></div><span class="tag ${esc(x.status)}">${esc(x.status)}</span></div>
${q.file_id ? `<div class="acts"><a class="pbtn act" href="/sales/quote/pdf?no=${no}" target="_blank" rel="noopener">Open PDF</a><a class="pbtn o act" href="/sales/quote/pdf?no=${no}&save=1">Download</a>${out(wa(x.mobile, text), 'Message on WhatsApp', 'pbtn o act')}</div><p class="hint" style="margin:-6px 0 16px">Download the PDF first, then attach it in the WhatsApp chat.</p>`
    : `<div class="note bad"><b>The PDF is not made yet.</b> The quotation itself is saved.</div>${d.can ? `<form method="post" action="/sales/quote/do" style="margin-bottom:16px">${hidden(d, { what: 'pdf', no: q.number })}<button class="pbtn">Make the PDF</button></form>` : ''}`}
${dl([['System', `${one(p.kwp)} kWp ${p.label}, ${p.name}`], ['Panels', `${p.panelBrand}, ${p.panelLine()}`], [p.isChakki ? 'Solar VFD' : 'Inverter', p.inverter], ['Battery', p.battery], ['Payment', x.loan ? 'Loan' : 'Own fund'], ['Made by', `${x.officer}, ${day(A.isoDay(x.at))}`]])}
<div class="bill" style="margin:16px 0">${line('System price with GST', inr(p.price))}${x.discount > 0 ? line('Discount', '−' + inr(x.discount)) : ''}${line('Final price', inr(m.total), 't')}${m.subsidy > 0 ? line('Subsidy', '−' + inr(m.subsidy), 'good') + line('After subsidy', inr(m.total - m.subsidy)) : ''}${m.loan ? line(`EMI for ${m.loan.months} months, loan ${inr(m.loan.amount)} at ${two(m.loan.rate)}%`, inr(m.loan.emi)) : ''}</div>
<div class="acts" style="margin:0">${d.can && open ? `<a class="pbtn o act" href="/sales/quote/edit?no=${no}">Change details</a>` : ''}${d.receipt ? `<a class="pbtn o act" href="/sales/receipts/new?quote=${no}">Cash receipt</a>` : ''}</div></section>
<div class="slim">${d.can && open ? `<section class="box"><h2>Follow-up call</h2>${x.follow ? `<p class="${x.follow < d.today ? 'late' : 'mut'}" style="margin:-4px 0 12px">Next call: ${day(x.follow)}${x.followNote ? ', ' + esc(x.followNote) : ''}</p>` : ''}
<form method="post" action="/sales/quote/do" class="res">${hidden(d, { what: 'follow', no: q.number })}${radios('outcome', A.OUTCOMES, f.outcome, ['Interested', 'Call later', 'Not reachable'])}
<div class="whenf w-open">${field(f, 'next', 'Next follow-up on *', { attr: `type="date" min="${d.today}"` })}</div><div class="whenf w-conv">${field(f, 'install', 'Customer wants installation on (optional)', { attr: `type="date" min="${d.today}"` })}<p class="hint">With a date, a draft site is made in Installation, as from the app.</p></div>
<div style="margin-bottom:14px">${field(f, 'note', 'Note', { max: 200 })}</div><button class="pbtn">Save call</button></form></section>` : ''}
<section class="box"><h2>Calls</h2><ul class="hist">${x.calls.slice().reverse().map((c) => `<li><b>${esc(c.outcome + (c.note ? ' · ' + c.note : ''))}</b><small>${esc([c.by, A.when(c.at), c.next && 'next on ' + day(c.next)].filter(Boolean).join(' · '))}</small></li>`).join('') || '<li class="mut">No call recorded yet.</li>'}</ul></section></div></div>`;
}

// ---- cash receipt
function receiptForm(d) {
  const f = d.f, amount = Math.round(M.num(f.amount) || 0);
  if (d.check) return `${CSS}<h1>Check the receipt</h1><form method="post" action="/sales/receipts/new" class="box" style="max-width:620px">${hidden(d, Object.assign({ step: 'make' }, Object.fromEntries(['name', 'mobile', 'address', 'amount', 'towards', 'visitNo', 'remarks'].map((k) => [k, f[k]]))))}
<span class="mut">Cash received from <b>${esc(f.name)}</b></span><div class="big">${inr(amount)}</div><p style="margin:0 0 16px">${esc(d.words(amount))}</p>${dl([['Mobile', f.mobile], ['Address', f.address], ['Towards', f.towards], ['Quotation or visit no.', f.visitNo], ['Remarks', f.remarks]])}
<div class="note" style="margin:16px 0">Count the cash with the customer. A receipt cannot be changed after it is made; only a founder can delete it.</div><div class="go"><button class="pbtn">Yes, make the receipt</button><button class="pbtn o" name="step" value="back">Go back and correct</button></div></form>`;
  return `${CSS}<h1>New cash receipt</h1><p style="margin:0 0 14px"><a href="/sales/receipts">‹ Cash receipts</a></p>${wrong(d.error)}
<form method="post" action="/sales/receipts/new" class="box stack" style="max-width:860px">${hidden(d, { step: 'check' })}<div class="fgrid">${field(f, 'name', 'Customer name *', { attr: 'required', max: 80 })}${field(f, 'mobile', 'Mobile *', { attr: 'required inputmode="tel"', ph: '10-digit mobile', max: 16 })}${field(f, 'address', 'Address', { ph: 'Village / colony, town', max: 200 })}${field(f, 'amount', 'Amount received (₹) *', { attr: 'required inputmode="numeric"', ph: 'e.g. 5000', max: 10 })}</div>
<fieldset style="border:0;margin:0;padding:0"><legend class="lbl">Received towards</legend>${A.TOWARDS.map((o) => `<label class="opt"><input type="radio" name="towards" value="${o}"${o === (f.towards || A.TOWARDS[0]) ? ' checked' : ''} style="accent-color:var(--p)">${o}</label>`).join('')}</fieldset>
<div class="fgrid">${field(f, 'visitNo', 'Quotation or visit no. (if any)', { max: 40 })}${field(f, 'remarks', 'Remarks', { ph: 'optional', max: 200 })}</div><div class="go" style="margin:0"><button class="pbtn">Continue</button><a class="pbtn o act" href="/sales/receipts">Cancel</a></div></form>`;
}
/** Above the list of receipts after one is made. */
const receiptMade = (r) => `<div class="note" role="status" style="background:#e1f3e8;border-color:#b5dcc4"><b>Receipt ${esc(r.receipt_no)} is made</b> for ${inr(r.amount)} from ${esc(r.customer)}. ${out('/sales/receipts/pdf?no=' + enc(r.receipt_no), 'Open the PDF')} · ${out(wa(r.mobile, `Namaste ${r.customer}, here is the receipt ${r.receipt_no} for ${inr(r.amount)} received in cash by AVIP Solar. Thank you.`), 'Message on WhatsApp')}</div>`;

const plainPage = (title, text, href, back) => `<h1>${esc(title)}</h1><div class="note bad">${esc(text)}</div><p><a class="btn o" href="${esc(href)}">${esc(back)}</a></p>`;
module.exports = { CSS, rupees, nextStep, leadPick, leadPage, leadEdit, visitForm, priceList, quoteForm, quotePage, receiptForm, receiptMade, plainPage };
