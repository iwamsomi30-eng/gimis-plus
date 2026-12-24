// Local token page: there is no GIMIS page here, so answer the dashboard's GIMIS requests at once.
chrome.storage.local.set({gpsaView: 'chams'});
window.addEventListener('message', (e) => {
  const d = e.data;
  if (e.source !== window || !d || d.src !== 'gpsa-ext') return;
  window.postMessage({src: 'gpsa-page', id: d.id, ok: false, valid: false, detail: 'NO_TOKEN', error: 'NO_TOKEN'}, '*');
});
