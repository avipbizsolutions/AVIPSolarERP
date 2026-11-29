'use strict';
// Talks to the Expense office script on Google (the old home of the data): login questions, old photos,
// the exact copy for the move, and after the move the copy of every change back into the sheet.
const env = () => ({ url: process.env.EXPENSE_ENDPOINT, key: process.env.EXPENSE_APP_KEY, syncKey: process.env.EXPENSE_SYNC_KEY });
const ready = () => { const e = env(); return !!(e.url && e.key && e.syncKey); };

async function ask(kind, body, timeoutMs) {
  const e = env(); if (!ready()) throw new Error('The link to the Expense sheet is not set up.');
  const res = await fetch(e.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
    body: JSON.stringify(Object.assign({ key: e.key, kind, syncKey: e.syncKey }, body || {})), signal: AbortSignal.timeout(timeoutMs || 120000) });
  let data; try { data = JSON.parse(await res.text()); } catch (_) { throw new Error('The Expense sheet did not answer properly.'); }
  if (!data.ok) throw new Error(data.error || 'refused');
  return data;
}

/** The same question, blocking: only for the worker, where the office script expects an answer at once. */
function askSync(http, kind, body) {
  const e = env(); if (!ready()) throw new Error('The link to the Expense sheet is not set up.');
  const res = http(e.url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(Object.assign({ key: e.key, kind, syncKey: e.syncKey }, body || {})), timeout: 60 });
  let data; try { data = JSON.parse(res.getContentText()); } catch (_) { throw new Error('Login service did not answer properly. Try again in a minute.'); }
  if (!data.ok) throw new Error(data.error || 'refused');
  return data;
}

module.exports = { ask, askSync, ready };
