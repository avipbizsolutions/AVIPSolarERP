'use strict';
// Talks to the Expense office script on Google (the old home of the data): login questions, old photos,
// the exact copy for the move, and after the move the copy of every change back into the sheet.
/** One office script: 'EXPENSE' or 'SALES' (the names of its settings in .env). */
function link(NAME) {
  const env = () => ({ url: process.env[NAME + '_ENDPOINT'], key: process.env[NAME + '_APP_KEY'], syncKey: process.env[NAME + '_SYNC_KEY'] });
  const ready = () => { const e = env(); return !!(e.url && e.key && e.syncKey); };
  const what = NAME === 'SALES' ? 'visit log sheet' : 'Expense sheet';

  async function ask(kind, body, timeoutMs) {
    const e = env(); if (!ready()) throw new Error('The link to the ' + what + ' is not set up.');
    const res = await fetch(e.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify(Object.assign({ key: e.key, kind, syncKey: e.syncKey }, body || {})), signal: AbortSignal.timeout(timeoutMs || 120000) });
    let data; try { data = JSON.parse(await res.text()); } catch (_) { throw new Error('The ' + what + ' did not answer properly.'); }
    if (!data.ok) throw new Error(data.error || 'refused');
    return data;
  }

  /** The same question, blocking: only for the worker, where the office script expects an answer at once. */
  function askSync(http, kind, body) {
    const e = env(); if (!ready()) throw new Error('The link to the ' + what + ' is not set up.');
    const res = http(e.url, { method: 'post', contentType: 'text/plain;charset=utf-8', payload: JSON.stringify(Object.assign({ key: e.key, kind, syncKey: e.syncKey }, body || {})), timeout: 60 });
    let data; try { data = JSON.parse(res.getContentText()); } catch (_) { throw new Error('Login service did not answer properly. Try again in a minute.'); }
    if (!data.ok) throw new Error(data.error || 'refused');
    return data;
  }
  return { ask, askSync, ready };
}

const expense = link('EXPENSE');
module.exports = { ask: expense.ask, askSync: expense.askSync, ready: expense.ready, sales: link('SALES') };
