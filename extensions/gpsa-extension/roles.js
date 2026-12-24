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
    get: () => new Promise((r) => chrome.storage.local.get(KEY, (v) => r(valid(v[KEY]) ? v[KEY] : null))),
    set: (name, role) => new Promise((r, no) => {
      const w = { name: String(name).trim().replace(/\s+/g, ' '), role };
      if (!valid(w)) return no(new Error('Enter your full name and choose a role.'));
      chrome.storage.local.set({ [KEY]: w }, () => r(w));
    }),
    can: (w, task) => valid(w) && task in ROLES[w.role].can
  };
})();
