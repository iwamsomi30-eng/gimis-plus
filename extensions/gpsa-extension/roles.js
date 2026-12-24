// roles.js - Hatua 4: majukumu bila login (muda tu). Sehemu MOJA ya ruhusa; hatua zijazo zitatumia can().
// TAHADHARI: cheo anajichagulia mtumiaji, kwa hiyo hii inapanga skrini tu, si ulinzi.
(() => {
  const ROLES = {
    attendant: { label: 'Pump Attendant', can: { enter: 'Record customers for the day', drafts: 'Continue saved drafts', submit: 'Submit the daily report' } },
    supplier: { label: 'Supplier / Depot Manager', can: { review: 'Check submitted reports', return: 'Return a report for correction', approve: 'Approve and send to the Manager' } },
    manager: { label: 'Manager', can: { finalApprove: 'Give final approval', returnToSupplier: 'Return a report with comments', archive: 'View approved reports', approveDebt: 'Approve verified debts' } },
    accountant: { label: 'Accountant', can: { verifyDebt: 'Verify debts', remind: 'Send payment reminders' } }
  };
  const KEY = 'gpsaRole';
  const valid = (w) => !!(w && ROLES[w.role] && String(w.name || '').trim().length >= 3);
  window.__gpsaRoles = {
    ROLES,
    // with login on, the role comes from the account; the top admin may still choose one
    get: async () => {
      const read = (k) => new Promise((r) => chrome.storage.local.get(k, (v) => r(v[k])));
      const C = window.__gpsaCloud;
      const chosen = async () => { const w = await read(KEY); return valid(w) ? w : null; };
      if (!C) return chosen();
      const auth = await read('gpsaAuth'); if (!auth) return null;
      let me = null;
      try { me = await C.api('rpc/my_staff', { method: 'POST', body: {} }); chrome.storage.local.set({ gpsaStaff: { uid: auth.uid, me } }); }
      catch (e) { const s = await read('gpsaStaff'); if (s && s.uid === auth.uid) me = s.me; }   // offline: last known role
      if (!me) return null;
      if (me.top) return chosen();
      return me.role ? { name: me.name, role: me.role } : null;
    },
    set: (name, role) => new Promise((r, no) => {
      const w = { name: String(name).trim().replace(/\s+/g, ' '), role };
      if (!valid(w)) return no(new Error('Enter your full name and choose a role.'));
      chrome.storage.local.set({ [KEY]: w }, () => r(w));
    }),
    can: (w, task) => valid(w) && task in ROLES[w.role].can
  };
})();
